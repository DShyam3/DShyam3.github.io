import { keepPreviousData, queryOptions, useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { FOLLOWED_STATES, isFollowedState } from './library-state';
import { PAGE_ROWS, selectAllPages } from '@/integrations/supabase/select-all-pages';
import type { Json } from '@/integrations/supabase/types';
import {
  computeFirstSeenAt,
  type AnnouncementCandidate,
  type SeasonEpisodeCandidate,
} from './watchlist-utils';

// Every hook here reports `failed` alongside its rows. A failed query and an
// empty week are different answers, and the page renders them differently --
// turning the first into the second is how an outage used to read as
// "Nothing this week".

/** `YYYY-MM-DD` in the viewer's own time zone. `release_date` is a calendar
 *  date, so "today" has to be the local one: `toISOString()` gives the UTC
 *  date, which is still yesterday between 00:00 and 01:00 in BST. */
const toDateStr = (date: Date) => {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
};

// PostgREST returns a `!inner` embed on a to-one foreign key as a single
// object; this also accepts the array form so a mapper never has to care.
function unwrapEmbed(value) {
  return Array.isArray(value) ? value[0] : value;
}

/** Stopped watching and Hidden shows leave every News section (Paused ones
 *  stay). Applied to the rows each query returns, so it does not wait on the
 *  library held in the watchlist context. */
const isDroppedShow = (show: { library_state?: string | null } | undefined) =>
  !!show && !isFollowedState(show.library_state);

export type WatchlistNewsMediaType = 'tv' | 'movie';

export interface PinnedTitle {
  id: number;
  title: string;
  poster: string | null;
  backdrop: string | null;
  /**
   * The date the Countdown card counts down to. For a movie this is its own
   * `release_date`. For a TV show it is the next upcoming episode's
   * `release_date` when one is scheduled, otherwise the show's own
   * `release_date` -- so a pinned show with a dated next episode counts down
   * to that episode, not to when it first aired.
   */
  release_date: string | null;
  media_type: WatchlistNewsMediaType;
}

/**
 * The pinned title for the countdown widget (REHAUL_PLAN.md 8.C). Nothing in
 * the app sets `pinned` yet and nothing enforces a single one, so this takes
 * one row from each table and prefers the show.
 */
export const pinnedTitleQuery = queryOptions({
  queryKey: ['watchlist', 'news', 'pinned-title'],
  queryFn: async (): Promise<PinnedTitle | null> => {
    try {
      const [showResult, movieResult] = await Promise.all([
        supabase
          .from('tv_shows')
          .select('id, title, poster, backdrop, release_date')
          .eq('pinned', true)
          .in('library_state', [...FOLLOWED_STATES])
          .limit(1)
          .maybeSingle(),
        supabase
          .from('movies')
          .select('id, title, poster, backdrop, release_date')
          .eq('pinned', true)
          .eq('library_state', 'active')
          .eq('watched', false)
          .limit(1)
          .maybeSingle(),
      ]);

      if (showResult.error) throw showResult.error;
      if (movieResult.error) throw movieResult.error;

      const row = showResult.data || movieResult.data;
      if (!row) return null;

      const mediaType: WatchlistNewsMediaType = showResult.data ? 'tv' : 'movie';
      let releaseDate: string | null = row.release_date;

      if (mediaType === 'tv') {
        const { data: nextEpisode, error: nextEpisodeError } = await supabase
          .from('tv_show_episodes')
          .select('release_date, tv_show_seasons!inner(tv_show_id)')
          .eq('tv_show_seasons.tv_show_id', row.id)
          .gt('release_date', toDateStr(new Date()))
          .order('release_date', { ascending: true })
          .limit(1)
          .maybeSingle();

        if (nextEpisodeError) throw nextEpisodeError;
        if (nextEpisode?.release_date) releaseDate = nextEpisode.release_date;
      }

      return {
        id: row.id,
        title: row.title,
        poster: row.poster,
        backdrop: row.backdrop,
        release_date: releaseDate,
        media_type: mediaType,
      };
    } catch (error) {
      console.error('Error fetching pinned title:', error);
      throw error;
    }
  },
  retry: false,
});

export function usePinnedTitle() {
  const { data, isPending, isError } = useQuery(pinnedTitleQuery);
  return { pinned: data ?? null, loading: isPending, failed: isError };
}

export interface WatchlistNewsEpisode {
  tv_show_id: number;
  title: string;
  poster: string | null;
  platform: string;
  season_number: number;
  episode_number: number;
  episode_title: string | null;
  release_date: string;
  watched: boolean;
}

/** Flattens the `tv_show_episodes -> tv_show_seasons -> tv_shows` embed,
 *  skipping episodes of a dropped show. */
function mapEpisodeRows(rows): WatchlistNewsEpisode[] {
  return rows.flatMap((row): WatchlistNewsEpisode[] => {
    const season = unwrapEmbed(row.tv_show_seasons) || {};
    const show = unwrapEmbed(season.tv_shows) || {};
    if (isDroppedShow(show)) return [];
    return [{
    tv_show_id: season.tv_show_id,
    title: show.title ?? '',
    poster: show.poster ?? null,
    platform: show.platform ?? '',
    season_number: season.season_number,
    episode_number: row.episode_number,
    episode_title: row.title,
    release_date: row.release_date,
    watched: !!row.watched,
    }];
  });
}

// A read whose rows grow with the library rather than with a date window
// goes through selectAllPages: the Data API stops at 1,000 rows without
// saying so, and a truncated list reads exactly like a complete one. Each
// paged read orders by `id` last, which is also what `id` is selected for.
const EPISODE_EMBED =
  'id, episode_number, title, release_date, watched, tv_show_seasons!inner(season_number, tv_show_id, tv_shows!inner(title, poster, platform, library_state))';

const NO_EPISODES: WatchlistNewsEpisode[] = [];

export const recentEpisodesQuery = (windowDays = 30) =>
  queryOptions({
    queryKey: ['watchlist', 'news', 'recent-episodes', windowDays],
    queryFn: async (): Promise<WatchlistNewsEpisode[]> => {
      try {
        const today = new Date();
        const cutoff = new Date(today);
        cutoff.setDate(cutoff.getDate() - windowDays);

        const { data, error } = await supabase
          .from('tv_show_episodes')
          .select(EPISODE_EMBED)
          .gte('release_date', toDateStr(cutoff))
          .lte('release_date', toDateStr(today))
          .order('release_date', { ascending: false });

        if (error) throw error;
        return mapEpisodeRows(data || []);
      } catch (error) {
        console.error('Error fetching recently released episodes:', error);
        throw error;
      }
    },
    retry: false,
  });

/** Episodes aired in the last 30 days, newest first, watched or not. */
export function useRecentEpisodes(windowDays = 30) {
  const { data, isPending, isError } = useQuery(recentEpisodesQuery(windowDays));
  return { episodes: data ?? NO_EPISODES, loading: isPending, failed: isError };
}

export const upcomingEpisodesQuery = queryOptions({
  queryKey: ['watchlist', 'news', 'upcoming-episodes'],
  queryFn: async (): Promise<WatchlistNewsEpisode[]> => {
    try {
      const today = new Date();

      const { data, error } = await selectAllPages((from, to) => supabase
        .from('tv_show_episodes')
        .select(EPISODE_EMBED, { count: 'exact' })
        .gt('release_date', toDateStr(today))
        .order('release_date', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to), (row) => String(row.id));

      if (error) throw error;
      return mapEpisodeRows(data || []);
    } catch (error) {
      console.error('Error fetching upcoming episodes:', error);
      throw error;
    }
  },
  retry: false,
});

/** Episodes with a future air date, nearest first. */
export function useUpcomingEpisodes() {
  const { data, isPending, isError } = useQuery(upcomingEpisodesQuery);
  return { episodes: data ?? NO_EPISODES, loading: isPending, failed: isError };
}

export interface WatchlistNewsMovie {
  id: number;
  title: string;
  poster: string | null;
  platform: string;
  release_date: string;
}

function mapMovieRow(row): WatchlistNewsMovie {
  return {
    id: row.id,
    title: row.title,
    poster: row.poster ?? null,
    platform: row.platform ?? '',
    release_date: row.release_date,
  };
}

const MOVIE_SELECT = 'id, title, poster, platform, release_date, watched';

const NO_MOVIES: WatchlistNewsMovie[] = [];

export const recentMoviesQuery = (windowDays = 30) =>
  queryOptions({
    queryKey: ['watchlist', 'news', 'recent-movies', windowDays],
    queryFn: async (): Promise<WatchlistNewsMovie[]> => {
      try {
        const today = new Date();
        const cutoff = new Date(today);
        cutoff.setDate(cutoff.getDate() - windowDays);

        const { data, error } = await supabase
          .from('movies')
          .select(MOVIE_SELECT)
          .gte('release_date', toDateStr(cutoff))
          .lte('release_date', toDateStr(today))
          .order('release_date', { ascending: false });

        if (error) throw error;
        // Out Now: a film already watched is not news.
        return (data || []).filter((row) => !row.watched).map(mapMovieRow);
      } catch (error) {
        console.error('Error fetching recently released movies:', error);
        throw error;
      }
    },
    retry: false,
  });

/** Movies released within the last `windowDays` days, newest first. */
export function useRecentMovies(windowDays = 30) {
  const { data, isPending, isError } = useQuery(recentMoviesQuery(windowDays));
  return { movies: data ?? NO_MOVIES, loading: isPending, failed: isError };
}

export const upcomingMoviesQuery = queryOptions({
  queryKey: ['watchlist', 'news', 'upcoming-movies'],
  queryFn: async (): Promise<WatchlistNewsMovie[]> => {
    try {
      const today = new Date();

      const { data, error } = await selectAllPages((from, to) => supabase
        .from('movies')
        .select(MOVIE_SELECT, { count: 'exact' })
        .gt('release_date', toDateStr(today))
        .order('release_date', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to), (row) => String(row.id));

      if (error) throw error;
      return (data || []).map(mapMovieRow);
    } catch (error) {
      console.error('Error fetching upcoming movies:', error);
      throw error;
    }
  },
  retry: false,
});

/** Movies with a future release date, nearest first. */
export function useUpcomingMovies() {
  const { data, isPending, isError } = useQuery(upcomingMoviesQuery);
  return { movies: data ?? NO_MOVIES, loading: isPending, failed: isError };
}

export type WatchlistEventEntityType = 'tv_show' | 'movie';
export type WatchlistEventKind = 'platform_change' | 'status_change';

export interface WatchlistEvent {
  id: number;
  entity_type: WatchlistEventEntityType;
  entity_id: number;
  kind: WatchlistEventKind;
  occurred_at: string;
  payload: { from: string | null; to: string | null };
  title: string;
  poster: string | null;
  platform: string | null;
}

const WATCHLIST_EVENTS_WINDOW_DAYS = 30;

/** The trigger writes `{ from, to }`; anything else reads as unknown sides. */
function eventPayload(value: Json): WatchlistEvent['payload'] {
  const payload = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  return {
    from: typeof payload.from === 'string' ? payload.from : null,
    to: typeof payload.to === 'string' ? payload.to : null,
  };
}

const NO_EVENTS: WatchlistEvent[] = [];

export const watchlistEventsQuery = (windowDays = WATCHLIST_EVENTS_WINDOW_DAYS) =>
  queryOptions({
    queryKey: ['watchlist', 'news', 'watchlist-events', windowDays],
    queryFn: async (): Promise<WatchlistEvent[]> => {
      try {
        const cutoff = new Date(Date.now() - windowDays * 86_400_000).toISOString();
        const { data, error } = await supabase
          .from('watchlist_events')
          .select('id, entity_type, entity_id, kind, occurred_at, payload')
          .gte('occurred_at', cutoff)
          .order('occurred_at', { ascending: false });

        if (error) throw error;

        const rows = data || [];
        const tvIds = rows
          .filter((row) => row.entity_type === 'tv_show')
          .map((row) => row.entity_id);
        const movieIds = rows
          .filter((row) => row.entity_type === 'movie')
          .map((row) => row.entity_id);

        const [showsResult, moviesResult] = await Promise.all([
          tvIds.length
            ? supabase.from('tv_shows').select('id, title, poster, platform, library_state').in('id', tvIds)
            : Promise.resolve({ data: [], error: null }),
          movieIds.length
            ? supabase.from('movies').select('id, title, poster, platform, watched').in('id', movieIds)
            : Promise.resolve({ data: [], error: null }),
        ]);

        if (showsResult.error) throw showsResult.error;
        if (moviesResult.error) throw moviesResult.error;

        const showsById = new Map((showsResult.data || []).map((row) => [row.id, row]));
        const moviesById = new Map((moviesResult.data || []).map((row) => [row.id, row]));

        return rows.flatMap((row): WatchlistEvent[] => {
          const source =
            row.entity_type === 'tv_show'
              ? showsById.get(row.entity_id)
              : moviesById.get(row.entity_id);
          if (!source) return [];
          const leavesNews = row.entity_type === 'tv_show'
            ? isDroppedShow(source as { library_state?: string | null })
            : (source as { watched?: boolean }).watched === true;
          if (leavesNews) return [];
          return [{
            id: row.id,
            // CHECK constraints hold both columns to these values; the
            // generated types only know they are text.
            entity_type: row.entity_type as WatchlistEventEntityType,
            entity_id: row.entity_id,
            kind: row.kind as WatchlistEventKind,
            occurred_at: row.occurred_at,
            payload: eventPayload(row.payload),
            title: source.title,
            poster: source.poster ?? null,
            platform: source.platform ?? null,
          }];
        });
      } catch (error) {
        console.error('Error fetching watchlist events:', error);
        throw error;
      }
    },
    retry: false,
  });

/**
 * Platform and status changes from `public.watchlist_events`
 * (REHAUL_PLAN.md 8.C-bis), newest first, over the last `windowDays` days.
 * Fetched over the widest window the Updates control offers (30 days) and
 * filtered client-side by `filterUpdatesByWindow`, so switching "This
 * week"/"Past month" never refetches. The table is written by a trigger on
 * `tv_shows`/`movies`. An event whose title has since been removed from the
 * watchlist is dropped: the row would have nothing to show and nothing to
 * open.
 */
export function useWatchlistEvents(windowDays = WATCHLIST_EVENTS_WINDOW_DAYS) {
  const { data, isPending, isError } = useQuery(watchlistEventsQuery(windowDays));
  return { events: data ?? NO_EVENTS, loading: isPending, failed: isError };
}

// Rows that predate migration 20260912090000 carry a null created_at -- see
// the COMMENT ON COLUMN for tv_show_seasons.created_at /
// tv_show_episodes.created_at in supabase/schemas/20_watchlist.sql. That is
// what makes a rolling window safe here rather than dangerous: `created_at >
// <cutoff>` is UNKNOWN for a null row, so the pre-existing library drops out
// on its own and the feed fills only as the sync inserts genuinely new rows.
//
// This replaced a fixed floor pinned to that migration's timestamp. Both hide
// the same rows; the floor only kept doing so for as long as every future
// reader remembered a constant that nothing enforced.
const ANNOUNCEMENT_WINDOW_DAYS = 7;

const NO_ANNOUNCEMENTS: AnnouncementCandidate[] = [];
const NO_FIRST_SEEN = new Map<number, string | null>();

export const recentAnnouncementsQuery = (windowDays = ANNOUNCEMENT_WINDOW_DAYS) =>
  queryOptions({
    queryKey: ['watchlist', 'news', 'recent-announcements', windowDays],
    queryFn: async () => {
      try {
        const cutoff = new Date(Date.now() - windowDays * 86_400_000).toISOString();

        // A show's whole back catalogue lands at once when it is first added,
        // so 30 days of inserted episodes easily crosses PostgREST's 1,000-row
        // cap. Page both tables through selectAllPages so older genuine
        // announcements are never cut off or flagged as partial failures.
        const [seasonsResult, episodesResult] = await Promise.all([
          selectAllPages(
            (from, to) =>
              supabase
                .from('tv_show_seasons')
                .select(
                  'id, tv_show_id, season_number, created_at, tv_shows!inner(title, poster, platform, library_state)',
                  { count: 'exact' },
                )
                .gt('created_at', cutoff)
                .order('created_at', { ascending: false })
                .order('id', { ascending: false })
                .range(from, to),
            (row) => String(row.id),
          ),
          selectAllPages(
            (from, to) =>
              supabase
                .from('tv_show_episodes')
                .select(
                  'id, episode_number, title, release_date, created_at, tv_show_seasons!inner(season_number, tv_show_id, tv_shows!inner(title, poster, platform, library_state))',
                  { count: 'exact' },
                )
                .gt('created_at', cutoff)
                .order('created_at', { ascending: false })
                .order('id', { ascending: false })
                .range(from, to),
            (row) => String(row.id),
          ),
        ]);

        if (seasonsResult.error) throw seasonsResult.error;
        if (episodesResult.error) throw episodesResult.error;

        const seasonItems: AnnouncementCandidate[] = (seasonsResult.data || []).flatMap(
          (row): AnnouncementCandidate[] => {
            const show = unwrapEmbed(row.tv_shows) || {};
            if (isDroppedShow(show)) return [];
            return [{
              kind: 'season',
              tv_show_id: row.tv_show_id,
              title: show.title ?? '',
              poster: show.poster ?? null,
              platform: show.platform ?? null,
              season_number: row.season_number,
              created_at: row.created_at,
            }];
          },
        );

        const episodeItems: AnnouncementCandidate[] = (episodesResult.data || []).flatMap(
          (row): AnnouncementCandidate[] => {
            const season = unwrapEmbed(row.tv_show_seasons) || {};
            const show = unwrapEmbed(season.tv_shows) || {};
            if (isDroppedShow(show)) return [];
            return [{
              kind: 'episode',
              tv_show_id: season.tv_show_id,
              title: show.title ?? '',
              poster: show.poster ?? null,
              platform: show.platform ?? null,
              season_number: season.season_number,
              episode_number: row.episode_number,
              episode_title: row.title,
              release_date: row.release_date,
              created_at: row.created_at,
            }];
          },
        );

        const candidates = [...seasonItems, ...episodeItems];
        const showIds = Array.from(new Set(candidates.map((item) => item.tv_show_id)));

        const allSeasonsResult = showIds.length
          ? await selectAllPages((from, to) => supabase
            .from('tv_show_seasons')
            .select('id, tv_show_id, created_at', { count: 'exact' })
            .in('tv_show_id', showIds)
            .order('id', { ascending: true })
            .range(from, to), (row) => String(row.id))
          : { data: [], error: null };

        if (allSeasonsResult.error) throw allSeasonsResult.error;

        return {
          announcements: candidates,
          firstSeenByShow: computeFirstSeenAt(allSeasonsResult.data || []),
        };
      } catch (error) {
        console.error('Error fetching watchlist announcements:', error);
        throw error;
      }
    },
    retry: false,
  });

/**
 * Seasons and episodes inserted within the window (candidates -- not every
 * one is an announcement, see `isAnnouncement` in watchlist-utils.ts), plus
 * every season's `created_at` -- including nulls -- for each show a
 * candidate belongs to, folded into `firstSeenByShow` via
 * `computeFirstSeenAt`. That second fetch is what lets
 * `groupAnnouncementsByShow` tell a genuine announcement apart from a show's
 * back catalogue landing in one batch when it is first added.
 */
export function useRecentAnnouncements(windowDays = ANNOUNCEMENT_WINDOW_DAYS) {
  const { data, isPending, isError } = useQuery(recentAnnouncementsQuery(windowDays));
  return {
    announcements: data?.announcements ?? NO_ANNOUNCEMENTS,
    firstSeenByShow: data?.firstSeenByShow ?? NO_FIRST_SEEN,
    loading: isPending,
    failed: isError,
  };
}

/** One (show, season) pair to check for `isSeasonFinished`. */
export interface PremiereSeasonKey {
  tv_show_id: number;
  season_number: number;
}

const NO_SEASON_EPISODES = new Map<string, SeasonEpisodeCandidate[]>();

export const premiereSeasonEpisodesQuery = (seasonsKey: string) =>
  queryOptions({
    queryKey: ['watchlist', 'news', 'premiere-season-episodes', seasonsKey],
    queryFn: async () => {
      const wanted = new Set(seasonsKey.split(','));
      const showIds = Array.from(
        new Set(seasonsKey.split(',').map((pair) => Number(pair.split(':')[0]))),
      );

      try {
        // Seasons first: filtering episodes on an embedded season column
        // walks every episode in the table (~200 ms); this reads only the
        // wanted shows' seasons through their index (~1 ms).
        const { data, error } = await selectAllPages((from, to) => supabase
          .from('tv_show_seasons')
          .select('id, tv_show_id, season_number, tv_show_episodes(release_date, watched)', { count: 'exact' })
          .in('tv_show_id', showIds)
          .order('id', { ascending: true })
          .range(from, to), (row) => String(row.id));

        if (error) throw error;

        const map = new Map<string, SeasonEpisodeCandidate[]>();
        for (const season of data || []) {
          const key = `${season.tv_show_id}:${season.season_number}`;
          if (!wanted.has(key)) continue;
          // PostgREST caps each embedded list at max-rows; a cut list would
          // read as a finished season, so fail instead of guessing.
          if ((season.tv_show_episodes?.length ?? 0) >= PAGE_ROWS) throw new Error(`Season ${key} episode list truncated`);
          for (const ep of season.tv_show_episodes ?? []) {
            const list = map.get(key) ?? [];
            list.push({ release_date: ep.release_date, watched: !!ep.watched });
            map.set(key, list);
          }
        }
        return map;
      } catch (error) {
        console.error('Error fetching premiere season episodes:', error);
        throw error;
      }
    },
    retry: false,
  });

/**
 * `watched`/`release_date` for every episode of a set of premiere seasons --
 * what `isSeasonFinished` needs to decide whether an Out Now premiere's
 * season is already finished. Fetched separately from the recently-released
 * window because a season can be finished by episodes outside it: a
 * full-season drop watched days after its last episode, or a weekly season
 * where only episode 1 falls in the Out Now window.
 *
 * Keyed by `${tv_show_id}:${season_number}`. Empty when there is nothing to
 * check; empty with `failed` set when the query fails.
 */
export function usePremiereSeasonEpisodes(seasons: PremiereSeasonKey[]) {
  // `seasons` is rebuilt on every render of the caller; the query key is built
  // from its contents instead of its identity so it does not refetch every
  // render.
  const seasonsKey = seasons
    .map((s) => `${s.tv_show_id}:${s.season_number}`)
    .sort()
    .join(',');

  const { data, isLoading, isError } = useQuery({
    ...premiereSeasonEpisodesQuery(seasonsKey),
    enabled: seasons.length > 0,
    // When the set of seasons changes, keep showing the last map until the
    // new one lands rather than blanking the premieres in between.
    placeholderData: keepPreviousData,
  });

  // `isLoading`, not `isPending`: a disabled query stays pending forever, and
  // nothing to check is not a load in progress.
  return { episodesBySeason: data ?? NO_SEASON_EPISODES, loading: isLoading, failed: isError };
}

export interface FeaturedExtras {
  backdrop: string | null;
  overview: string | null;
}

/** The featured title's landscape art and plot summary -- two columns the
 *  library query skips for size, read here for the one title on show. */
export function useFeaturedExtras(entityType: 'tv_show' | 'movie' | null, entityId: number | null) {
  const { data } = useQuery({
    queryKey: ['watchlist', 'news', 'featured-extras', entityType, entityId],
    enabled: !!entityType && entityId !== null,
    staleTime: 60 * 60 * 1000,
    queryFn: async (): Promise<FeaturedExtras> => {
      const { data: row, error } = await supabase
        .from(entityType === 'movie' ? 'movies' : 'tv_shows')
        .select('backdrop, overview')
        .eq('id', entityId as number)
        .maybeSingle();
      if (error) throw error;
      return { backdrop: row?.backdrop ?? null, overview: row?.overview ?? null };
    },
  });
  return data ?? { backdrop: null, overview: null };
}
