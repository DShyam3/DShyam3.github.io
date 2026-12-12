/**
 * Pure helper functions for `watchlist-cron-sync`.
 *
 * Extracted from `index.ts` so they can be unit-tested directly under Deno
 * without booting the HTTP server or touching Supabase/TMDB/OMDb.
 */

// Mirror of src/features/watchlist/tmdb-types.ts. Deno cannot import from
// src/, so these are hand-maintained copies -- change both together.
export interface TMDBProvider {
  provider_name?: string
}
export interface TMDBRegionProviders {
  flatrate?: TMDBProvider[]
  free?: TMDBProvider[]
  ads?: TMDBProvider[]
}
export interface TMDBEpisode {
  episode_number: number
  name?: string
  air_date?: string | null
  runtime?: number | null
  vote_average?: number
  vote_count?: number
}
export interface TMDBVideo {
  key?: string
  name?: string
  site?: string
  type?: string
  official?: boolean
  iso_639_1?: string | null
  published_at?: string
}
export interface TMDBCastMember {
  name?: string
  order?: number
  total_episode_count?: number
}
export interface TMDBCrewMember {
  name?: string
  job?: string
}

/** A TMDB episode that survived the "has an air date" filter. */
export type AiredEpisode = TMDBEpisode & { air_date: string }
export const hasAirDate = (v: TMDBEpisode): v is AiredEpisode => Boolean(v.air_date)

/**
 * Which one title to resync, null for the whole library, or 'invalid' for a
 * body that names a title badly. Only a body naming nothing is a full sync:
 * a typo must not quietly become the most expensive request there is.
 */
export function parseItemTarget(body: unknown): { category: 'Movies' | 'TV Shows'; id: number } | null | 'invalid' {
  if (!body || typeof body !== 'object') return null
  const { category, id } = body as { category?: unknown; id?: unknown }
  if (category === undefined && id === undefined) return null
  const numericId = typeof id === 'string' ? Number(id) : id
  if ((category !== 'Movies' && category !== 'TV Shows') || !Number.isSafeInteger(numericId)) return 'invalid'
  return { category, id: numericId as number }
}

/**
 * Which part of the library a scheduled run covers, null for all of it, or
 * 'invalid'. pg_cron splits the nightly run into parts a few minutes apart:
 * the whole library in one request used up to the platform's 2s CPU budget,
 * and a request killed for CPU dies without writing its sync_log row. A part
 * takes every title whose id is congruent to `shard` modulo `shards`.
 */
export function parseShard(body: unknown): { index: number; count: number } | null | 'invalid' {
  if (!body || typeof body !== 'object') return null
  const { shard, shards } = body as { shard?: unknown; shards?: unknown }
  if (shard === undefined && shards === undefined) return null
  if (
    !Number.isSafeInteger(shard) || !Number.isSafeInteger(shards) ||
    (shards as number) < 1 || (shards as number) > 10 ||
    (shard as number) < 0 || (shard as number) >= (shards as number)
  ) return 'invalid'
  return { index: shard as number, count: shards as number }
}

export interface PlatformHomeHints {
  homepagePlatform?: string | null
  networks?: { name?: string | null }[] | null
}

