import { startBackfill, type BackfillRun } from '../_shared/backfill.ts'
import {
  episodeRating, omdbAllowance, omdbEpisodePatch, omdbPatch, omdbQueue, omdbResponse,
  streamingBatch, streamingUsage, titleIdentityPatch,
} from './request-budget.ts'
import { cinemaFacts, inProduction, type CinemaSource, type CinemaFacts } from '../_shared/cinema-facts.ts'
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.8'
import { requireAdmin } from '../_shared/require-admin.ts'
import { isServiceRoleRequest } from '../_shared/service-role.ts'
import { claimCooldown, cooldownResponse, releaseCooldown } from '../_shared/cooldown.ts'
import { corsOriginHeader } from '../_shared/site-origins.ts'
import { selectAllPages } from '../_shared/select-all-pages.ts'
import { ratedEpisodes, seasonsToKeep, UNWATCHED_ONLY } from '../_shared/owner-data.ts'
import { createUsageBatcher, measuredFetch } from '../_shared/api-usage.ts'
import { syncedSeriesStatus } from '../_shared/series-status.ts'
import { collectionPartRows, type CollectionPartRow } from '../_shared/collection-parts.ts'
import { inPart, parseJoinedShows, seriesParts, type JoinedShow, type SeriesPart } from '../_shared/series-parts.ts'
import {
  isValidEpisodeGroupId,
  readGroupedSeasons,
  pickSeasonEpisodeGroup,
  shouldProbeEpisodeGroups,
  type TmdbEpisodeGroupDetail,
  type TmdbEpisodeGroupSummary,
} from '../_shared/episode-groups.ts'
import {
  fetchCriticLinks,
  fetchWatchLinks,
  watchLinkFromUrl,
  fetchFilmUniverses,
  fetchTvSpinoffs,
  filmUniverseCacheRow,
  spinoffSeedIds,
  tvSpinoffCacheRow,
  visitorTvSeedIds,
  type WikidataCacheRow,
} from '../_shared/wikidata-lookups.ts'
import {
  getPlatform,
  getPlatforms,
  parseStreamingAvailabilityLinks,
  hasAirDate,
  isImdbId,
  isMissingRpcError,
  parseItemTarget,
  parseOmdbResponse,
  matchOmdbSeasonEpisodes,
  episodeIdClaims,
  parseOmdbSeasonResponse,
  parseShard,
  pickCollection,
  pickCreators,
  pickDirectors,
  pickTmdbEpisodeScores,
  pickTopCast,
  pickTrailerKey,
  type OmdbOutcome,
  type OmdbSeasonOutcome,
  type TMDBCastMember,
  type TMDBCrewMember,
  type TMDBEpisode,
  type TMDBRegionProviders,
  type TMDBVideo,
} from './sync-helpers.ts'

type UsageBatcher = ReturnType<typeof createUsageBatcher>

// The one watchlist sync. pg_cron calls it nightly with the service role key,
// in parts a few minutes apart (see parseShard and the scheduling
// migrations); the Watchlist page's Sync buttons call it with the admin's own
// session, for the whole library or one title.
//
// The browser used to run its own copy of this loop through tmdb-proxy. That
// proxy allows 60 requests a minute per IP and a full sync makes well over a
// thousand, so a manual sync failed most of the library by construction. Run
// here, the calls go straight to TMDB and the library finishes in about a
// minute.

/** Gap enforced between two manual full syncs. The nightly cron is exempt. */
const FULL_SYNC_COOLDOWN_SECONDS = 10 * 60
const FULL_SYNC_COOLDOWN_KEY = 'watchlist-sync:full'
/**
 * A single-title resync costs one call plus one per recent season. The cap
 * is generous for clicking through titles and stops a loop of them.
 */
const ITEM_RESYNC_LIMIT = 20
const ITEM_RESYNC_WINDOW_SECONDS = 60

/** Every key a request body may carry; see the body check in the handler. */
const KNOWN_BODY_KEYS = new Set(['category', 'id', 'shard', 'shards'])

// Remaining TMDB payload shapes used only in this handler (shared shapes live
// in ./sync-helpers.ts).
interface TMDBSeasonSummary {
  season_number: number
  episode_count?: number
  air_date?: string | null
}
interface TMDBVideos {
  results?: TMDBVideo[]
}
interface TMDBSeasonDetails {
  episodes?: TMDBEpisode[]
  videos?: TMDBVideos
}
interface TMDBCredits {
  cast?: TMDBCastMember[]
  crew?: TMDBCrewMember[]
}
interface TMDBDetails extends CinemaSource {
  id?: number
  original_language?: string
  origin_country?: string[]
  production_countries?: { iso_3166_1: string }[]
  overview?: string
  poster_path?: string | null
  backdrop_path?: string | null
  release_date?: string | null
  first_air_date?: string | null
  runtime?: number | null
  episode_run_time?: number[]
  genres?: { id?: number; name: string }[]
  homepage?: string | null
  status?: string
  seasons?: TMDBSeasonSummary[]
  'watch/providers'?: { results?: Record<string, TMDBRegionProviders | undefined> }
  videos?: TMDBVideos
  credits?: TMDBCredits
  aggregate_credits?: TMDBCredits
  created_by?: { name?: string }[]
  imdb_id?: string | null
  external_ids?: { imdb_id?: string | null }
  belongs_to_collection?: { id?: number; name?: string } | null
  vote_average?: number
  vote_count?: number
}

/**
 * Trailers come from TMDB's `videos`, English and language-less ones only. A
 * title with only, say, a Japanese trailer gets none: the embed is for
 * watching, and an untranslated trailer is a worse result than a blank.
 * Mirror of TRAILER_VIDEO_PARAMS in src/features/watchlist/trailer.ts.
 */
const VIDEO_PARAMS = { include_video_language: 'en,null' }
/**
 * A settled season is never re-read, so one never asked for its videos is
 * asked once through `season/{n}/videos` -- a few hundred bytes, not the
 * episode payload. Queued during the sync and drained after it (see the end
 * of the handler), at most this many per run, this many at a time: a pool
 * keeps the backfill out of the sync's parallel burst and under TMDB's rate
 * limit. Shard and single-title runs only; a whole-library manual run is
 * already near the CPU budget (see parseShard). A nightly shard holds ~240
 * seasons, so the whole library fills on the first night; anything the time
 * ceiling cuts off stays unchecked for the next.
 */
const MAX_TRAILER_BACKFILL_PER_RUN = 300
const TRAILER_BACKFILL_CONCURRENCY = 8

/**
 * Credits (director or creators, and the top cast) are appended to the detail
 * call a title already makes, but the block is large -- a film's whole crew, a
 * long-running show's aggregate_credits -- and parsing it is CPU the function
 * is short of. So it is asked for once per title (`top_cast` still null), at
 * most this many per run, on shard runs only, and again whenever the admin
 * resyncs that one title. Three nightly shards fill the library in about three
 * nights. An empty cast is stored as [] rather than null, so titles with no
 * cast are not asked again every run and do not use up this allowance.
 */
const MAX_CREDITS_BACKFILL_PER_RUN = 150
const MAX_EPISODE_SCORES_BACKFILL_PER_RUN = 200
const MAX_EPISODE_SCORES_BACKFILL_WIKIDATA_SHARD = 120

/**
 * The least run time the Wikidata pass starts with (universes, critic and
 * watch links). With less left the pass is skipped: a row for tonight's seed
 * list stands, any other spin-off row is deleted.
 */
const WIKIDATA_PASS_MIN_MS = 30_000

/**
 * The spin-off lookup's own floor, above the pass's: it took 43s at night with
 * the 60s franchise limit below (2026-12-08), so started with less the run's
 * signal cuts it and nothing is stored. Below it only the spin-offs are
 * skipped, as the whole pass is below `WIKIDATA_PASS_MIN_MS`.
 */
const WIKIDATA_SPINOFF_MIN_MS = 50_000

// The proxy's 30s spin-off and 8s franchise deadlines can cut the nightly
// cache refresh short. The run's own signal still caps both queries.
const WIKIDATA_SPINOFF_QUERY_TIMEOUT_MS = 60_000

/**
 * IMDb, Rotten Tomatoes and Metacritic scores come from OMDb after the TMDB
 * pass, for titles whose scores were never read or are over a week old, plus
 * per-episode IMDb scores via `?Season=N`. OMDb's free tier allows 1,000
 * requests a day; three nightly shards of at most this many stay under it.
 * A one-title resync always asks for its target.
 */
const OMDB_MAX_PER_RUN = 300
const OMDB_WIKIDATA_SHARD_MAX = 200
const OMDB_STALE_AFTER_MS = 7 * 24 * 60 * 60 * 1000
const OMDB_SETTLED_SEASON_STALE_AFTER_MS = 30 * 24 * 60 * 60 * 1000
const OMDB_SEASON_CONCURRENCY = 3
const OMDB_MAX_CONSECUTIVE_ERRORS = 5

// The rows this function selects. The Deno client is untyped (there are no
// generated Database types to import here), so the shapes are spelled out.
interface MovieRow {
  cinema_facts: CinemaFacts | null
  announced: boolean
  id: number
  title: string
  tmdb_id: number | null
  poster: string | null
  backdrop: string | null
  overview: string | null
  genre: string | null
  genre_ids?: number[] | null
  original_language?: string | null
  origin_country?: string[] | null
  release_year: number | null
  release_date: string | null
  platform: string | null
  platforms?: string[] | null
  watch_links?: Record<string, string> | null
  trailer_key: string | null
  runtime: number | null
  collection_id: number | null
  collection_name: string | null
  library_state: string | null
  top_cast: string[] | null
  imdb_id: string | null
  imdb_rating: number | null
  tmdb_rating: number | null
  tmdb_votes: number | null
  scores_checked_at: string | null
}
interface EpisodeRow {
  id: number
  episode_number: number
  title: string | null
  runtime: number | null
  release_date: string | null
  watched: boolean | null
  imdb_checked_at: string | null
  imdb_id: string | null
  imdb_rating: number | null
  tmdb_rating: number | null
  tmdb_votes: number | null
}
interface SeasonRow {
  id: number
  season_number: number
  release_date: string | null
  trailer_key: string | null
  trailer_checked_at: string | null
  episodes_checked_at: string | null
  scores_checked_at: string | null
  tv_show_episodes: EpisodeRow[] | null
}
interface ShowRow {
  cinema_facts: CinemaFacts | null
  announced: boolean
  id: number
  title: string
  tmdb_id: number | null
  poster: string | null
  backdrop: string | null
  overview: string | null
  genre: string | null
  genre_ids?: number[] | null
  original_language?: string | null
  origin_country?: string[] | null
  status: string | null
  tmdb_status: string | null
  release_date: string | null
  platform: string | null
  platforms?: string[] | null
  watch_links?: Record<string, string> | null
  trailer_key: string | null
  library_state: string | null
  top_cast: string[] | null
  imdb_id: string | null
  imdb_rating: number | null
  tmdb_rating: number | null
  tmdb_votes: number | null
  scores_checked_at: string | null
  tmdb_episode_group_id?: string | null
  joined_shows?: unknown
  tv_show_seasons?: SeasonRow[] | null
}

/** One season of an item as this function holds it in memory. */
interface SyncSeason {
  id: number
  season_number: number
  release_date?: string
  trailer_key?: string
  /** When TMDB was last asked for this season's videos; unset means never. */
  trailer_checked_at?: string
  /** When TMDB was last asked for this season's episode scores; unset means never. */
  episodes_checked_at?: string
  /** When OMDb was last asked for this season's episode scores; unset means never. */
  scores_checked_at?: string
  /** A joined show's season: that show's IMDb id, once this run has read it, and its own number there. */
  joined?: { imdbId?: string; seasonNumber: number }
  episodes: {
    id?: number
    episode_number: number
    title: string | null
    runtime: number | null
    release_date: string | null
    watched: boolean | null
    imdb_checked_at?: string | null
    imdb_id: string | null
    imdb_rating: number | null
    tmdb_rating: number | null
    tmdb_votes: number | null
  }[]
}

/** A movie or show being synced. `seasons` is TV-only. */
interface SyncItem {
  cinema_facts: CinemaFacts | null
  announced: boolean
  id: string
  title: string
  category: 'Movies' | 'TV Shows'
  tmdb_id?: number
  library_state?: string | null
  image_url?: string
  backdrop?: string
  description?: string
  genres: string[]
  genre_ids?: number[] | null
  original_language?: string | null
  origin_country?: string[] | null
  year?: number
  release_date?: string | null
  platform?: string | null
  platforms?: string[] | null
  watch_links?: Record<string, string> | null
  trailer_key?: string | null
  runtime?: number | null
  collection_id?: number | null
  collection_name?: string | null
  series_status?: string | null
  tmdb_status?: string | null
  /** True once `top_cast` is stored; false asks TMDB for credits. */
  has_credits: boolean
  /** Stored IMDb id; the OMDb pass only asks for titles that have one. */
  imdb_id?: string
  imdb_rating?: number | null
  tmdb_rating?: number | null
  tmdb_votes?: number | null
  /** When OMDb was last asked; unset means never. */
  scores_checked_at?: string
  /** Optional TMDB episode group id used instead of default TMDB seasons. */
  tmdb_episode_group_id?: string | null
  /** TMDB shows that are this title's later seasons. */
  joined_shows?: JoinedShow[]
  seasons?: SyncSeason[]
}