// Mirror of src/features/watchlist/sync-logic.ts. Deno cannot import from
// src/, so this is a hand-maintained copy -- change both together.
const PLATFORM_ALLOWLIST: {
  tmdbNames: string[]
  networkNames?: string[]
  displayName: string
}[] = [
  { tmdbNames: ['Netflix'], displayName: 'Netflix' },
  { tmdbNames: ['Disney Plus', 'Disney+'], displayName: 'Disney+' },
  {
    tmdbNames: ['Amazon Prime Video'],
    networkNames: ['Prime Video', 'Amazon'],
    displayName: 'Prime Video',
  },
  { tmdbNames: ['Apple TV Plus', 'Apple TV+', 'Apple TV'], displayName: 'Apple TV+' },
  {
    tmdbNames: ['BBC iPlayer'],
    networkNames: ['BBC One', 'BBC Two', 'BBC Three', 'BBC Four'],
    displayName: 'BBC iPlayer',
  },
  { tmdbNames: ['ITVX'], networkNames: ['ITV1', 'ITV'], displayName: 'ITVX' },
  {
    tmdbNames: ['NOW', 'Now TV', 'Sky Go'],
    networkNames: ['Sky Atlantic', 'Sky One', 'Sky Max', 'Sky Showcase'],
    displayName: 'NOW',
  },
  { tmdbNames: ['Paramount Plus', 'Paramount+', 'Paramount Plus Apple TV Channel', 'Paramount+ Amazon Channel'], displayName: 'Paramount+' },
  { tmdbNames: ['Channel 4', 'All 4'], networkNames: ['E4'], displayName: 'Channel 4' },
  { tmdbNames: ['Crunchyroll', 'Crunchyroll Amazon Channel'], displayName: 'Crunchyroll' },
]

function resolveHomePlatform(
  homeHints: PlatformHomeHints,
  matched: string[],
): string | null {
  if (homeHints.homepagePlatform && matched.includes(homeHints.homepagePlatform)) {
    return homeHints.homepagePlatform
  }
  for (const network of homeHints.networks ?? []) {
    const lower = network.name?.trim().toLowerCase()
    if (!lower) continue
    const entry = PLATFORM_ALLOWLIST.find(
      (a) =>
        a.tmdbNames.some((n) => n.toLowerCase() === lower) ||
        a.networkNames?.some((n) => n.toLowerCase() === lower),
    )
    if (entry && matched.includes(entry.displayName)) {
      return entry.displayName
    }
  }
  return null
}

export function getPlatforms(
  providers: TMDBRegionProviders | undefined,
  homeHints?: PlatformHomeHints,
): string[] {
  if (!providers) return []
  const available = [
    ...(providers.flatrate || []),
    ...(providers.free || []),
    ...(providers.ads || []),
  ]
  const matched: string[] = []
  for (const a of PLATFORM_ALLOWLIST) {
    if (available.some((p) => a.tmdbNames.some((name) => p.provider_name?.toLowerCase() === name.toLowerCase()))) {
      matched.push(a.displayName)
    }
  }
  if (matched.length > 1 && homeHints) {
    const preferred = resolveHomePlatform(homeHints, matched)
    if (preferred) {
      return [preferred, ...matched.filter((p) => p !== preferred)]
    }
  }
  return matched
}

export function getPlatform(
  providers: TMDBRegionProviders | undefined,
  homeHints?: PlatformHomeHints,
): string {
  return getPlatforms(providers, homeHints)[0] ?? 'Online'
}

const STREAMING_AVAILABILITY_SERVICE_MAP: Record<string, string> = {
  netflix: 'Netflix',
  prime: 'Prime Video',
  disney: 'Disney+',
  apple: 'Apple TV+',
  iplayer: 'BBC iPlayer',
  bbc: 'BBC iPlayer',
  itvx: 'ITVX',
  itv: 'ITVX',
  now: 'NOW',
  paramount: 'Paramount+',
  all4: 'Channel 4',
  channel4: 'Channel 4',
  crunchyroll: 'Crunchyroll',
}

/**
 * Parse UK (`gb`) direct deep links from Movie of the Night's Streaming
 * Availability API (`GET /shows/{imdb_id}?country=gb`). Accepts subscription,
 * free, and addon options only (ignoring rent/buy), and validates https URLs.
 */
export function parseStreamingAvailabilityLinks(payload: unknown): Record<string, string> {
  if (!payload || typeof payload !== 'object') return {}
  const root = payload as {
    streamingOptions?: { gb?: unknown }
    result?: { streamingOptions?: { gb?: unknown } }
  }
  const options = root.streamingOptions?.gb ?? root.result?.streamingOptions?.gb
  if (!Array.isArray(options)) return {}

  const links: Record<string, string> = {}
  for (const raw of options) {
    if (!raw || typeof raw !== 'object') continue
    const opt = raw as {
      service?: { id?: unknown; name?: unknown }
      type?: unknown
      link?: unknown
    }
    const type = typeof opt.type === 'string' ? opt.type.toLowerCase() : ''
    if (type !== 'subscription' && type !== 'free' && type !== 'addon') continue

    const serviceId = typeof opt.service?.id === 'string' ? opt.service.id.toLowerCase() : ''
    const platform = STREAMING_AVAILABILITY_SERVICE_MAP[serviceId]
    if (!platform || links[platform]) continue

    const link = typeof opt.link === 'string' ? opt.link.trim() : ''
    if (!/^https:\/\//i.test(link)) continue

    // Normalise Amazon shopping/video URLs to primevideo.com/detail/<id> for mobile app handoff.
    if (platform === 'Prime Video') {
      const m = /^https:\/\/(?:www\.)?amazon\.(?:co\.uk|com)\/(?:gp\/video\/detail|dp)\/([A-Za-z0-9]{6,40})/i.exec(link)
      if (m) {
        links[platform] = `https://www.primevideo.com/detail/${m[1]}`
        continue
      }
    }
    links[platform] = link
  }
  return links
}

// Mirror of src/features/watchlist/trailer.ts. Deno cannot import from src/,
// so this is a hand-maintained copy -- change both together.
const YOUTUBE_KEY = /^[A-Za-z0-9_-]{6,20}$/
const TRAILER_TYPE_RANK: Record<string, number> = { Trailer: 2, Teaser: 1 }
const SEASON_MENTION = /\b(?:season|series)\s+(\d{1,2})\b|\bS(\d{1,2})\b/gi
function seasonMentionRank(name: string | undefined, targetSeason?: number): number {
  if (!name) return 1
  const mentioned = new Set<number>()
  for (const m of name.matchAll(SEASON_MENTION)) {
    const n = Number(m[1] || m[2])
    if (Number.isInteger(n) && n >= 1 && n <= 40) mentioned.add(n)
  }
  if (mentioned.size === 0) return 1
  if (targetSeason != null && targetSeason >= 1) {
    return mentioned.has(targetSeason) ? 2 : 0
  }
  return mentioned.has(1) ? 1 : 0
}
export function pickTrailerKey(videos: TMDBVideo[] | undefined | null, targetSeason?: number): string | null {
  let best: TMDBVideo | null = null
  let bestScore: number[] = []
  for (const video of videos ?? []) {
    if (video.site !== 'YouTube' || typeof video.key !== 'string' || !YOUTUBE_KEY.test(video.key)) continue
    const typeRank = TRAILER_TYPE_RANK[video.type ?? '']
    if (!typeRank) continue
    const published = Date.parse(video.published_at ?? '')
    const score = [
      seasonMentionRank(video.name, targetSeason),
      typeRank,
      video.official ? 1 : 0,
      video.iso_639_1 === 'en' ? 1 : 0,
      Number.isNaN(published) ? 0 : published,
    ]
    const better = !best || (() => {
      for (let i = 0; i < score.length; i++) {
        if (score[i] !== bestScore[i]) return score[i] > bestScore[i]
      }
      return false
    })()
    if (better) {
      best = video
      bestScore = score
    }
  }
  return best?.key ?? null
}

// Mirror of src/features/watchlist/tmdb-score.ts. Deno cannot import from
// src/, so this is a hand-maintained copy -- change both together.
export function pickCollection(
  data: { belongs_to_collection?: { id?: number; name?: string } | null },
): { collection_id: number | null; collection_name: string | null } | undefined {
  if (!('belongs_to_collection' in data)) return undefined
  const c = data.belongs_to_collection
  if (!c || typeof c.id !== 'number' || c.id <= 0) return { collection_id: null, collection_name: null }
  return { collection_id: c.id, collection_name: c.name?.trim() || null }
}

export function pickTmdbEpisodeScores(
  episode: { vote_average?: number; vote_count?: number },
): { tmdb_rating: number | null; tmdb_votes: number } {
  const avg = episode.vote_average
  const count = episode.vote_count
  const tmdb_rating = typeof avg === 'number' && Number.isFinite(avg) && avg > 0
    ? Math.round(Math.min(10, avg) * 10) / 10
    : null
  const tmdb_votes = typeof count === 'number' && Number.isFinite(count) && count >= 0
    ? Math.round(count)
    : 0
  return { tmdb_rating, tmdb_votes }
}

// Mirror of src/features/watchlist/omdb-scores.ts -- change both together.
// Deno cannot import from src/, so this is a hand-maintained copy.
export interface OmdbScores {
  imdb_rating: number | null
  imdb_votes: number | null
  rt_score: number | null
  metascore: number | null
}
export type OmdbOutcome =
  | { kind: 'scores'; scores: OmdbScores }
  | { kind: 'not-found' }
  | { kind: 'limit' }
  | { kind: 'error'; message: string }
export interface OmdbSeasonEpisodeScore {
  episode_number: number
  imdb_id: string | null
  imdb_rating: number | null
  title?: string
  released?: string
}
export type OmdbSeasonOutcome =
  | { kind: 'episodes'; episodes: OmdbSeasonEpisodeScore[] }
  | { kind: 'not-found' }
  | { kind: 'limit' }
  | { kind: 'error'; message: string }

const IMDB_ID = /^tt\d{7,10}$/
const OMDB_DECIMAL = /^\d+(\.\d+)?$/
const OMDB_INTEGER = /^\d+$/

export function isImdbId(value: unknown): value is string {
  return typeof value === 'string' && IMDB_ID.test(value)
}
export function omdbText(value: unknown): string | null {
  return typeof value === 'string' ? value.trim() : null
}
export function omdbDecimal(text: string | null): number | null {
  if (text === null || !OMDB_DECIMAL.test(text)) return null
  const n = Number(text)
  return Number.isFinite(n) ? n : null
}
export function omdbPercent(text: string | null): number | null {
  const n = omdbDecimal(text)
  if (n === null || n > 100) return null
  return Math.round(n)
}
export function omdbRatingValue(ratings: unknown, source: string): string | null {
  if (!Array.isArray(ratings)) return null
  for (const entry of ratings) {
    if (entry && typeof entry === 'object' && (entry as { Source?: unknown }).Source === source) {
      return omdbText((entry as { Value?: unknown }).Value)
    }
  }
  return null
}
export function omdbImdbRating(text: string | null): number | null {
  const n = omdbDecimal(text)
  if (n === null) return null
  return Math.round(Math.min(10, Math.max(0, n)) * 10) / 10
}
export function omdbVotes(text: string | null): number | null {
  if (text === null) return null
  const digits = text.replace(/,/g, '')
  if (!OMDB_INTEGER.test(digits)) return null
  const n = Number(digits)
  return Number.isSafeInteger(n) ? n : null
}
export function parseOmdbResponse(json: unknown): OmdbOutcome {
  if (!json || typeof json !== 'object') return { kind: 'error', message: 'OMDb returned no JSON object' }
  const data = json as Record<string, unknown>
  if (data.Response === 'False') {
    const message = omdbText(data.Error) || 'OMDb returned an error'
    const lower = message.toLowerCase()
    if (lower.includes('limit')) return { kind: 'limit' }
    if (lower.includes('not found') || lower.includes('incorrect imdb id') || lower.includes('error getting data')) {
      return { kind: 'not-found' }
    }
    return { kind: 'error', message }
  }
  if (data.Response !== 'True') return { kind: 'error', message: 'OMDb response had no Response flag' }
  const imdbText = omdbText(data.imdbRating)
  const imdbFromRatings = omdbRatingValue(data.Ratings, 'Internet Movie Database')?.split('/')[0] ?? null
  const metacriticFromRatings = omdbRatingValue(data.Ratings, 'Metacritic')?.split('/')[0] ?? null
  const rtText = omdbRatingValue(data.Ratings, 'Rotten Tomatoes')
  return {
    kind: 'scores',
    scores: {
      imdb_rating: omdbImdbRating(imdbText) ?? omdbImdbRating(imdbFromRatings),
      imdb_votes: omdbVotes(omdbText(data.imdbVotes)),
      rt_score: rtText?.endsWith('%') ? omdbPercent(rtText.slice(0, -1)) : null,
      metascore: omdbPercent(omdbText(data.Metascore)) ?? omdbPercent(metacriticFromRatings),
    },
  }
}
export function parseOmdbSeasonResponse(json: unknown): OmdbSeasonOutcome {
  if (!json || typeof json !== 'object') return { kind: 'error', message: 'OMDb returned no JSON object' }
  const data = json as Record<string, unknown>
  if (data.Response === 'False') {
    const message = omdbText(data.Error) || 'OMDb returned an error'
    const lower = message.toLowerCase()
    if (lower.includes('limit')) return { kind: 'limit' }
    if (lower.includes('not found') || lower.includes('incorrect imdb id') || lower.includes('error getting data')) {
      return { kind: 'not-found' }
    }
    return { kind: 'error', message }
  }
  if (data.Response !== 'True') return { kind: 'error', message: 'OMDb response had no Response flag' }
  if (!Array.isArray(data.Episodes)) return { kind: 'episodes', episodes: [] }

  const episodes: OmdbSeasonEpisodeScore[] = []
  const seen = new Set<number>()
  for (const raw of data.Episodes) {
    if (!raw || typeof raw !== 'object') continue
    const entry = raw as Record<string, unknown>
    const epText = omdbText(entry.Episode)
    if (epText === null || !OMDB_INTEGER.test(epText)) continue
    const episode_number = Number(epText)
    if (!Number.isSafeInteger(episode_number) || episode_number < 1 || seen.has(episode_number)) continue
    seen.add(episode_number)

    const imdb_id = isImdbId(entry.imdbID) ? entry.imdbID : null
    const parsedRating = omdbImdbRating(omdbText(entry.imdbRating))
    const imdb_rating = parsedRating !== null && parsedRating > 0 ? parsedRating : null
    const rawTitle = omdbText(entry.Title)
    const title = rawTitle && rawTitle !== 'N/A' ? rawTitle : undefined
    const rawReleased = omdbText(entry.Released)
    const released = rawReleased && /^\d{4}-\d{2}-\d{2}$/.test(rawReleased) ? rawReleased : undefined
    episodes.push({
      episode_number,
      imdb_id,
      imdb_rating,
      ...(title ? { title } : {}),
      ...(released ? { released } : {}),
    })
  }

  return { kind: 'episodes', episodes }
}

const PART_SUFFIX = /\s*(?:[:\-(]\s*)?(?:part|pt\.?)\s*(?:\d+|i{1,3}|iv)\)?$|\s*\(\d+\)$/i

export function normalizeEpisodeTitle(title: string): string {
  return title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function stripEpisodePartSuffix(title: string): string {
  return normalizeEpisodeTitle(title.replace(PART_SUFFIX, ''))
}

function combineOmdbMatches(matches: OmdbSeasonEpisodeScore[]): { imdb_id: string | null; imdb_rating: number | null } {
  const ratings = matches.map((m) => m.imdb_rating).filter((r): r is number => r !== null)
  const imdb_rating = ratings.length > 0
    ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10
    : null
  const imdb_id = matches.find((m) => m.imdb_id !== null)?.imdb_id ?? null
  return { imdb_id, imdb_rating }
}

/**
 * Matches OMDb season episodes onto TMDB local episodes without shifting
 * ratings when TMDB bundles a two-parter or groups cours differently from IMDb.
 * Priority: exact normalized title -> bundled Part 1/2 title -> exact air date
 * -> episode_number (only when TMDB and OMDb season counts match).
 */
export function matchOmdbSeasonEpisodes(
  localEpisodes: ReadonlyArray<{ episode_number: number; title?: string | null; release_date?: string | null }>,
  omdbEpisodes: readonly OmdbSeasonEpisodeScore[],
): Map<number, { imdb_id: string | null; imdb_rating: number | null }> {
  const matched = new Map<number, { imdb_id: string | null; imdb_rating: number | null }>()
  if (localEpisodes.length === 0 || omdbEpisodes.length === 0) return matched

  const byExactTitle = new Map<string, OmdbSeasonEpisodeScore[]>()
  const byBaseTitle = new Map<string, OmdbSeasonEpisodeScore[]>()
  const byReleased = new Map<string, OmdbSeasonEpisodeScore[]>()
  const byNumber = new Map<number, OmdbSeasonEpisodeScore>()

  for (const ep of omdbEpisodes) {
    byNumber.set(ep.episode_number, ep)
    if (ep.title) {
      const exact = normalizeEpisodeTitle(ep.title)
      if (exact) {
        const list = byExactTitle.get(exact) ?? []
        list.push(ep)
        byExactTitle.set(exact, list)
      }
      const base = stripEpisodePartSuffix(ep.title)
      if (base) {
        const list = byBaseTitle.get(base) ?? []
        list.push(ep)
        byBaseTitle.set(base, list)
      }
    }
    if (ep.released) {
      const list = byReleased.get(ep.released) ?? []
      list.push(ep)
      byReleased.set(ep.released, list)
    }
  }

  const sameCount = localEpisodes.length === omdbEpisodes.length
  for (const local of localEpisodes) {
    if (local.title) {
      const exact = normalizeEpisodeTitle(local.title)
      const exactHits = exact ? byExactTitle.get(exact) : undefined
      if (exactHits && exactHits.length > 0) {
        matched.set(local.episode_number, combineOmdbMatches(exactHits))
        continue
      }
      const base = stripEpisodePartSuffix(local.title)
      const baseHits = base ? byBaseTitle.get(base) : undefined
      if (baseHits && baseHits.length > 0) {
        matched.set(local.episode_number, combineOmdbMatches(baseHits))
        continue
      }
    }

    const airDate = local.release_date?.slice(0, 10)
    if (airDate) {
      const dateHits = byReleased.get(airDate)
      if (dateHits && dateHits.length > 0) {
        matched.set(local.episode_number, combineOmdbMatches(dateHits))
        continue
      }
    }

    if (sameCount) {
      const numHit = byNumber.get(local.episode_number)
      if (numHit) {
        matched.set(local.episode_number, { imdb_id: numHit.imdb_id, imdb_rating: numHit.imdb_rating })
      }
    }
  }

  return matched
}

// Mirror of src/features/watchlist/credits.ts. Deno cannot import from src/,
// so this is a hand-maintained copy -- change both together.
const TOP_CAST_SIZE = 3
export function uniqueNames(names: Array<string | undefined>): string[] {
  const seen = new Set<string>()
  for (const raw of names) {
    const name = raw?.trim()
    if (name) seen.add(name)
  }
  return [...seen]
}
export function pickDirectors(crew: TMDBCrewMember[] | undefined | null): string[] {
  return uniqueNames((crew ?? []).filter((c) => c.job === 'Director').map((c) => c.name))
}
export function pickCreators(createdBy: { name?: string }[] | undefined | null): string[] {
  return uniqueNames((createdBy ?? []).map((c) => c.name))
}
export function pickTopCast(cast: TMDBCastMember[] | undefined | null): string[] {
  const ranked = (cast ?? [])
    .map((member, index) => ({ member, index }))
    .filter(({ member }) => member.name?.trim())
    .sort((a, b) => {
      const episodes = (b.member.total_episode_count ?? 0) - (a.member.total_episode_count ?? 0)
      if (episodes) return episodes
      const order = (a.member.order ?? Infinity) - (b.member.order ?? Infinity)
      return order || a.index - b.index
    })
  return uniqueNames(ranked.map(({ member }) => member.name)).slice(0, TOP_CAST_SIZE)
}

/**
 * True when PostgREST (PGRST202) or Postgres (42883) reports that an RPC
 * function does not exist yet — used to fall back cleanly if the Edge Function
 * is deployed ahead of its migration.
 */
export function isMissingRpcError(error: { code?: string | null } | null | undefined): boolean {
  return error?.code === '42883' || error?.code === 'PGRST202'
}