const TMDB_API_KEY = Deno.env.get('TMDB_API_KEY')
const STREAMING_AVAILABILITY_API_KEY = Deno.env.get('STREAMING_AVAILABILITY_API_KEY')
const STREAMING_AVAILABILITY_MAX_PER_SHARD = 20
const TMDB_BASE_URL = 'https://api.themoviedb.org/3'

function buildCorsHeaders(req: Request) {
  return {
    ...corsOriginHeader(req),
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Vary': 'Origin',
  }
}

/**
 * One TMDB call. Null means TMDB has no such title or season any more -- a
 * fact about the title, not a failure of the run, so it is skipped as it
 * always was rather than failing every night forever. A 429 waits out its
 * Retry-After once. Anything else throws, and fails the title.
 */
async function fetchTMDB<T>(
  endpoint: string,
  usage: UsageBatcher,
  params: Record<string, string> = {},
): Promise<T | null> {
  const query = new URLSearchParams({ ...params, api_key: TMDB_API_KEY || '' })
  const url = `${TMDB_BASE_URL}/${endpoint}?${query.toString()}`
  for (let attempt = 0; ; attempt++) {
    const res = await measuredFetch(fetch, usage, 'tmdb', () => endpoint)(url, { signal: AbortSignal.timeout(15000) })
    if (res.ok) return res.json() as Promise<T>
    await res.body?.cancel()
    if (res.status === 404) {
      console.warn(`TMDB has no ${endpoint}; skipped`)
      return null
    }
    if (res.status === 429 && attempt === 0) {
      const waitSeconds = Math.min(Number(res.headers.get('Retry-After')) || 1, 10)
      await new Promise((resolve) => setTimeout(resolve, waitSeconds * 1000))
      continue
    }
    throw new Error(`TMDB ${res.status} for ${endpoint}`)
  }
}

/**
 * Throws a query's error. Writes, and the reads a delete depends on, go
 * through this, so a failure fails its title instead of the title counting
 * as synced. Best-effort writes (season trailers) deliberately do not.
 */
function check<T extends { error: unknown }>(result: T): T {
  if (result.error) throw result.error
  return result
}

serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req)

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  // This function writes to admin-only tables and spends TMDB calls, so it
  // must not be publicly callable. pg_cron authenticates with the service
  // role key; the Sync buttons with an admin session. Reject anything else.
  const authHeader = req.headers.get('Authorization') || ''
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const supabaseUrl = Deno.env.get('SUPABASE_URL')!
  const isServiceRole = isServiceRoleRequest(authHeader, serviceRoleKey)
  const usage = createUsageBatcher(isServiceRole ? 'cron' : 'edge')
  if (!isServiceRole) {
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }
    const userClient = createClient(supabaseUrl, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authHeader } },
    })
    const denial = await requireAdmin(userClient)
    if (denial) {
      return new Response(JSON.stringify({ error: denial.error }), {
        status: denial.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey)
  // No body at all is a whole-library run. A body that does not parse to an
  // object, or names a key nothing reads, is malformed rather than read as
  // one: a misspelt part in a cron body would otherwise run the whole library
  // nightly -- the run that outgrew the CPU limit -- and log it as complete.
  const rawBody = await req.text()
  let body: unknown = {}
  let bodyMalformed = false
  if (rawBody.trim()) {
    try {
      body = JSON.parse(rawBody)
    } catch {
      bodyMalformed = true
    }
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) bodyMalformed = true
  else if (Object.keys(body).some((key) => !KNOWN_BODY_KEYS.has(key))) bodyMalformed = true
  const target = parseItemTarget(body)
  const shard = parseShard(body)
  // A part of the library and a single title are different requests; a body
  // naming both is malformed rather than one or the other.
  if (bodyMalformed || target === 'invalid' || shard === 'invalid' || (target && shard)) {
    return new Response(JSON.stringify({ error: 'Invalid sync target' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
  const syncType = isServiceRole ? 'auto' : 'manual'
  const runLabel = shard ? `${syncType} ${shard.index + 1}/${shard.count}` : syncType
  // A manual full sync runs in shards from the browser (like pg_cron) so a
  // single isolate never hits the CPU limit; shard 0 claims the cooldown once.
  const holdsCooldown = !isServiceRole && !target && (!shard || shard.index === 0)

  // The schedule is trusted; a person pressing a button is rate-limited here
  // rather than by the button, which only stops a double click.
  if (!isServiceRole && target) {
    const { data: overLimit, error: limitError } = await supabaseAdmin.rpc('check_rate_limit', {
      p_key: 'watchlist-sync:item',
      p_limit: ITEM_RESYNC_LIMIT,
      p_window_seconds: ITEM_RESYNC_WINDOW_SECONDS,
    })
    if (limitError) console.error('item resync limit check failed, allowing request:', limitError.message)
    if (overLimit === true) {
      return new Response(JSON.stringify({ error: 'Too many resyncs. Try again in a minute.', retry_after: ITEM_RESYNC_WINDOW_SECONDS }), {
        status: 429,
        headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Retry-After': String(ITEM_RESYNC_WINDOW_SECONDS) },
      })
    }
  } else if (holdsCooldown) {
    const wait = await claimCooldown(supabaseAdmin, FULL_SYNC_COOLDOWN_KEY, FULL_SYNC_COOLDOWN_SECONDS)
    if (wait > 0) return cooldownResponse(wait, 'A full sync', corsHeaders)
  }

  const startTime = Date.now()
  let itemsSynced = 0
  // Set once the first TMDB call can have gone out; see the catch at the end.
  let loopStarted = false
  const failedTitles: string[] = []
  const failedShowIds = new Set<string>()
  // What changed, for the Sync button's toast: status moves and new episodes.
  const changes: string[] = []
  let run: BackfillRun | null = null
  let incomplete = true
  const background: Promise<void>[] = []

  try {
    run = await startBackfill(supabaseAdmin, 'watchlist-cron-sync')
    if (!run) {
      if (holdsCooldown) await releaseCooldown(supabaseAdmin, FULL_SYNC_COOLDOWN_KEY)
      return Response.json({ error: 'A Watchlist sync is already running. Try again shortly.', retry_after: 0 },
        { status: 409, headers: corsHeaders })
    }

    // --- Fetch current state ---
    // Names exactly the columns read below. `overview` stays in the lists,
    // unlike WatchlistContext's fetchData, which drops it to keep the browser
    // payload small: here there is no payload to save, and having the real
    // overview in hand is what makes the `!item.description` check below
    // correct.
    // A whole-library read pages through the table: one plain select stops at
    // the Data API's 1,000-row max_rows without saying so, and the rest of the
    // library would go unsynced under a green log row. Paging is on the
    // top-level rows; episodes stay embedded under seasons. A single-title
    // resync reads only that title's row and skips the other table outright.
    const MOVIE_COLUMNS = 'id, title, announced, cinema_facts, tmdb_id, poster, backdrop, overview, genre, genre_ids, original_language, origin_country, release_year, release_date, platform, platforms, watch_links, trailer_key, runtime, collection_id, collection_name, library_state, top_cast, imdb_id, imdb_rating, tmdb_rating, tmdb_votes, scores_checked_at'
    const SHOW_FIELDS = 'id, title, announced, cinema_facts, tmdb_id, poster, backdrop, overview, genre, genre_ids, original_language, origin_country, status, tmdb_status, release_date, platform, platforms, watch_links, trailer_key, library_state, top_cast, imdb_id, imdb_rating, tmdb_rating, tmdb_votes, scores_checked_at, tmdb_episode_group_id, joined_shows'
    const SEASON_FIELDS = 'id, season_number, release_date, trailer_key, trailer_checked_at, episodes_checked_at, scores_checked_at, tv_show_episodes (id, episode_number, title, runtime, release_date, watched, imdb_id, imdb_rating, imdb_checked_at, tmdb_rating, tmdb_votes)'
    const SHOW_COLUMNS = `${SHOW_FIELDS}, tv_show_seasons (${SEASON_FIELDS})`
    const none = { data: [], error: null }
    const [moviesResult, showsResult] = await Promise.all([
      !target
        ? selectAllPages<MovieRow>(
          (from, to) => supabaseAdmin.from('movies').select(MOVIE_COLUMNS, { count: 'exact' }).order('id').range(from, to),
          (row) => String(row.id),
        )
        : target.category === 'Movies'
          ? supabaseAdmin.from('movies').select(MOVIE_COLUMNS).eq('id', target.id)
          : none,
      !target
        ? selectAllPages<ShowRow>(
          (from, to) => shard
            ? supabaseAdmin.from('tv_shows').select(SHOW_FIELDS, { count: 'exact' }).order('id').range(from, to)
            : supabaseAdmin.from('tv_shows').select(SHOW_COLUMNS, { count: 'exact' }).order('id').range(from, to),
          (row) => String(row.id),
        )
        : target.category === 'TV Shows'
          ? supabaseAdmin.from('tv_shows').select(SHOW_COLUMNS).eq('id', target.id)
          : none,
    ])
    // Read errors are plain objects; as an Error their message reaches sync_log.
    if (moviesResult.error) throw new Error(moviesResult.error.message)
    if (showsResult.error) throw new Error(showsResult.error.message)

    // Wikidata and collection cleanup need the full library. Only this
    // shard's shows need season and episode data, including OMDb gap fills.
    const showRows = (showsResult.data || []) as ShowRow[]
    if (shard) {
      const assigned = new Map(showRows.filter((show) => show.id % shard.count === shard.index).map((show) => [show.id, show]))
      const ids = [...assigned.keys()]
      for (let i = 0; i < ids.length; i += 100) {
        const seasons = await selectAllPages<SeasonRow & { tv_show_id: number }>(
          (from, to) => supabaseAdmin.from('tv_show_seasons').select(`tv_show_id, ${SEASON_FIELDS}`, { count: 'exact' })
            .in('tv_show_id', ids.slice(i, i + 100)).order('id').range(from, to),
          (row) => String(row.id),
        )
        if (seasons.error) throw new Error(seasons.error.message)
        for (const season of seasons.data) {
          const show = assigned.get(season.tv_show_id)
          if (show) (show.tv_show_seasons ??= []).push(season)
        }
      }
    }

    const movies: SyncItem[] = ((moviesResult.data || []) as MovieRow[]).map((m) => ({
      id: String(m.id),
      title: m.title,
      category: 'Movies' as const,
      tmdb_id: m.tmdb_id || undefined,
      library_state: m.library_state,
      image_url: m.poster || undefined,
      backdrop: m.backdrop || undefined,
      description: m.overview || undefined,
      genres: m.genre ? m.genre.split(',').map((g: string) => g.trim()) : [],
      genre_ids: m.genre_ids ?? null,
      original_language: m.original_language ?? null,
      origin_country: m.origin_country ?? null,
      year: m.release_year || undefined,
      announced: m.announced,
      cinema_facts: m.cinema_facts,
      release_date: m.release_date ?? null,
      platform: m.platform ?? null,
      platforms: m.platforms ?? null,
      watch_links: m.watch_links ?? {},
      trailer_key: m.trailer_key ?? null,
      runtime: m.runtime ?? null,
      collection_id: m.collection_id ?? null,
      collection_name: m.collection_name ?? null,
      has_credits: m.top_cast !== null,
      imdb_id: isImdbId(m.imdb_id) ? m.imdb_id : undefined,
      imdb_rating: m.imdb_rating,
      tmdb_rating: m.tmdb_rating ?? null,
      tmdb_votes: m.tmdb_votes ?? null,
      scores_checked_at: m.scores_checked_at || undefined,
    }))

    const shows: SyncItem[] = showRows.map((s) => ({
      id: String(s.id),
      title: s.title,
      category: 'TV Shows' as const,
      tmdb_id: s.tmdb_id || undefined,
      library_state: s.library_state,
      image_url: s.poster || undefined,
      backdrop: s.backdrop || undefined,
      description: s.overview || undefined,
      genres: s.genre ? s.genre.split(',').map((g: string) => g.trim()) : [],
      genre_ids: s.genre_ids ?? null,
      original_language: s.original_language ?? null,
      origin_country: s.origin_country ?? null,
      announced: s.announced,
      cinema_facts: s.cinema_facts,
      release_date: s.release_date ?? null,
      platform: s.platform ?? null,
      platforms: s.platforms ?? null,
      watch_links: s.watch_links ?? {},
      trailer_key: s.trailer_key ?? null,
      series_status: s.status,
      tmdb_status: s.tmdb_status,
      has_credits: s.top_cast !== null,
      imdb_id: isImdbId(s.imdb_id) ? s.imdb_id : undefined,
      imdb_rating: s.imdb_rating,
      tmdb_rating: s.tmdb_rating ?? null,
      tmdb_votes: s.tmdb_votes ?? null,
      scores_checked_at: s.scores_checked_at || undefined,
      tmdb_episode_group_id: s.tmdb_episode_group_id ?? null,
      joined_shows: parseJoinedShows(s.joined_shows),
      seasons: (s.tv_show_seasons || []).map((season) => ({
        id: season.id,
        season_number: season.season_number,
        release_date: season.release_date || undefined,
        trailer_key: season.trailer_key || undefined,
        trailer_checked_at: season.trailer_checked_at || undefined,
        episodes_checked_at: season.episodes_checked_at || undefined,
        scores_checked_at: season.scores_checked_at || undefined,
        episodes: (season.tv_show_episodes || []).map((ep) => ({
          id: ep.id,
          episode_number: ep.episode_number,
          title: ep.title,
          runtime: ep.runtime,
          release_date: ep.release_date,
          watched: ep.watched,
          imdb_id: isImdbId(ep.imdb_id) ? ep.imdb_id : null,
          imdb_rating: ep.imdb_rating ?? null,
          imdb_checked_at: ep.imdb_checked_at,
          tmdb_rating: ep.tmdb_rating ?? null,
          tmdb_votes: ep.tmdb_votes ?? null,
        })),
      })),
    }))

    // showId-sSeason-eEpisode -> watched, from the start of the run. A
    // pre-filter only: a season already watched here is never queued for
    // deletion, which spares it the read before the delete. The guard that
    // counts is that read (seasonsToKeep), since the owner can watch or rate
    // mid-run.
    const watchedEpisodes = new Set<string>()
    shows.forEach((show) => {
      show.seasons?.forEach((season) => {
        season.episodes.forEach((ep) => {
          if (ep.watched) watchedEpisodes.add(`${show.id}-s${season.season_number}-e${ep.episode_number}`)
        })
      })
    })

    const isActiveInNightly = (item: SyncItem) =>
      Boolean(target) || (item.library_state !== 'hidden' && item.library_state !== 'stopped')

    const itemsToSync = [...movies, ...shows].filter(
      (item) => item.tmdb_id && isActiveInNightly(item) && (!shard || Number(item.id) % shard.count === shard.index),
    )

    // Parallel within a chunk. The ceiling is checked between chunks, and a
    // chunk can take up to ~30s when calls time out, so it sits 50s under the
    // platform's 150s request limit rather than at it: a run cut off by the
    // gateway would never write its sync_log row or answer the button.
    const chunkSize = 50
    const MAX_EXECUTION_TIME_MS = 100_000
    let hitCeiling = false
    const backfillTrailers = Boolean(shard || target)
    const isWikidataShard = Boolean(shard && shard.index === shard.count - 1)
    let creditsBackfillLeft = shard ? MAX_CREDITS_BACKFILL_PER_RUN : 0
    let episodeScoresBackfillLeft = shard
      ? (isWikidataShard ? MAX_EPISODE_SCORES_BACKFILL_WIKIDATA_SHARD : MAX_EPISODE_SCORES_BACKFILL_PER_RUN)
      : 0
    const trailerBackfill: { seasonId: number; tmdbId: number; seasonNumber: number; title: string }[] = []
    await run.progress({ total: itemsToSync.length, done: 0 })
    loopStarted = true

    for (let i = 0; i < itemsToSync.length; i += chunkSize) {
      if (Date.now() - startTime > MAX_EXECUTION_TIME_MS) {
        console.warn(
          `[Sync ${runLabel}] Reached ${MAX_EXECUTION_TIME_MS / 1000}s ceiling (${((Date.now() - startTime) / 1000).toFixed(1)}s). Stopping early at ${itemsSynced}/${itemsToSync.length} items to record sync log.`
        )
        hitCeiling = true
        break
      }
      const chunk = itemsToSync.slice(i, i + chunkSize)
      await Promise.all(
        chunk.map(async (item) => {
          try {
            const tmdbType = item.category === 'TV Shows' ? 'tv' : 'movie'
            // See MAX_CREDITS_BACKFILL_PER_RUN. The allowance is taken before
            // the first await, so the chunk's parallel callbacks cannot
            // overspend it.
            const wantCredits = Boolean(target) || ((!item.has_credits || !item.cinema_facts) && creditsBackfillLeft > 0)
            if (wantCredits && !target) creditsBackfillLeft--
            const detailPath = `${tmdbType}/${item.tmdb_id}`
            const detailParams = (append: string) => ({ append_to_response: append, ...VIDEO_PARAMS })
            // A movie's details carry imdb_id; a show's need external_ids.
            const baseAppend = tmdbType === 'tv' ? 'watch/providers,videos,external_ids,content_ratings' : 'watch/providers,videos,release_dates'
            let data: TMDBDetails | null
            if (wantCredits) {
              try {
                data = await fetchTMDB<TMDBDetails>(
                  detailPath,
                  usage,
                  detailParams(`${baseAppend},${tmdbType === 'tv' ? 'aggregate_credits' : 'credits'}`),
                )
              } catch (creditsError) {
                // Credits must never fail a title: the call without them is the
                // one every run made before credits were stored.
                console.warn(`Credits fetch failed for ${item.title}; retrying without`, creditsError)
                data = await fetchTMDB<TMDBDetails>(detailPath, usage, detailParams(baseAppend))
              }
            } else {
              data = await fetchTMDB<TMDBDetails>(detailPath, usage, detailParams(baseAppend))
            }
            if (!data?.id) return

            // Read before anything is written, so a failed part fails the title
            // with nothing changed. A part TMDB no longer has is null, and its
            // seasons are left as they are.
            const parts = item.category === 'TV Shows' ? seriesParts(item.tmdb_id!, item.joined_shows ?? []) : []
            const joinedParts = await Promise.all(parts.slice(1).map(async (part) => ({
              part,
              details: await fetchTMDB<TMDBDetails>(`tv/${part.tmdbId}`, usage, { append_to_response: 'external_ids' }),
            })))

            const commonUpdates: Record<string, unknown> = {}
            const dated = data.release_date || data.first_air_date
            if (dated || data.status === 'Released' || data.status === 'Ended' || data.status === 'Returning Series') {
              if (item.announced) commonUpdates.announced = false
            } else if (inProduction(data.status) && !item.announced) {
              commonUpdates.announced = true
            }
            if (data.credits || data.aggregate_credits || item.cinema_facts) {
              const facts = cinemaFacts(tmdbType, data)
              // The regular sync omits credits; keep the last complete credits until the next credit refresh.
              if (!(data.credits || data.aggregate_credits) && item.cinema_facts) {
                facts.extended_cast = item.cinema_facts.extended_cast
                facts.composers = item.cinema_facts.composers
                facts.writers = item.cinema_facts.writers
              }
              if (Object.entries(facts).some(([key, value]) =>
                JSON.stringify(value) !== JSON.stringify(item.cinema_facts?.[key as keyof CinemaFacts]))) {
                commonUpdates.cinema_facts = facts
              }
            }
            if (!item.image_url && data.poster_path) commonUpdates.poster = `https://image.tmdb.org/t/p/w500${data.poster_path}`
            if (!item.backdrop && data.backdrop_path) commonUpdates.backdrop = `https://image.tmdb.org/t/p/w1280${data.backdrop_path}`
            if (!item.description && data.overview) commonUpdates.overview = data.overview
            if (data.release_date || data.first_air_date) commonUpdates.release_date = data.release_date || data.first_air_date
            if (!item.genres?.length && data.genres) commonUpdates.genre = data.genres.map((g) => g.name).join(', ')
            // Keep the source facts current so categories can be recomputed
            // locally when rules change. A missing field does not erase one.
            if (data.genres) commonUpdates.genre_ids = data.genres.map((g) => g.id).filter((id): id is number => typeof id === 'number')
            if (data.original_language) commonUpdates.original_language = data.original_language
            if (data.origin_country?.length || data.production_countries?.length) {
              commonUpdates.origin_country = data.origin_country?.length
                ? data.origin_country
                : data.production_countries?.map((country) => country.iso_3166_1)
            }
            const homepageLink = watchLinkFromUrl(data.homepage)
            const homeHints = {
              homepagePlatform: homepageLink?.[0],
              networks: data.networks,
            }
            const matchedPlatforms = getPlatforms(data['watch/providers']?.results?.GB, homeHints)
            commonUpdates.platform = matchedPlatforms[0] ?? getPlatform(data['watch/providers']?.results?.GB, homeHints)
            commonUpdates.platforms = matchedPlatforms
            if (homepageLink) {
              const existingLinks = item.watch_links ?? {}
              if (existingLinks[homepageLink[0]] !== homepageLink[1]) {
                commonUpdates.watch_links = { ...existingLinks, [homepageLink[0]]: homepageLink[1] }
              }
            }
            // Rewritten every run, like platform: the append costs no extra
            // call, and a trailer TMDB has since removed should go too.
            commonUpdates.trailer_key = pickTrailerKey(data.videos?.results)
            // Only a well-formed id is written, so a response without one
            // never wipes a stored id. Movies carry it on the details, shows
            // under external_ids.
            const imdbId = item.category === 'Movies' ? data.imdb_id : data.external_ids?.imdb_id
            const identity = titleIdentityPatch(item.imdb_id, imdbId)
            if (identity) {
              Object.assign(commonUpdates, identity)
              if (item.imdb_id) item.imdb_rating = null
              item.imdb_id = identity.imdb_id
              item.scores_checked_at = undefined
            }
            if (typeof data.vote_average === 'number' && data.vote_average > 0) {
              commonUpdates.tmdb_rating = Math.round(data.vote_average * 10) / 10
            }
            if (typeof data.vote_count === 'number' && data.vote_count >= 0) {
              commonUpdates.tmdb_votes = Math.round(data.vote_count)
            }

            const arrayEq = (a: unknown, b: unknown) =>
              Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, idx) => v === b[idx])
            const sameVal = (next: unknown, prev: unknown) =>
              Array.isArray(next) ? arrayEq(next, prev) : (next ?? null) === (prev ?? null)

            if (item.category === 'Movies') {
              const movieUpdates: Record<string, unknown> = { ...commonUpdates }
              const airDate = data.release_date || data.first_air_date
              if (!item.year && airDate) {
                movieUpdates.release_year = new Date(airDate).getFullYear()
              }
              if (data.runtime) movieUpdates.runtime = data.runtime
              const collection = pickCollection(data)
              if (collection) {
                Object.assign(movieUpdates, collection)
                item.collection_id = collection.collection_id
                item.collection_name = collection.collection_name
              }
              // Written only when the block came back, so a response without
              // it never wipes what is stored.
              if (data.credits) {
                movieUpdates.directors = pickDirectors(data.credits.crew)
                movieUpdates.top_cast = pickTopCast(data.credits.cast)
              }
              const storedMovie: Record<string, unknown> = {
                poster: item.image_url ?? null,
                backdrop: item.backdrop ?? null,
                overview: item.description ?? null,
                release_date: item.release_date ?? null,
                genre: item.genres.length ? item.genres.join(', ') : null,
                genre_ids: item.genre_ids ?? null,
                original_language: item.original_language ?? null,
                origin_country: item.origin_country ?? null,
                platform: item.platform ?? null,
                platforms: item.platforms ?? null,
                trailer_key: item.trailer_key ?? null,
                imdb_id: item.imdb_id ?? null,
                tmdb_rating: item.tmdb_rating ?? null,
                tmdb_votes: item.tmdb_votes ?? null,
                release_year: item.year ?? null,
                runtime: item.runtime ?? null,
                collection_id: item.collection_id ?? null,
                collection_name: item.collection_name ?? null,
              }
              const movieDirty = Object.entries(movieUpdates).some(
                ([k, v]) => !(k in storedMovie) || !sameVal(v, storedMovie[k]),
              )
              if (movieDirty) {
                const movieUpdate = await supabaseAdmin.from('movies').update(movieUpdates).eq('id', parseInt(item.id))
                if (movieUpdate.error && /(?:genre_ids|original_language|origin_country)/.test(movieUpdate.error.message) && /(?:does not exist|could not find)/i.test(movieUpdate.error.message)) {
                  delete movieUpdates.genre_ids
                  delete movieUpdates.original_language
                  delete movieUpdates.origin_country
                  check(await supabaseAdmin.from('movies').update(movieUpdates).eq('id', parseInt(item.id)))
                } else check(movieUpdate)
              }
            } else {
              // The title is as finished as its newest part.
              const newestStatus = joinedParts.length > 0 ? joinedParts[joinedParts.length - 1].details?.status : data.status
              const nextStatus = syncedSeriesStatus(item.series_status ?? null, item.tmdb_status ?? null, newestStatus)
              if (nextStatus.changed && nextStatus.status !== item.series_status) {
                changes.push(`${item.title}: status → ${newestStatus}`)
              }
              const tvUpdates: Record<string, unknown> = { ...commonUpdates }
              if (nextStatus.changed) {
                tvUpdates.status = nextStatus.status
                tvUpdates.tmdb_status = nextStatus.tmdbStatus
              }
              if (data.aggregate_credits) {
                tvUpdates.creators = pickCreators(data.created_by)
                tvUpdates.top_cast = pickTopCast(data.aggregate_credits.cast)
              }
              const storedShow: Record<string, unknown> = {
                poster: item.image_url ?? null,
                backdrop: item.backdrop ?? null,
                overview: item.description ?? null,
                release_date: item.release_date ?? null,
                genre: item.genres.length ? item.genres.join(', ') : null,
                genre_ids: item.genre_ids ?? null,
                original_language: item.original_language ?? null,
                origin_country: item.origin_country ?? null,
                platform: item.platform ?? null,
                platforms: item.platforms ?? null,
                trailer_key: item.trailer_key ?? null,
                imdb_id: item.imdb_id ?? null,
                tmdb_rating: item.tmdb_rating ?? null,
                tmdb_votes: item.tmdb_votes ?? null,
                status: item.series_status ?? null,
                tmdb_status: item.tmdb_status ?? null,
              }
              const tvDirty = Object.entries(tvUpdates).some(
                ([k, v]) => !(k in storedShow) || !sameVal(v, storedShow[k]),
              )
              if (tvDirty) {
                const tvUpdate = await supabaseAdmin.from('tv_shows').update(tvUpdates).eq('id', parseInt(item.id))
                if (tvUpdate.error && /(?:genre_ids|original_language|origin_country)/.test(tvUpdate.error.message) && /(?:does not exist|could not find)/i.test(tvUpdate.error.message)) {
                  delete tvUpdates.genre_ids
                  delete tvUpdates.original_language
                  delete tvUpdates.origin_country
                  check(await supabaseAdmin.from('tv_shows').update(tvUpdates).eq('id', parseInt(item.id)))
                } else check(tvUpdate)
              }
              if (nextStatus.changed) {
                item.series_status = nextStatus.status
                item.tmdb_status = nextStatus.tmdbStatus
              }

              // Seasons TMDB no longer lists or has emptied. Deleted only if they
              // hold nothing of the owner's, checked against the tables just
              // before the delete below. (Season 0 is prevented by DB CHECK.)
              const seasonDeleteCandidates: number[] = []

              // Check whether this show should sync via a TMDB Episode Group
              // (e.g. anime whose seasons TMDB merges into one long Season 1).
              let effectiveGroupId: string | null = isValidEpisodeGroupId(item.tmdb_episode_group_id)
                ? item.tmdb_episode_group_id
                : null
              // Not once a show is joined: splitting this one would need the season
              // numbers the joined show holds.
              if (!effectiveGroupId && !item.joined_shows?.length && shouldProbeEpisodeGroups(data.seasons, item.tmdb_episode_group_id)) {
                try {
                  const egList = await fetchTMDB<{ results?: TmdbEpisodeGroupSummary[] }>(
                    `tv/${item.tmdb_id}/episode_groups`,
                    usage,
                  )
                  const regularSeason = data.seasons?.find((s) => s.season_number > 0 && (s.episode_count ?? 0) > 0)
                  const picked = pickSeasonEpisodeGroup(egList?.results, regularSeason?.episode_count ?? 0)
                  if (picked) effectiveGroupId = picked.id
                } catch (e) {
                  console.warn(`Episode groups lookup failed for "${item.title}":`, e)
                }
              }

              // The group and the seasons it leaves behind are the title's own
              // show only; a joined show's seasons are never its to move or prune.
              const ownPart = parts[0]
              const ownSeasons = (item.seasons ?? []).filter((season) => inPart(ownPart, season.season_number))
              const joinedSeasons = (item.seasons ?? []).filter((season) => !inPart(ownPart, season.season_number))
              let syncedViaEpisodeGroup = false
              if (effectiveGroupId) {
                try {
                  const groupedSeasons = (await readGroupedSeasons(
                    () => fetchTMDB<TmdbEpisodeGroupDetail>(`tv/episode_group/${effectiveGroupId}`, usage),
                    item.tmdb_episode_group_id === effectiveGroupId,
                    data.episode_run_time?.[0] ?? null,
                  ))?.filter((season) => inPart(ownPart, season.season_number))
                  if (groupedSeasons) {
                    syncedViaEpisodeGroup = true
                    if (item.tmdb_episode_group_id !== effectiveGroupId) {
                      check(await supabaseAdmin
                        .from('tv_shows')
                        .update({ tmdb_episode_group_id: effectiveGroupId })
                        .eq('id', parseInt(item.id)))
                      item.tmdb_episode_group_id = effectiveGroupId
                      changes.push(`${item.title}: split into ${groupedSeasons.length} seasons via TMDB episode group`)
                    }

                    const existingSeasonByNumber = new Map(
                      ownSeasons.map((ls) => [ls.season_number, ls]),
                    )
                    const existingEpBySource = new Map<string, { seasonId: number; ep: SyncSeason['episodes'][number] }>()
                    for (const ls of ownSeasons) {
                      for (const ep of ls.episodes) {
                        existingEpBySource.set(`${ls.season_number}:${ep.episode_number}`, { seasonId: ls.id, ep })
                      }
                    }

                    const seasonCheckedAt = new Date().toISOString()
                    const claimedEpisodeIds = new Set<number>()
                    const nextSeasons: SyncSeason[] = []

                    // 1. Ensure all target tv_show_seasons rows exist first so
                    //    episodes can be moved cleanly across season_ids.
                    const targetSeasonIds = new Map<number, number>()
                    for (const gs of groupedSeasons) {
                      const localSeason = existingSeasonByNumber.get(gs.season_number)
                      if (!localSeason?.id) {
                        const { data: insertedSeason, error: sErr } = await supabaseAdmin
                          .from('tv_show_seasons')
                          .upsert(
                            {
                              tv_show_id: parseInt(item.id),
                              season_number: gs.season_number,
                              release_date: gs.release_date,
                            },
                            { onConflict: 'tv_show_id,season_number' },
                          )
                          .select('id')
                          .single()
                        if (sErr || !insertedSeason) throw sErr ?? new Error(`grouped season ${gs.season_number} upsert returned no row`)
                        targetSeasonIds.set(gs.season_number, insertedSeason.id)
                      } else {
                        targetSeasonIds.set(gs.season_number, localSeason.id)
                        if ((localSeason.release_date ?? null) !== (gs.release_date ?? null)) {
                          check(await supabaseAdmin
                            .from('tv_show_seasons')
                            .update({ release_date: gs.release_date })
                            .eq('id', localSeason.id))
                        }
                      }
                    }

                    // 2. Move or upsert each episode into its grouped season.
                    for (const gs of groupedSeasons) {
                      const seasonId = targetSeasonIds.get(gs.season_number)!
                      const localSeason = existingSeasonByNumber.get(gs.season_number)
                      const existingByTargetNum = new Map(
                        (localSeason?.episodes ?? []).map((e) => [e.episode_number, e]),
                      )
                      const nextSeasonEpisodes: SyncSeason['episodes'] = []
                      const epsToUpsert: Record<string, unknown>[] = []

                      for (const ep of gs.episodes) {
                        const { tmdb_rating, tmdb_votes } = pickTmdbEpisodeScores({
                          vote_average: ep.vote_average ?? undefined,
                          vote_count: ep.vote_count ?? undefined,
                        })
                        const atTarget = existingByTargetNum.get(ep.episode_number)
                        const atSource = existingEpBySource.get(`${ep.source_season_number}:${ep.source_episode_number}`)

                        if (atTarget && atTarget.id != null && !claimedEpisodeIds.has(atTarget.id)) {
                          claimedEpisodeIds.add(atTarget.id)
                          nextSeasonEpisodes.push({
                            id: atTarget.id,
                            episode_number: ep.episode_number,
                            title: ep.title,
                            runtime: ep.runtime,
                            release_date: ep.release_date,
                            watched: atTarget.watched ?? null,
                            imdb_id: atTarget.imdb_id ?? null,
                            imdb_rating: atTarget.imdb_rating ?? null,
                            imdb_checked_at: atTarget.imdb_checked_at,
                            tmdb_rating,
                            tmdb_votes,
                          })
                          if (
                            (atTarget.title ?? null) !== ep.title ||
                            (atTarget.runtime ?? null) !== ep.runtime ||
                            (atTarget.release_date ?? null) !== ep.release_date ||
                            (atTarget.tmdb_rating ?? null) !== tmdb_rating ||
                            (atTarget.tmdb_votes ?? null) !== tmdb_votes
                          ) {
                            epsToUpsert.push({
                              season_id: seasonId,
                              episode_number: ep.episode_number,
                              title: ep.title,
                              runtime: ep.runtime,
                              release_date: ep.release_date,
                              tmdb_rating,
                              tmdb_votes,
                            })
                          }
                        } else if (
                          !atTarget &&
                          atSource &&
                          atSource.ep.id != null &&
                          !claimedEpisodeIds.has(atSource.ep.id) &&
                          atSource.seasonId !== seasonId
                        ) {
                          // Move the existing row across seasons in place so
                          // watched, watched_at, and watchlist_ratings FKs survive.
                          claimedEpisodeIds.add(atSource.ep.id)
                          check(await supabaseAdmin
                            .from('tv_show_episodes')
                            .update({
                              season_id: seasonId,
                              episode_number: ep.episode_number,
                              title: ep.title,
                              runtime: ep.runtime,
                              release_date: ep.release_date,
                              tmdb_rating,
                              tmdb_votes,
                            })
                            .eq('id', atSource.ep.id))
                          nextSeasonEpisodes.push({
                            id: atSource.ep.id,
                            episode_number: ep.episode_number,
                            title: ep.title,
                            runtime: ep.runtime,
                            release_date: ep.release_date,
                            watched: atSource.ep.watched ?? null,
                            imdb_id: atSource.ep.imdb_id ?? null,
                            imdb_rating: atSource.ep.imdb_rating ?? null,
                            imdb_checked_at: atSource.ep.imdb_checked_at,
                            tmdb_rating,
                            tmdb_votes,
                          })
                        } else {
                          epsToUpsert.push({
                            season_id: seasonId,
                            episode_number: ep.episode_number,
                            title: ep.title,
                            runtime: ep.runtime,
                            release_date: ep.release_date,
                            tmdb_rating,
                            tmdb_votes,
                          })
                          nextSeasonEpisodes.push({
                            episode_number: ep.episode_number,
                            title: ep.title,
                            runtime: ep.runtime,
                            release_date: ep.release_date,
                            watched: null,
                            imdb_id: null,
                            imdb_rating: null,
                            tmdb_rating,
                            tmdb_votes,
                          })
                        }
                      }

                      if (epsToUpsert.length > 0) {
                        check(await supabaseAdmin.from('tv_show_episodes').upsert(epsToUpsert, { onConflict: 'season_id,episode_number' }))
                      }

                      // Never write `watched: false` onto tv_show_seasons — its
                      // AFTER UPDATE trigger would unwatch every episode in the
                      // season. Only promote to `true` when every episode is
                      // already watched.
                      const allWatched = nextSeasonEpisodes.length > 0 && nextSeasonEpisodes.every((e) => e.watched === true)
                      const { error: seasonMetaErr } = await supabaseAdmin
                        .from('tv_show_seasons')
                        .update({
                          episodes_checked_at: seasonCheckedAt,
                          ...(allWatched ? { watched: true } : {}),
                        })
                        .eq('id', seasonId)
                      if (seasonMetaErr) console.warn(`Grouped season meta update failed for "${item.title}" S${gs.season_number}:`, seasonMetaErr)

                      nextSeasons.push({
                        id: seasonId,
                        season_number: gs.season_number,
                        release_date: gs.release_date ?? undefined,
                        trailer_key: localSeason?.trailer_key,
                        trailer_checked_at: localSeason?.trailer_checked_at,
                        episodes_checked_at: seasonCheckedAt,
                        scores_checked_at: localSeason?.scores_checked_at,
                        episodes: nextSeasonEpisodes,
                      })
                    }

                    // 3. Prune any unclaimed leftover episodes and extra seasons.
                    const leftoverIds: number[] = []
                    for (const ls of ownSeasons) {
                      for (const ep of ls.episodes) {
                        if (typeof ep.id === 'number' && !claimedEpisodeIds.has(ep.id)) {
                          leftoverIds.push(ep.id)
                        }
                      }
                      if (!targetSeasonIds.has(ls.season_number)) {
                        seasonDeleteCandidates.push(ls.id)
                      }
                    }
                    if (leftoverIds.length > 0) {
                      const rpcResult = await supabaseAdmin.rpc('prune_unowned_tv_episodes', { p_ids: leftoverIds })
                      if (isMissingRpcError(rpcResult.error)) {
                        const rated = await ratedEpisodes(supabaseAdmin, leftoverIds)
                        const doomed = rated ? leftoverIds.filter((id) => !rated.has(id)) : []
                        if (doomed.length > 0) {
                          check(await supabaseAdmin.from('tv_show_episodes').delete().in('id', doomed).or(UNWATCHED_ONLY))
                        }
                      } else {
                        check(rpcResult)
                      }
                    }

                    item.seasons = [...nextSeasons, ...joinedSeasons]
                  }
                } catch (e) {
                  // Fails the title. Going on to TMDB's default seasons would
                  // add a second copy of episodes already split by the group.
                  console.error(`Episode group sync failed for "${item.title}" (${effectiveGroupId}):`, e)
                  throw e
                }
              }

              // One part's seasons, by TMDB's own list of them. `seasonNumber` is
              // the title's; `s.season_number` is the part's, for TMDB alone.
              const syncPart = async (part: SeriesPart, details: TMDBDetails) => {
                const tmdbSeasons = details.seasons
                if (!tmdbSeasons) return
                const localSeasons = (item.seasons ?? []).filter((ls) => inPart(part, ls.season_number))
                // A season that fails fails its title: counted as synced, the
                // show would sit with stale episodes under a green log row.
                let seasonFailed = false
                const maxLocalSeasonNumber = Math.max(0, ...(localSeasons.map((ls) => ls.season_number)))
                const now = new Date()
                now.setHours(0, 0, 0, 0)
                const ninetyDaysAgo = new Date(now)
                ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90)
                const isShowCurrentlyAiring = details.status === 'Returning Series' || details.status === 'In Production'
                const isShowSettled = details.status === 'Ended' || details.status === 'Canceled'

                await Promise.all(
                  tmdbSeasons.map(async (s) => {
                    if (s.season_number === 0) return
                    const seasonNumber = part.offset + s.season_number

                    const localSeason = localSeasons.find((ls) => ls.season_number === seasonNumber)
                    if (s.episode_count === 0) {
                      if (localSeason && localSeason.episodes.length === 0) {
                        seasonDeleteCandidates.push(localSeason.id)
                      }
                      return
                    }
                    if (!inPart(part, seasonNumber)) {
                      changes.push(`${item.title}: a new season was left out, a joined show has its number`)
                      return
                    }

                    try {
                      const seasonReleaseDate = s.air_date ? new Date(s.air_date) : null
                      const localEpisodeCount = localSeason?.episodes?.length || 0
                      const hasEpisodeCountChanged = localEpisodeCount !== s.episode_count
                      // Settled seasons on Ended/Canceled shows >90 days old with
                      // aired episodes already stored don't need nightly re-reads
                      // just because TMDB counts air-date-less specials/TBA rows.
                      const settledWithTbaMismatch =
                        !target &&
                        isShowSettled &&
                        Boolean(localSeason?.trailer_checked_at) &&
                        Boolean(localSeason?.episodes_checked_at) &&
                        localEpisodeCount > 0 &&
                        seasonReleaseDate != null &&
                        seasonReleaseDate < ninetyDaysAgo
                      const isRecentOrActiveSeason =
                        !localSeason ||
                        !seasonReleaseDate ||
                        seasonReleaseDate >= ninetyDaysAgo ||
                        (isShowCurrentlyAiring && seasonNumber >= maxLocalSeasonNumber - 1)
                      let needsEpisodeScoresBackfill = false
                      if (
                        !target &&
                        !isRecentOrActiveSeason &&
                        !(!settledWithTbaMismatch && hasEpisodeCountChanged) &&
                        localSeason &&
                        !localSeason.episodes_checked_at &&
                        episodeScoresBackfillLeft > 0
                      ) {
                        episodeScoresBackfillLeft--
                        needsEpisodeScoresBackfill = true
                      }
                      const shouldUpdateEpisodes =
                        Boolean(target) ||
                        isRecentOrActiveSeason ||
                        (!settledWithTbaMismatch && hasEpisodeCountChanged) ||
                        needsEpisodeScoresBackfill

                      if (!shouldUpdateEpisodes) {
                        // Still update release_date if TMDB's changed, and queue
                        // trailer backfill if unchecked.
                        if (localSeason && (localSeason.release_date ?? null) !== (s.air_date || null)) {
                          check(await supabaseAdmin
                            .from('tv_show_seasons')
                            .update({ release_date: s.air_date || null })
                            .eq('id', localSeason.id))
                        }
                        if (
                          backfillTrailers && localSeason && !localSeason.trailer_checked_at &&
                          trailerBackfill.length < MAX_TRAILER_BACKFILL_PER_RUN
                        ) {
                          trailerBackfill.push({ seasonId: localSeason.id, tmdbId: part.tmdbId, seasonNumber: s.season_number, title: item.title })
                        }
                        return
                      }

                      // Re-read for its episodes anyway, so the season's
                      // trailer rides along on the same call.
                      const sDetails = await fetchTMDB<TMDBSeasonDetails>(
                        `tv/${part.tmdbId}/season/${s.season_number}`,
                        usage,
                        { append_to_response: 'videos', ...VIDEO_PARAMS },
                      )
                      const validEpisodes = (sDetails?.episodes || []).filter(hasAirDate)

                      if (validEpisodes.length > 0) {
                        let seasonId: number
                        if (!localSeason?.id) {
                          const { data: insertedSeason, error: sErr } = await supabaseAdmin
                            .from('tv_show_seasons')
                            .upsert(
                              {
                                tv_show_id: parseInt(item.id),
                                season_number: seasonNumber,
                                release_date: s.air_date || null,
                              },
                              { onConflict: 'tv_show_id,season_number' },
                            )
                            .select('id')
                            .single()
                          if (sErr || !insertedSeason) throw sErr ?? new Error(`season ${seasonNumber} upsert returned no row`)
                          seasonId = insertedSeason.id
                        } else {
                          seasonId = localSeason.id
                          if ((localSeason.release_date ?? null) !== (s.air_date || null)) {
                            check(await supabaseAdmin
                              .from('tv_show_seasons')
                              .update({ release_date: s.air_date || null })
                              .eq('id', seasonId))
                          }
                        }

                        if (validEpisodes.length > localEpisodeCount) {
                          changes.push(
                            `${item.title}: +${validEpisodes.length - localEpisodeCount} new episode(s) (S${seasonNumber})`,
                          )
                        }
                        const existingByNumber = new Map(
                          (localSeason?.episodes ?? []).map((e) => [e.episode_number, e]),
                        )
                        const nextSeasonEpisodes: SyncSeason['episodes'] = []
                        const epsToUpsert = validEpisodes.flatMap((v) => {
                          const title = v.name || `Episode ${v.episode_number}`
                          const runtime = v.runtime || details.episode_run_time?.[0] || null
                          const releaseDate = v.air_date
                          const { tmdb_rating, tmdb_votes } = pickTmdbEpisodeScores(v)
                          const existing = existingByNumber.get(v.episode_number)
                          nextSeasonEpisodes.push({
                            id: existing?.id,
                            episode_number: v.episode_number,
                            title,
                            runtime,
                            release_date: releaseDate,
                            watched: existing?.watched ?? null,
                            imdb_id: existing?.imdb_id ?? null,
                            imdb_rating: existing?.imdb_rating ?? null,
                            imdb_checked_at: existing?.imdb_checked_at,
                            tmdb_rating,
                            tmdb_votes,
                          })
                          if (
                            existing &&
                            (existing.title ?? null) === title &&
                            (existing.runtime ?? null) === runtime &&
                            (existing.release_date ?? null) === releaseDate &&
                            (existing.tmdb_rating ?? null) === tmdb_rating &&
                            (existing.tmdb_votes ?? null) === tmdb_votes
                          ) {
                            return []
                          }
                          // No `watched`: the upsert's SET list is exactly the
                          // keys sent, so leaving it out keeps the owner's
                          // value. Sending the copy read at the start of the
                          // run reverted any episode marked watched since,
                          // cleared its watched_at and fired the watch
                          // triggers as if the owner had unwatched it. A new
                          // episode takes the column default, unwatched.
                          return [{
                            season_id: seasonId,
                            episode_number: v.episode_number,
                            title,
                            runtime,
                            release_date: releaseDate,
                            tmdb_rating,
                            tmdb_votes,
                          }]
                        })
                        if (epsToUpsert.length > 0) {
                          check(await supabaseAdmin.from('tv_show_episodes').upsert(epsToUpsert, { onConflict: 'season_id,episode_number' }))
                        }

                        const validNumberSet = new Set(validEpisodes.map((v) => v.episode_number))
                        const unlistedLocalEpisodes = (localSeason?.episodes ?? [])
                          .filter((e) => !validNumberSet.has(e.episode_number))
                        const toDeleteIds = unlistedLocalEpisodes
                          .map((e) => e.id)
                          .filter((id): id is number => typeof id === 'number')
                        const deletedEpisodeIds = new Set<number>()
                        if (toDeleteIds.length > 0) {
                          // Episodes TMDB no longer lists, or whose air date it
                          // has blanked. Delete atomically via RPC so an owner
                          // watch/rating arriving mid-run cannot be clobbered;
                          // fall back to the two-step guard if the RPC migration
                          // has not landed yet.
                          const rpcResult = await supabaseAdmin.rpc('prune_unowned_tv_episodes', { p_ids: toDeleteIds })
                          if (isMissingRpcError(rpcResult.error)) {
                            const rated = await ratedEpisodes(supabaseAdmin, toDeleteIds)
                            if (!rated) console.warn(`Kept ${toDeleteIds.length} episode(s) of "${item.title}" S${seasonNumber} TMDB no longer lists: the ratings read was incomplete`)
                            const doomed = rated ? toDeleteIds.filter((id) => !rated.has(id)) : []
                            if (doomed.length > 0) {
                              const { data: deletedRows } = check(
                                await supabaseAdmin.from('tv_show_episodes').delete().in('id', doomed).or(UNWATCHED_ONLY).select('id'),
                              )
                              for (const row of deletedRows ?? []) {
                                if (typeof row.id === 'number') deletedEpisodeIds.add(row.id)
                              }
                            }
                          } else {
                            check(rpcResult)
                            for (const id of Array.isArray(rpcResult.data) ? rpcResult.data : []) {
                              if (typeof id === 'number') deletedEpisodeIds.add(id)
                            }
                          }
                        }
                        for (const keptEp of unlistedLocalEpisodes) {
                          if (typeof keptEp.id === 'number' && !deletedEpisodeIds.has(keptEp.id)) {
                            nextSeasonEpisodes.push(keptEp)
                          }
                        }

                        const nextTrailerKey = pickTrailerKey(sDetails?.videos?.results, s.season_number) ?? null
                        const seasonCheckedAt = new Date().toISOString()
                        if (
                          !localSeason?.episodes_checked_at ||
                          !localSeason?.trailer_checked_at ||
                          (localSeason?.trailer_key ?? null) !== nextTrailerKey
                        ) {
                          // After the episodes and unchecked: a failed trailer
                          // write must not fail a title whose episodes are fine.
                          const { error: trailerError } = await supabaseAdmin
                            .from('tv_show_seasons')
                            .update({
                              trailer_key: nextTrailerKey,
                              trailer_checked_at: seasonCheckedAt,
                              episodes_checked_at: seasonCheckedAt,
                            })
                            .eq('id', seasonId)
                          if (trailerError) console.warn(`Trailer write failed for "${item.title}" S${seasonNumber}:`, trailerError)
                        }

                        if (localSeason) {
                          localSeason.release_date = s.air_date || undefined
                          localSeason.trailer_key = nextTrailerKey ?? undefined
                          localSeason.trailer_checked_at = localSeason.trailer_checked_at || seasonCheckedAt
                          localSeason.episodes_checked_at = localSeason.episodes_checked_at || seasonCheckedAt
                          localSeason.episodes = nextSeasonEpisodes
                        } else {
                          if (!item.seasons) item.seasons = []
                          item.seasons.push({
                            id: seasonId,
                            season_number: seasonNumber,
                            release_date: s.air_date || undefined,
                            trailer_key: nextTrailerKey ?? undefined,
                            trailer_checked_at: seasonCheckedAt,
                            episodes_checked_at: seasonCheckedAt,
                            episodes: nextSeasonEpisodes,
                          })
                        }
                      } else if (localSeason) {
                        const hasWatched = localSeason.episodes.some((ep) => watchedEpisodes.has(`${item.id}-s${seasonNumber}-e${ep.episode_number}`))
                        if (!hasWatched) seasonDeleteCandidates.push(localSeason.id)
                      }
                    } catch (e) {
                      console.error(`Failed to sync season ${seasonNumber} for "${item.title}":`, e)
                      seasonFailed = true
                    }
                  }),
                )
                // Before the cleanup below, which deletes local seasons TMDB
                // lacks and should not run on a half-read show.
                if (seasonFailed) throw new Error('one or more seasons failed to sync')

                for (const localSeason of localSeasons) {
                  const existsInTmdb = tmdbSeasons.some((ts) => part.offset + ts.season_number === localSeason.season_number)
                  if (!existsInTmdb) {
                    const hasWatchedEps = localSeason.episodes.some((ep) => watchedEpisodes.has(`${item.id}-s${localSeason.season_number}-e${ep.episode_number}`))
                    if (!hasWatchedEps) seasonDeleteCandidates.push(localSeason.id)
                  }
                }
              }
              if (!syncedViaEpisodeGroup) await syncPart(ownPart, data)
              for (const { part, details } of joinedParts) {
                if (!details) continue
                await syncPart(part, details)
                const imdbId = details.external_ids?.imdb_id
                for (const season of item.seasons ?? []) {
                  if (inPart(part, season.season_number)) {
                    season.joined = { imdbId: isImdbId(imdbId) ? imdbId : undefined, seasonNumber: season.season_number - part.offset }
                  }
                }
              }

              if (seasonDeleteCandidates.length > 0) {
                // `watchedEpisodes` is from the start of the run and knows
                // nothing of ratings. Delete atomically via RPC; fall back to
                // the two-step guard if the RPC migration has not landed yet.
                const deletedSeasonIds = new Set<number>()
                const rpcResult = await supabaseAdmin.rpc('prune_unowned_tv_seasons', { p_ids: seasonDeleteCandidates })
                if (isMissingRpcError(rpcResult.error)) {
                  const keep = await seasonsToKeep(supabaseAdmin, seasonDeleteCandidates)
                  if (!keep) console.warn(`Kept ${seasonDeleteCandidates.length} season(s) of "${item.title}" queued for deletion: the episode or ratings read was incomplete`)
                  const doomed = keep ? seasonDeleteCandidates.filter((id) => !keep.has(id)) : []
                  if (doomed.length > 0) {
                    check(await supabaseAdmin.from('tv_show_seasons').delete().in('id', doomed))
                    for (const id of doomed) deletedSeasonIds.add(id)
                  }
                } else {
                  check(rpcResult)
                  for (const id of Array.isArray(rpcResult.data) ? rpcResult.data : []) {
                    if (typeof id === 'number') deletedSeasonIds.add(id)
                  }
                }
                if (deletedSeasonIds.size > 0) {
                  item.seasons = item.seasons?.filter((ls) => !deletedSeasonIds.has(ls.id))
                }
              }
            }
            // Spend no streaming allowance on a link just supplied by TMDB.
            item.platform = commonUpdates.platform as string
            if (homepageLink) item.watch_links = { ...item.watch_links, [homepageLink[0]]: homepageLink[1] }
            itemsSynced++
          } catch (itemError) {
            console.error(`Error syncing item ${item.title}:`, itemError)
            failedTitles.push(item.title)
            if (item.category === 'TV Shows') failedShowIds.add(item.id)
          }
        }),
      )
      await run.progress({ total: itemsToSync.length, done: i + chunk.length, failed: failedTitles.length })
    }

    // Wikidata pass: the last nightly part answers tmdb-proxy's two Wikidata
    // lookups with the proxy's own code (_shared/wikidata-lookups.ts) and
    // stores them in watchlist_wikidata_cache, which Discover and Franchises
    // read before asking the proxy. Spin-offs are answered for the seed list
    // a signed-out visitor sends, so a hidden or stopped show is never a seed;
    // a browser with another list (the owner, or the library changed since)
    // asks the proxy as before. Only a whole answer is stored: every TMDB
    // poster and date answered, and the franchise-sibling queries answered
    // (a night they time out would otherwise replace a good row with one
    // missing every franchise series). Otherwise a
    // row for tonight's seed list stays (the browser stops trusting it after
    // 48 hours), and a row for any other list is deleted: it can no longer
    // match a visitor, and it may name a show hidden or stopped since.
    //
    // Beside them it reads every title's Rotten Tomatoes and Metacritic page
    // ids and Tomatometer by IMDb id, for the Inspector's score links.
    //
    // It starts once the titles are synced and runs beside the best-effort
    // passes below, which can each run to the ceiling, so they cannot starve
    // it; it is awaited before the run logs. Its calls are network waits.
    const runWikidataPass = async (): Promise<void> => {
      const seeds = visitorTvSeedIds(shows.flatMap((show) => [show.tmdb_id, ...(show.joined_shows ?? []).map((joined) => joined.tmdb_id)]
        .map((tmdb_id) => ({ tmdb_id, library_state: show.library_state }))))
      const clearOtherSeedLists = async () => {
        const { error } = await supabaseAdmin
          .from('watchlist_wikidata_cache')
          .delete()
          .eq('lookup', 'tv-spinoffs')
          .neq('seed_ids', `{${seeds.join(',')}}`)
        if (error) console.warn(`[Sync ${runLabel}] Wikidata cache clear failed for tv-spinoffs:`, error.message)
      }
      const remainingMs = MAX_EXECUTION_TIME_MS - (Date.now() - startTime)
      if (remainingMs < WIKIDATA_PASS_MIN_MS) {
        console.warn(`[Sync ${runLabel}] Wikidata cache skipped: ${Math.round(remainingMs / 1000)}s left.`)
        await clearOtherSeedLists()
        return
      }
      const signal = AbortSignal.timeout(remainingMs)
      const spinoffsSkipped = seeds.length > 0 && remainingMs < WIKIDATA_SPINOFF_MIN_MS
      const storeLookup = async (row: WikidataCacheRow): Promise<boolean> => {
        const { error } = await supabaseAdmin.from('watchlist_wikidata_cache').upsert(row, { onConflict: 'lookup' })
        if (error) console.warn(`[Sync ${runLabel}] Wikidata cache upsert failed for ${row.lookup}:`, error.message)
        return !error
      }
      const bestEffort = async <T>(endpoint: string, run: () => Promise<T>): Promise<T | null> => {
        try {
          return await run()
        } catch {
          console.warn(`[Sync ${runLabel}] Wikidata ${endpoint} failed`)
          return null
        }
      }
      // Critic page ids and the Tomatometer for every title with an IMDb id,
      // in batches, written in one RPC that touches only changed rows.
      const movieImdbIds = new Set(movies.flatMap((movie) => movie.imdb_id ? [movie.imdb_id] : []))
      const criticTitles = [
        ...[...movieImdbIds].map((imdbId) => ({ imdbId, media: 'movie' as const })),
        ...shows.flatMap((show) => show.imdb_id ? [{ imdbId: show.imdb_id, media: 'tv' as const }] : []),
      ]
      const [spinoffs, universes, critics, watchLinks] = await Promise.all([
        seeds.length === 0 || spinoffsSkipped
          ? Promise.resolve(null)
          : bestEffort('tv-spinoffs', () => fetchTvSpinoffs(spinoffSeedIds(seeds), {
            tmdbApiKey: TMDB_API_KEY, signal, usage,
            spinoffTimeoutMs: WIKIDATA_SPINOFF_QUERY_TIMEOUT_MS,
            franchiseTimeoutMs: WIKIDATA_SPINOFF_QUERY_TIMEOUT_MS,
          })),
        TMDB_API_KEY
          ? bestEffort('film-universes', () => fetchFilmUniverses(usage, { tmdbApiKey: TMDB_API_KEY, signal }))
          : Promise.resolve(null),
        bestEffort('critic-links', () => fetchCriticLinks(criticTitles, signal, usage)),
        bestEffort('watch-links', () => fetchWatchLinks(criticTitles, signal, usage)),
      ])
      let watchLinkOutcome = 'failed'
      if (watchLinks && watchLinks.rows.length > 0) {
        const { data: watchRows, error: watchError } = await supabaseAdmin.rpc('set_watch_links', {
          p_movies: watchLinks.rows.filter((row) => movieImdbIds.has(row.imdb_id)),
          p_shows: watchLinks.rows.filter((row) => !movieImdbIds.has(row.imdb_id)),
        })
        watchLinkOutcome = watchError
          ? `write failed (${watchError.message})`
          : `${watchLinks.rows.length} read, ${watchRows ?? 0} changed`
      } else if (watchLinks) {
        watchLinkOutcome = 'none read'
      }
      if (watchLinks?.failedBatches) watchLinkOutcome += `, ${watchLinks.failedBatches} batches failed`
      let criticOutcome = 'failed'
      if (critics && critics.links.length > 0) {
        const { data: criticRows, error: criticError } = await supabaseAdmin.rpc('set_critic_links', {
          p_movies: critics.links.filter((link) => movieImdbIds.has(link.imdb_id)),
          p_shows: critics.links.filter((link) => !movieImdbIds.has(link.imdb_id)),
        })
        criticOutcome = criticError
          ? `write failed (${criticError.message})`
          : `${critics.links.length} read, ${criticRows ?? 0} changed`
      } else if (critics) {
        criticOutcome = 'none read'
      }
      if (critics?.failedBatches) criticOutcome += `, ${critics.failedBatches} batches failed`
      const spinoffsStored = spinoffs?.complete === true && spinoffs.siblings !== 'failed' &&
        await storeLookup(tvSpinoffCacheRow(seeds, spinoffs.links, new Date().toISOString()))
      if (!spinoffsStored) await clearOtherSeedLists()
      const universesStored = universes !== null &&
        await storeLookup(filmUniverseCacheRow(universes, new Date().toISOString()))
      const spinoffOutcome = !spinoffs
        ? (seeds.length === 0 ? 'no seeds' : spinoffsSkipped ? 'skipped (too little time)' : 'failed')
        : `${spinoffs.links.length} links, siblings ${spinoffs.siblings}${spinoffs.complete ? '' : ', TMDB incomplete'}, ${spinoffsStored ? 'stored' : 'not stored'}`
      const universeOutcome = !TMDB_API_KEY
        ? 'no TMDB key'
        : !universes ? 'failed' : `${universes.length} films, ${universesStored ? 'stored' : 'not stored'}`
      console.log(`[Sync ${runLabel}] Wikidata cache (${Math.round(remainingMs / 1000)}s left): tv-spinoffs (${seeds.length} seeds) ${spinoffOutcome}; film-universes ${universeOutcome}; critic links (${criticTitles.length} titles) ${criticOutcome}; watch links ${watchLinkOutcome}.`)
    }
    const wikidataPass = shard && shard.index === shard.count - 1
      ? runWikidataPass().catch((error) => console.warn(`[Sync ${runLabel}] Wikidata pass failed:`, error))
      : Promise.resolve()

    background.push(wikidataPass)

    // Streaming Availability API (Movie of the Night via RapidAPI) fills direct
    // UK deep links for licensed titles that neither Wikidata nor TMDB homepage
    // carries. All syncs reserve against the same billing period before fetching.
    const runStreamingAvailabilityPass = async () => {
      if (!STREAMING_AVAILABILITY_API_KEY) return
      const timeLeft = MAX_EXECUTION_TIME_MS - (Date.now() - startTime) - 5000
      const maximum = Math.min(target ? 1 : STREAMING_AVAILABILITY_MAX_PER_SHARD, Math.floor(timeLeft / 1500))
      const candidates = await streamingBatch(itemsToSync, maximum, async (ids, max) => {
        const result = await supabaseAdmin.rpc('claim_streaming_lookups', { p_candidates: ids, p_max: max })
        if (result.error) throw new Error('Streaming allowance unavailable')
        return result.data
      })
      if (!candidates.length) return

      const checked: string[] = []
      const movieRows: { imdb_id: string; watch_links: Record<string, string> }[] = []
      const showRows: { imdb_id: string; watch_links: Record<string, string> }[] = []
      let fetched = 0
      let stoppedEarly = false
      let reported: { used: number; at: string } | undefined

      for (const [index, item] of candidates.entries()) {
        if (stoppedEarly) break
        // Pace every attempt, including errors and missing titles.
        if (index) await new Promise(resolve => setTimeout(resolve, 1100))
        if (Date.now() - startTime >= MAX_EXECUTION_TIME_MS - 5_000) break
        try {
          const res = await measuredFetch(fetch, usage, 'streaming_availability', () => 'shows/:id')(
            `https://streaming-availability.p.rapidapi.com/shows/${encodeURIComponent(item.imdb_id!)}?country=gb`,
            {
              headers: {
                'X-RapidAPI-Key': STREAMING_AVAILABILITY_API_KEY,
                'X-RapidAPI-Host': 'streaming-availability.p.rapidapi.com',
              },
              signal: AbortSignal.timeout(8_000),
            },
          )
          const used = streamingUsage(res.headers)
          if (used !== null && (!reported || used >= reported.used)) {
            reported = { used, at: new Date().toISOString() }
            if (used >= 990) stoppedEarly = true
          }
          if (res.status === 429 || res.status === 403) {
            stoppedEarly = true
            break
          }
          if (res.status === 404) checked.push(item.imdb_id!)
          if (!res.ok) continue
          const payload = await res.json()
          const options = payload?.streamingOptions ?? payload?.result?.streamingOptions
          if (!options || typeof options !== 'object' || Array.isArray(options) || ('gb' in options && !Array.isArray(options.gb))) continue
          const links = parseStreamingAvailabilityLinks(payload)
          checked.push(item.imdb_id!)
          fetched++
          if (Object.keys(links).length > 0) {
            const row = { imdb_id: item.imdb_id!, watch_links: links }
            if (item.category === 'Movies') movieRows.push(row)
            else showRows.push(row)
          }
        } catch {
          // Best-effort: skip network/timeout errors without failing the sync.
        }
      }

      if (reported) {
        const { error } = await supabaseAdmin.rpc('report_streaming_usage', {
          p_used: reported.used, p_observed_at: reported.at,
        })
        if (error) console.warn('Unable to reconcile streaming usage.')
      }
      if (movieRows.length > 0 || showRows.length > 0) {
        const { data: updated, error } = await supabaseAdmin.rpc('set_watch_links', {
          p_movies: movieRows,
          p_shows: showRows,
        })
        console.log(
          `[Sync ${runLabel}] Streaming Availability: ${fetched}/${candidates.length} fetched, ${movieRows.length + showRows.length} matched, ${updated ?? 0} changed${error ? ` (write error: ${error.message})` : ''}${stoppedEarly ? ' (rate-limited)' : ''}.`,
        )
        if (error) return
      } else {
        console.log(
          `[Sync ${runLabel}] Streaming Availability: ${fetched}/${candidates.length} fetched, 0 new links${stoppedEarly ? ' (rate-limited)' : ''}.`,
        )
      }
      // Reserve a short retry on errors, a month for completed lookups even
      // when the provider only returned links for other platforms.
      if (checked.length) {
        const completed_at = new Date().toISOString()
        const retry_at = new Date(Date.now() + 30 * 86400_000).toISOString()
        check(await supabaseAdmin.from('streaming_link_checks').update({ completed_at, retry_at }).in('imdb_id', checked))
      }
    }
    const streamingAvailabilityPass = (target || shard) && STREAMING_AVAILABILITY_API_KEY
      ? runStreamingAvailabilityPass().catch((error) => console.warn(`[Sync ${runLabel}] Streaming Availability pass failed:`, error))
      : Promise.resolve()
    background.push(streamingAvailabilityPass)

    // Season trailer backfill, after the sync proper so it can neither fail a
    // title nor spend the time a title needs. Best effort: a season that
    // fails here, or that the ceiling cuts off, stays unchecked for next run.
    let trailersBackfilled = 0
    let nextBackfill = 0
    await Promise.all(
      Array.from({ length: Math.min(TRAILER_BACKFILL_CONCURRENCY, trailerBackfill.length) }, async () => {
        while (nextBackfill < trailerBackfill.length && Date.now() - startTime < MAX_EXECUTION_TIME_MS) {
          const season = trailerBackfill[nextBackfill++]
          try {
            const videos = await fetchTMDB<TMDBVideos>(
              `tv/${season.tmdbId}/season/${season.seasonNumber}/videos`,
              usage,
              VIDEO_PARAMS,
            )
            check(await supabaseAdmin
              .from('tv_show_seasons')
              .update({ trailer_key: pickTrailerKey(videos?.results, season.seasonNumber), trailer_checked_at: new Date().toISOString() })
              .eq('id', season.seasonId))
            trailersBackfilled++
          } catch (e) {
            console.warn(`Trailer backfill failed for "${season.title}" S${season.seasonNumber}:`, e)
          }
        }
      }),
    )
    if (trailerBackfill.length > 0) {
      console.log(`[Sync ${runLabel}] Season trailers backfilled: ${trailersBackfilled}/${trailerBackfill.length}.`)
    }

    // OMDb score pass, after the TMDB work so it can neither fail a title nor
    // spend the time a title needs. Its failures are never the run's failures:
    // nothing here touches failedTitles. The key is read here and appears only
    // in the request URL; it is never logged or returned, and a fetch error is
    // logged as a fixed string because its message can carry the URL.
    const omdbStats = { asked: 0, updated: 0, notFound: 0, stoppedByLimit: false }
    const omdbSeasonStats = { asked: 0, updated: 0, notFound: 0, stoppedByLimit: false }
    const omdbKey = Deno.env.get('OMDB_API_KEY')
    // Nightly parts and one-title resyncs only, like the trailer and credits
    // backfills: an unsharded manual run already uses nearly all of the CPU
    // budget (see 20261006090000), and it would spend a third of OMDb's daily
    // 1,000 requests on every press.
    const runOmdb = Boolean(shard || target)
    if (!omdbKey) {
      console.warn(`[Sync ${runLabel}] OMDB_API_KEY is not set; skipping the OMDb score pass.`)
    } else if (!runOmdb) {
      console.log(`[Sync ${runLabel}] Full manual run; the OMDb score pass runs in the nightly parts.`)
    } else {
      const takeOmdbSlot = omdbAllowance(async count => {
        const result = await supabaseAdmin.rpc('reserve_api_requests', { p_provider: 'omdb', p_requested: count })
        if (result.error) throw new Error('OMDb allowance unavailable')
        return result.data
      })
      let omdbClosed = false
      const stopForDay = async () => {
        if (omdbClosed) return
        omdbClosed = true
        // Hold the outstanding allowance so later syncs skip this UTC day.
        const { error } = await supabaseAdmin.rpc('reserve_api_requests', { p_provider: 'omdb', p_requested: 900 })
        if (error) console.warn('Could not persist the OMDb daily stop.')
      }
      const omdbRunCap = isWikidataShard ? OMDB_WIKIDATA_SHARD_MAX : OMDB_MAX_PER_RUN
      const fetchScore = async (id: string, endpoint: string): Promise<OmdbOutcome> => {
        const started = Date.now()
        let statusCode: number | null = null
        let outcome: OmdbOutcome
        try {
          const res = await fetch(
            `https://www.omdbapi.com/?${new URLSearchParams({ i: id, apikey: omdbKey })}`,
            { signal: AbortSignal.timeout(15000) },
          )
          statusCode = res.status
          outcome = await omdbResponse(res, parseOmdbResponse, stopForDay)
        } catch {
          outcome = { kind: 'error', message: 'OMDb request failed' }
        }
        usage.record({
          provider: 'omdb', endpoint, statusCode,
          outcome: outcome.kind === 'limit' ? 'rate_limited' : outcome.kind === 'error' ? 'error' : 'ok',
          durationMs: Date.now() - started,
          errorMessage: outcome.kind === 'error' ? outcome.message : null,
        })
        return outcome
      }
      const queue = omdbQueue(
        [...movies, ...shows].filter(isActiveInNightly), Date.now(), Boolean(target), omdbRunCap,
        item => !shard || Number(item.id) % shard.count === shard.index,
      )
      let consecutiveErrors = 0
      let titleCursor = 0
      await Promise.all(
        Array.from({ length: Math.min(OMDB_SEASON_CONCURRENCY, queue.length) }, async () => {
          while (titleCursor < queue.length) {
            if (
              omdbStats.stoppedByLimit ||
              consecutiveErrors >= OMDB_MAX_CONSECUTIVE_ERRORS ||
              Date.now() - startTime >= MAX_EXECUTION_TIME_MS
            ) {
              break
            }
            const { imdbId, rows } = queue[titleCursor++]
            if (omdbClosed || !await takeOmdbSlot(queue.length - titleCursor + 1)) {
              omdbStats.stoppedByLimit = true
              break
            }
            if (omdbStats.stoppedByLimit || Date.now() - startTime >= MAX_EXECUTION_TIME_MS) break
            omdbStats.asked++
            const outcome = await fetchScore(imdbId, 'title-by-imdb')
            if (outcome.kind === 'limit') {
              omdbStats.stoppedByLimit = true
              break
            }
            if (outcome.kind === 'error') {
              console.warn(`[Sync ${runLabel}] OMDb error for "${rows[0].title}": ${outcome.message}`)
              if (++consecutiveErrors >= OMDB_MAX_CONSECUTIVE_ERRORS) {
                console.warn(`[Sync ${runLabel}] ${OMDB_MAX_CONSECUTIVE_ERRORS} OMDb errors in a row; stopping the pass.`)
                break
              }
              continue
            }
            consecutiveErrors = 0
            const patch = omdbPatch(outcome.kind === 'scores' ? outcome.scores : null, new Date().toISOString())
            let saved = false
            for (const item of rows) {
              const { error } = await supabaseAdmin
                .from(item.category === 'Movies' ? 'movies' : 'tv_shows')
                .update(patch)
                .eq('id', parseInt(item.id))
                .eq('imdb_id', imdbId)
              if (error) console.warn(`[Sync ${runLabel}] OMDb score write failed for "${item.title}":`, error.message)
              else saved = true
            }
            if (!saved) continue
            if (outcome.kind === 'scores') omdbStats.updated++
            else omdbStats.notFound++
          }
        }),
      )
      console.log(
        `[Sync ${runLabel}] OMDb: asked ${omdbStats.asked}, updated ${omdbStats.updated}, not found ${omdbStats.notFound}, stopped by limit ${omdbStats.stoppedByLimit ? 'yes' : 'no'}.`,
      )

      const claims = new Map(shows.map(show => [show, episodeIdClaims(show.seasons ?? [])]))
      if (
        !omdbStats.stoppedByLimit &&
        consecutiveErrors < OMDB_MAX_CONSECUTIVE_ERRORS &&
        Date.now() - startTime < MAX_EXECUTION_TIME_MS
      ) {
        const nowMs = Date.now()
        const recentCutoffMs = nowMs - 90 * 24 * 60 * 60 * 1000
        const seasonQueue = shows
          .filter(
            (show) =>
              show.imdb_id &&
              !failedShowIds.has(show.id) &&
              isActiveInNightly(show) &&
              (!shard || Number(show.id) % shard.count === shard.index),
          )
          .flatMap((show) => {
            const seasons = show.seasons ?? []
            const maxSeasonNumber = Math.max(0, ...seasons.map((s) => s.season_number))
            const isShowAiring = show.series_status === 'Returning Series' || show.series_status === 'In Production'
            return seasons
              .filter((season) => season.season_number > 0 && season.episodes.length > 0)
              .filter((season) => {
                const isActiveOrRecent =
                  !season.release_date ||
                  Date.parse(season.release_date) >= recentCutoffMs ||
                  (isShowAiring && season.season_number >= maxSeasonNumber - 1)
                const threshold = isActiveOrRecent ? OMDB_STALE_AFTER_MS : OMDB_SETTLED_SEASON_STALE_AFTER_MS
                return Boolean(target) || !season.scores_checked_at || Date.parse(season.scores_checked_at) < nowMs - threshold
              })
              // A joined show's season is under that show's IMDb id, which only
              // a run that read the show has; without it OMDb would answer for
              // another season.
              .flatMap((season) => {
                const joined = !inPart(seriesParts(show.tmdb_id ?? 0, show.joined_shows ?? [])[0], season.season_number)
                const imdbId = joined ? season.joined?.imdbId : show.imdb_id!
                return imdbId ? [{ imdbId, title: show.title, season, claim: claims.get(show)!, omdbSeason: season.joined?.seasonNumber ?? season.season_number }] : []
              })
          })
          .sort((a, b) => {
            const aTime = a.season.scores_checked_at ? Date.parse(a.season.scores_checked_at) : -Infinity
            const bTime = b.season.scores_checked_at ? Date.parse(b.season.scores_checked_at) : -Infinity
            return aTime === bTime ? 0 : aTime < bTime ? -1 : 1
          })
          .slice(0, Math.max(0, omdbRunCap - omdbStats.asked))

        let seasonCursor = 0
        await Promise.all(
          Array.from({ length: Math.min(OMDB_SEASON_CONCURRENCY, seasonQueue.length) }, async () => {
            while (seasonCursor < seasonQueue.length) {
              if (
                omdbSeasonStats.stoppedByLimit ||
                consecutiveErrors >= OMDB_MAX_CONSECUTIVE_ERRORS ||
                Date.now() - startTime >= MAX_EXECUTION_TIME_MS
              ) {
                break
              }
              const entry = seasonQueue[seasonCursor++]
              if (omdbClosed || !await takeOmdbSlot(seasonQueue.length - seasonCursor + 1)) {
                omdbSeasonStats.stoppedByLimit = true
                break
              }
              if (omdbSeasonStats.stoppedByLimit || Date.now() - startTime >= MAX_EXECUTION_TIME_MS) break
              omdbSeasonStats.asked++
              let outcome: OmdbSeasonOutcome
              const omdbT0 = Date.now()
              try {
                const res = await fetch(
                  `https://www.omdbapi.com/?${new URLSearchParams({
                    i: entry.imdbId,
                    Season: String(entry.omdbSeason),
                    apikey: omdbKey,
                  })}`,
                  { signal: AbortSignal.timeout(15000) },
                )
                outcome = await omdbResponse(res, parseOmdbSeasonResponse, stopForDay)
                usage.record({
                  provider: 'omdb',
                  endpoint: 'season-by-imdb',
                  statusCode: res.status,
                  outcome: outcome.kind === 'limit' ? 'rate_limited' : outcome.kind === 'error' ? 'error' : 'ok',
                  durationMs: Date.now() - omdbT0,
                })
              } catch {
                usage.record({
                  provider: 'omdb',
                  endpoint: 'season-by-imdb',
                  statusCode: null,
                  outcome: 'error',
                  durationMs: Date.now() - omdbT0,
                })
                outcome = { kind: 'error', message: 'OMDb request failed' }
              }
              if (outcome.kind === 'limit') {
                omdbSeasonStats.stoppedByLimit = true
                break
              }
              if (outcome.kind === 'error') {
                console.warn(`[Sync ${runLabel}] OMDb season error for "${entry.title}" S${entry.season.season_number}: ${outcome.message}`)
                if (++consecutiveErrors >= OMDB_MAX_CONSECUTIVE_ERRORS) {
                  console.warn(`[Sync ${runLabel}] ${OMDB_MAX_CONSECUTIVE_ERRORS} OMDb errors in a row; stopping the season pass.`)
                  break
                }
                continue
              }
              consecutiveErrors = 0
              const checkedAt = new Date().toISOString()
              const epsToUpdate = outcome.kind === 'episodes'
                ? (() => {
                  const matched = matchOmdbSeasonEpisodes(entry.season.episodes, outcome.episodes, entry.claim)
                  return entry.season.episodes.flatMap((localEp) => {
                    const omdbEp = matched.get(localEp.episode_number)
                    if (!omdbEp) return []
                    const ratingChanged = omdbEp.imdb_rating !== null && omdbEp.imdb_rating !== (localEp.imdb_rating ?? null)
                    const idChanged = omdbEp.imdb_id !== null && omdbEp.imdb_id !== (localEp.imdb_id ?? null)
                    if (!ratingChanged && !idChanged) return []
                    const nextImdbId = omdbEp.imdb_id ?? localEp.imdb_id ?? null
                    const nextImdbRating = episodeRating(localEp, omdbEp)
                    if (idChanged) localEp.imdb_checked_at = null
                    localEp.imdb_id = nextImdbId
                    localEp.imdb_rating = nextImdbRating
                    return [{
                      episode_number: localEp.episode_number,
                      imdb_id: nextImdbId,
                      imdb_rating: nextImdbRating,
                    }]
                  })
                })()
                : []

              const rpcRes = await supabaseAdmin.rpc('set_season_omdb_scores', {
                p_season_id: entry.season.id,
                p_checked_at: checkedAt,
                p_episodes: epsToUpdate,
              })
              if (isMissingRpcError(rpcRes.error)) {
                let writeFailed = false
                if (epsToUpdate.length > 0) {
                  const updateResults = await Promise.all(
                    epsToUpdate.map((ep) =>
                      supabaseAdmin
                        .from('tv_show_episodes')
                        .update({ imdb_id: ep.imdb_id, imdb_rating: ep.imdb_rating })
                        .eq('season_id', entry.season.id)
                        .eq('episode_number', ep.episode_number),
                    ),
                  )
                  const failedUpdate = updateResults.find((r) => r.error)
                  if (failedUpdate?.error) {
                    console.warn(
                      `[Sync ${runLabel}] OMDb episode score write failed for "${entry.title}" S${entry.season.season_number}:`,
                      failedUpdate.error.message,
                    )
                    writeFailed = true
                  }
                }
                if (writeFailed) continue
                const { error: seasonStampError } = await supabaseAdmin
                  .from('tv_show_seasons')
                  .update({ scores_checked_at: checkedAt })
                  .eq('id', entry.season.id)
                if (seasonStampError) {
                  console.warn(
                    `[Sync ${runLabel}] OMDb season stamp failed for "${entry.title}" S${entry.season.season_number}:`,
                    seasonStampError.message,
                  )
                  continue
                }
              } else if (rpcRes.error) {
                console.warn(
                  `[Sync ${runLabel}] OMDb season score RPC failed for "${entry.title}" S${entry.season.season_number}:`,
                  rpcRes.error.message,
                )
                continue
              }

              if (outcome.kind === 'not-found') omdbSeasonStats.notFound++
              else omdbSeasonStats.updated++
            }
          }),
        )
      }
      console.log(
        `[Sync ${runLabel}] OMDb seasons: asked ${omdbSeasonStats.asked}, updated ${omdbSeasonStats.updated}, not found ${omdbSeasonStats.notFound}, stopped by limit ${omdbSeasonStats.stoppedByLimit ? 'yes' : 'no'}.`,
      )

      // Per-episode OMDb fallback: OMDb's ?Season=N list occasionally returns
      // "N/A" for individual aired episodes even when it provides their tt...
      // imdb_id and the direct ?i=tt... endpoint has the rating.
      const omdbEpBudget = Math.min(40, Math.max(0, omdbRunCap - omdbStats.asked - omdbSeasonStats.asked))
      if (
        !omdbStats.stoppedByLimit &&
        !omdbSeasonStats.stoppedByLimit &&
        omdbEpBudget > 0 &&
        consecutiveErrors < OMDB_MAX_CONSECUTIVE_ERRORS &&
        Date.now() - startTime < MAX_EXECUTION_TIME_MS
      ) {
        const todayIso = new Date().toISOString().slice(0, 10)
        const gaps = shows
          .filter((show) => show.imdb_id && isActiveInNightly(show) && !failedShowIds.has(show.id))
          .flatMap((show) => {
            const seasons = show.seasons ?? []
            const claim = claims.get(show)!
            return seasons
              .filter((season) => season.season_number > 0)
              .flatMap((season) =>
                season.episodes
                  .filter(
                    (ep) =>
                      isImdbId(ep.imdb_id) &&
                      ep.imdb_rating == null && claim(ep) &&
                      typeof ep.release_date === 'string' &&
                      ep.release_date <= todayIso,
                  )
                  .map((ep) => ({
                    title: show.title,
                    seasonId: season.id,
                    seasonNumber: season.season_number,
                    episodeNumber: ep.episode_number,
                    imdb_id: ep.imdb_id,
                    release_date: ep.release_date,
                    imdb_checked_at: ep.imdb_checked_at,
                  })),
              )
          })
        const gapEpisodes = omdbQueue(gaps, Date.now(), Boolean(target), omdbEpBudget)

        let epCursor = 0
        let epAsked = 0
        let epUpdated = 0
        await Promise.all(
          Array.from({ length: Math.min(OMDB_SEASON_CONCURRENCY, gapEpisodes.length) }, async () => {
            while (epCursor < gapEpisodes.length) {
              if (
                omdbSeasonStats.stoppedByLimit ||
                consecutiveErrors >= OMDB_MAX_CONSECUTIVE_ERRORS ||
                Date.now() - startTime >= MAX_EXECUTION_TIME_MS
              ) {
                break
              }
              const { imdbId, rows } = gapEpisodes[epCursor++]
              if (omdbClosed || !await takeOmdbSlot(gapEpisodes.length - epCursor + 1)) {
                omdbSeasonStats.stoppedByLimit = true
                break
              }
              if (omdbSeasonStats.stoppedByLimit || Date.now() - startTime >= MAX_EXECUTION_TIME_MS) break
              epAsked++
              const outcome = await fetchScore(imdbId, 'episode-by-imdb')
              if (outcome.kind === 'limit') {
                omdbSeasonStats.stoppedByLimit = true
                break
              }
              if (outcome.kind === 'error') {
                if (++consecutiveErrors >= OMDB_MAX_CONSECUTIVE_ERRORS) break
                continue
              }
              consecutiveErrors = 0
              const patch = omdbEpisodePatch(outcome, new Date().toISOString())
              if (!patch) continue
              for (const gap of rows) {
                const { error } = await supabaseAdmin
                  .from('tv_show_episodes')
                  .update(patch)
                  .eq('season_id', gap.seasonId)
                  .eq('episode_number', gap.episodeNumber)
                  .eq('imdb_id', imdbId)
                  .is('imdb_rating', null)
                if (error) {
                  console.warn(`[Sync ${runLabel}] OMDb episode fallback write failed for "${gap.title}" S${gap.seasonNumber}E${gap.episodeNumber}:`, error.message)
                } else if (patch.imdb_rating !== undefined) {
                  epUpdated++
                }
              }
            }
          }),
        )
        if (epAsked > 0) {
          console.log(`[Sync ${runLabel}] OMDb episode fallback: asked ${epAsked}, updated ${epUpdated}.`)
        }
      }
    }

    // Collection pass: check each active film collection once a night
    // (sharded by collection_id % shard.count) or on a single-movie resync,
    // caching every part in watchlist_collection_parts, which Discover's
    // collection walk and Coming soon read in place of one tmdb-proxy call per
    // collection. Best-effort only.
    if (shard || target) {
      const allActiveCollectionIds = new Set<number>()
      const collectionsToCheck = new Set<number>()
      for (const movie of movies) {
        // Never cache collections for hidden or stopped movies (even on a
        // single-movie resync), since watchlist_collection_parts is public-read.
        if (movie.library_state === 'hidden' || movie.library_state === 'stopped' || !movie.collection_id) continue
        allActiveCollectionIds.add(movie.collection_id)
        if (target && (target.category !== 'Movies' || Number(movie.id) !== target.id)) continue
        if (shard && movie.collection_id % shard.count !== shard.index) continue
        collectionsToCheck.add(movie.collection_id)
      }
      if (!target && shard?.index === 0) {
        // A collection whose last visible film was removed, hidden or stopped
        // leaves the public parts cache too. `movies` is the whole library on
        // a shard run, so every other collection is still active. Read in
        // pages (the table outgrows one response) and deleted by the orphans'
        // ids, which stay few, rather than by every active id.
        const cachedParts = await selectAllPages<{ collection_id: number; tmdb_id: number }>(
          (from, to) => supabaseAdmin
            .from('watchlist_collection_parts')
            .select('collection_id, tmdb_id', { count: 'exact' })
            .order('collection_id')
            .order('tmdb_id')
            .range(from, to),
          (row) => `${row.collection_id}:${row.tmdb_id}`,
        )
        if (cachedParts.error) {
          console.warn(`[Sync ${runLabel}] Collection parts pre-read failed:`, cachedParts.error.message)
        } else {
          const orphanedPartIds = [...new Set(cachedParts.data.map((row) => row.collection_id))]
            .filter((id) => !allActiveCollectionIds.has(id))
          for (let i = 0; i < orphanedPartIds.length; i += 100) {
            const { error: partsPruneError } = await supabaseAdmin
              .from('watchlist_collection_parts')
              .delete()
              .in('collection_id', orphanedPartIds.slice(i, i + 100))
            if (partsPruneError) {
              console.warn(`[Sync ${runLabel}] Collection parts orphan prune failed:`, partsPruneError.message)
            }
          }
        }
      }
      // Replaces one collection's cached parts. A collection with none to
      // keep (gone from TMDB, empty, or not storable exactly; see
      // collectionPartRows) has its rows removed, so the walk asks TMDB for
      // it. A failed upsert keeps the previous night's rows, which the walk
      // stops trusting after 48 hours.
      let partsCollectionsStored = 0
      const storeCollectionParts = async (collectionId: number, rows: CollectionPartRow[] | null) => {
        const clear = supabaseAdmin.from('watchlist_collection_parts').delete().eq('collection_id', collectionId)
        if (!rows || rows.length === 0) {
          const { error } = await clear
          if (error) console.warn(`[Sync ${runLabel}] Collection parts clear failed for ${collectionId}:`, error.message)
          return
        }
        const { error: upsertError } = await supabaseAdmin
          .from('watchlist_collection_parts')
          .upsert(rows, { onConflict: 'collection_id,tmdb_id' })
        if (upsertError) {
          console.warn(`[Sync ${runLabel}] Collection parts upsert failed for ${collectionId}:`, upsertError.message)
          return
        }
        partsCollectionsStored++
        // Parts TMDB dropped. Left behind they are still ignored: the walk
        // reads only a collection's newest rows.
        const { error: cleanError } = await clear.not('tmdb_id', 'in', `(${rows.map((row) => row.tmdb_id).join(',')})`)
        if (cleanError) console.warn(`[Sync ${runLabel}] Collection parts cleanup failed for ${collectionId}:`, cleanError.message)
      }
      const collectionQueue = [...collectionsToCheck]
      let collectionCursor = 0
      let collectionsChecked = 0
      const COLLECTION_CONCURRENCY = 6
      await Promise.all(
        Array.from({ length: Math.min(COLLECTION_CONCURRENCY, collectionQueue.length) }, async () => {
          while (collectionCursor < collectionQueue.length) {
            if (Date.now() - startTime >= MAX_EXECUTION_TIME_MS) break
            const collectionId = collectionQueue[collectionCursor++]
            try {
              const col = await fetchTMDB<{
                id?: number
                parts?: { id?: number; title?: string; release_date?: string | null; poster_path?: string | null }[]
              }>(`collection/${collectionId}`, usage)
              if (!col) {
                await storeCollectionParts(collectionId, null)
                continue
              }
              collectionsChecked++
              await storeCollectionParts(collectionId, collectionPartRows(collectionId, col.parts, new Date().toISOString()))
            } catch (e) {
              console.warn(`[Sync ${runLabel}] Collection parts check failed for ${collectionId}:`, e)
            }
          }
        }),
      )
      if (collectionQueue.length > 0) {
        console.log(
          `[Sync ${runLabel}] Collection parts: checked ${collectionsChecked}/${collectionQueue.length}, parts cached for ${partsCollectionsStored}.`,
        )
      }
    }

    await Promise.all(background)

    const durationMs = Date.now() - startTime
    const { error: logError } = await supabaseAdmin.from('sync_log').insert({
      sync_type: syncType,
      // Only a part sends these, so a whole-library row still writes against
      // a sync_log that predates the columns.
      ...(shard && { shard: shard.index, shard_count: shard.count }),
      status: failedTitles.length > 0 || hitCeiling ? 'error' : 'success',
      items_synced: itemsSynced,
      duration_ms: durationMs,
      error_message: hitCeiling
        ? `Reached ${MAX_EXECUTION_TIME_MS / 1000}s ceiling (${itemsSynced}/${itemsToSync.length} synced)${failedTitles.length > 0 ? `, ${failedTitles.length} failed: ${failedTitles.join(', ')}` : ''}`
        : failedTitles.length > 0
          ? `${failedTitles.length} item(s) failed: ${failedTitles.join(', ')}`
          : null,
    })
    // A run that cannot log looks, in the history panel, like one that never
    // ran; say why in the function log at least.
    if (logError) console.error(`[Sync ${runLabel}] sync_log insert failed:`, logError.message)
    // Keep the last 50 log rows
    const { data: oldLogs } = await supabaseAdmin.from('sync_log').select('id').order('synced_at', { ascending: false }).range(50, 1000)
    if (oldLogs && oldLogs.length > 0) {
      await supabaseAdmin.from('sync_log').delete().in('id', oldLogs.map((l: { id: number }) => l.id))
    }

    console.log(`[Sync ${runLabel}] Completed. ${itemsSynced}/${itemsToSync.length} synced in ${(durationMs / 1000).toFixed(1)}s. ${failedTitles.length} failed.`)

    incomplete = hitCeiling || failedTitles.length > 0
    return new Response(
      JSON.stringify({
        success: true,
        itemsSynced,
        itemsTotal: itemsToSync.length,
        shard: shard ?? undefined,
        failedTitles,
        changes,
        omdb: omdbKey && runOmdb ? omdbStats : undefined,
        omdbSeasons: omdbKey && runOmdb ? omdbSeasonStats : undefined,
        durationMs,
        // Stopped at the time ceiling: titles past the stopping point were
        // not reached, and are in neither count.
        truncated: hitCeiling,
        // Only a manual full sync holds the cooldown, so only it reports one.
        // The claim was made just before the run started.
        retry_after: holdsCooldown
          ? Math.max(0, FULL_SYNC_COOLDOWN_SECONDS - Math.floor(durationMs / 1000))
          : undefined,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    )
  } catch (error) {
    // Failed before any TMDB call could go out -- the initial read, say. The
    // cooldown protects TMDB, and nothing was spent, so give it back.
    if (holdsCooldown && !loopStarted) await releaseCooldown(supabaseAdmin, FULL_SYNC_COOLDOWN_KEY)
    const durationMs = Date.now() - startTime
    const errorMsg = error instanceof Error ? error.message : 'Unknown error'
    const { error: logError } = await supabaseAdmin.from('sync_log').insert({
      sync_type: syncType,
      ...(shard && { shard: shard.index, shard_count: shard.count }),
      status: 'error',
      items_synced: itemsSynced,
      duration_ms: durationMs,
      error_message: errorMsg,
    })
    if (logError) console.error(`[Sync ${runLabel}] sync_log insert failed:`, logError.message)
    console.error(`[Sync ${runLabel}] Failed:`, error)
    // The detail is in sync_log and the function log; the caller gets the
    // generic message, since it can carry a query or an upstream URL.
    return new Response(JSON.stringify({ error: 'Sync failed' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } finally {
    // Even if another pass threw, hold the claim until its siblings have stopped.
    if (incomplete) await Promise.allSettled(background)
    await run?.finish(incomplete)
    await usage.flush()
  }
})
