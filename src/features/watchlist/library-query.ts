import { queryOptions } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { PAGE_ROWS, selectAllPages } from '@/integrations/supabase/select-all-pages';
import { inChunks } from '@/lib/in-chunks';
import { resolveFavouriteCategory, type TmdbFacts } from './favourite-category';
import type { LibraryState } from './library-state';
import { releaseYear } from './watchlist-utils';
import { parseJoinedShows } from '../../../supabase/functions/_shared/series-parts';
import { missingActivityColumn, missingAdditionalFranchisesColumn, missingCategoryColumns } from './category-schema';
import { readTvLibrary, TV_LIBRARY_COLUMNS } from './tv-library';
import type { FavouriteItem, Season, WatchlistItem } from './watchlist-types';


/** Everything the library grid and the favourites shelf render. */
export interface WatchlistLibrary {
  watchlist: WatchlistItem[];
  favourites: FavouriteItem[];
}

// Every column except the detail view's: `overview` alone is 218 kB of the
// movies table's 357 kB. Those load in idle time into titleDetailsQuery
// (title-details-query.ts), or per item in loadItemDescription when a detail
// opens first.
const MOVIE_COLUMNS = `id, title, announced, platform, platforms, watch_links, genre, genre_ids, original_language, origin_country, release_year, poster, release_date, tmdb_id, runtime,
  watched, watched_at, library_state, collection_id, collection_name, franchise,
  imdb_id, imdb_rating, imdb_votes, rt_score, metascore, tmdb_rating, tmdb_votes, rt_id, metacritic_id` as const;
const MOVIE_COLUMNS_WITH_EXTRA = `${MOVIE_COLUMNS}, additional_franchises` as const;

// Rollout fallback for databases without the compact view.
const SHOW_COLUMNS = `${TV_LIBRARY_COLUMNS},
  tv_show_seasons (
    id, season_number, release_date, watched,
    tv_show_episodes (id, episode_number, watched, watched_at, runtime, release_date)
  )` as const;
const SHOW_COLUMNS_WITH_EXTRA = `${SHOW_COLUMNS}, additional_franchises` as const;

/** A column some stack has not been migrated to yet, so read without it. */
const rolloutGap = (message: string) => missingActivityColumn(message) || missingCategoryColumns(message) || missingAdditionalFranchisesColumn(message);

// Same max(watched_at) as watchlist_show_last_watched, using the episodes already fetched.
export function latestWatch(seasons: Season[]) {
  let latest: string | null = null;
  for (const season of seasons) {
    for (const { watched_at } of season.episodes) {
      if (watched_at && (!latest || Date.parse(watched_at) > Date.parse(latest))) latest = watched_at;
    }
  }
  return latest;
}

/** The library with a new watch date on some films or episodes, and each series' latest watch to match. */
export function withWatchedDate(
  items: WatchlistItem[],
  kind: 'episode' | 'movie',
  ids: readonly number[],
  watchedAt: string | null,
  touched: Partial<WatchlistItem>,
): WatchlistItem[] {
  const changed = new Set(ids);
  return items.map((item) => {
    if (kind === 'movie') {
      return item.category === 'Movies' && changed.has(Number(item.id)) ? { ...item, watched_at: watchedAt, ...touched } : item;
    }
    if (!item.seasons?.some((season) => season.episodes.some((ep) => ep.id != null && changed.has(ep.id)))) return item;
    const seasons = item.seasons.map((season) => ({
      ...season,
      episodes: season.episodes.map((ep) => (ep.id != null && changed.has(ep.id) ? { ...ep, watched_at: watchedAt } : ep)),
    }));
    return { ...item, seasons, watched_at: latestWatch(seasons), ...touched };
  });
}

async function readWatchlistLibrary(): Promise<WatchlistLibrary> {
  // Each read is paged: the Data API stops at 1,000 rows without saying
  // so, and a single title-ordered read would drop the end of the
  // alphabet first. `id` breaks title ties so pages never overlap.
  const [moviesResult, showsResult, favouritesResult] = await Promise.all([
    // `last_activity_at` first; a stack without its migration reads the
    // rest, and older stacks still drop the TMDB facts columns as before.
    (async () => {
      const withActivity = await selectAllPages((from, to) => supabase
      .from('movies')
      .select(`${MOVIE_COLUMNS_WITH_EXTRA}, last_activity_at`, { count: 'exact' })
      .order('title', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to), (movie) => String(movie.id), { prefetchSecondPage: true });
      if (withActivity.error && missingAdditionalFranchisesColumn(withActivity.error.message)) {
        const without = await selectAllPages((from, to) => supabase.from('movies')
          .select(`${MOVIE_COLUMNS}, last_activity_at`, { count: 'exact' })
          .order('title', { ascending: true }).order('id', { ascending: true }).range(from, to), (movie) => String(movie.id));
        if (!without.error || !rolloutGap(without.error.message)) return without;
      }
      if (!withActivity.error || !rolloutGap(withActivity.error.message)) return withActivity;
      const withFacts = await selectAllPages((from, to) => supabase
      .from('movies')
      .select(MOVIE_COLUMNS, { count: 'exact' })
      .order('title', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to), (movie) => String(movie.id));
      if (!withFacts.error || !missingCategoryColumns(withFacts.error.message)) return withFacts;
      return selectAllPages((from, to) => supabase.from('movies')
        .select(`id, title, platform, genre, release_year, poster, release_date, tmdb_id, runtime,
          watched, watched_at, library_state, collection_id, collection_name, imdb_id, imdb_rating, imdb_votes, rt_score, metascore, tmdb_rating, tmdb_votes`, { count: 'exact' })
        .order('title', { ascending: true }).order('id', { ascending: true }).range(from, to), (movie) => String(movie.id));
    })(),
    (async () => {
      const packed = await readTvLibrary();
      if (packed) return packed;
      const withActivity = await selectAllPages((from, to) => supabase
      .from('tv_shows')
      .select(`${SHOW_COLUMNS_WITH_EXTRA}, last_activity_at`, { count: 'exact' })
      .order('title', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to), (show) => String(show.id));
      if (withActivity.error && missingAdditionalFranchisesColumn(withActivity.error.message)) {
        const without = await selectAllPages((from, to) => supabase.from('tv_shows')
          .select(`${SHOW_COLUMNS}, last_activity_at`, { count: 'exact' })
          .order('title', { ascending: true }).order('id', { ascending: true }).range(from, to), (show) => String(show.id));
        if (!without.error || !rolloutGap(without.error.message)) return without;
      }
      if (!withActivity.error || !rolloutGap(withActivity.error.message)) return withActivity;
      const withFacts = await selectAllPages((from, to) => supabase
      .from('tv_shows')
      .select(SHOW_COLUMNS, { count: 'exact' })
      .order('title', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to), (show) => String(show.id));
      if (!withFacts.error || !missingCategoryColumns(withFacts.error.message)) return withFacts;
      return selectAllPages((from, to) => supabase.from('tv_shows')
        .select(`id, title, platform, genre, status, poster, release_date, tmdb_id, library_state,
          imdb_id, imdb_rating, imdb_votes, rt_score, metascore, tmdb_rating, tmdb_votes,
          tv_show_seasons (id, season_number, release_date, watched,
            tv_show_episodes (id, episode_number, watched, watched_at, runtime, release_date))`, { count: 'exact' })
        .order('title', { ascending: true }).order('id', { ascending: true }).range(from, to), (show) => String(show.id));
    })(),
    selectAllPages((from, to) => supabase
      .from('favourites')
      .select('id, title, poster, media_type, tmdb_id, created_at, category, original_language, origin_country, genre_ids', { count: 'exact' })
      .order('title', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to), (favourite) => String(favourite.id)),
  ]);
  // Personal scores are not read here: watchlist_ratings has its own query
  // (ratings-query), so a new score does not refetch the whole library.

  if (moviesResult.error) throw moviesResult.error;
  if (showsResult.error) throw showsResult.error;
  if (favouritesResult.error) throw favouritesResult.error;

  const mappedMovies: WatchlistItem[] = (moviesResult.data || []).map(
    (movie) => ({
      id: movie.id.toString(),
      watched: movie.watched,
      watched_at: movie.watched_at,
      library_state: movie.library_state as LibraryState,
      last_activity_at: ('last_activity_at' in movie ? movie.last_activity_at : null) as string | null,
      title: movie.title,
      category: 'Movies',
      description: undefined,
      descriptionLoaded: false,
      year: movie.release_year || undefined,
      runtime: movie.runtime || undefined,
      genres: movie.genre
        ? movie.genre.split(',').map((g) => g.trim())
        : [],
      genre_ids: ('genre_ids' in movie ? movie.genre_ids : null) as number[] | null,
      original_language: ('original_language' in movie ? movie.original_language : null) as string | null,
      origin_country: ('origin_country' in movie ? movie.origin_country : null) as string[] | null,
      image_url: movie.poster || undefined,
      link: movie.tmdb_id
        ? `https://www.themoviedb.org/movie/${movie.tmdb_id}`
        : undefined,
      tmdb_id: movie.tmdb_id || undefined,
      release_date: movie.release_date || undefined,
      announced: 'announced' in movie && movie.announced === true,
      created_at: movie.release_date
        ? new Date(movie.release_date).toISOString()
        : new Date().toISOString(),
      streaming_platform: movie.platform,
      streaming_platforms: ('platforms' in movie ? movie.platforms : null) as string[] | null,
      watch_links: ('watch_links' in movie && movie.watch_links && typeof movie.watch_links === 'object' ? movie.watch_links : {}) as Record<string, string>,
      imdb_id: movie.imdb_id ?? undefined,
      imdb_rating: movie.imdb_rating ?? undefined,
      imdb_votes: movie.imdb_votes ?? undefined,
      tmdb_rating: movie.tmdb_rating ?? undefined,
      tmdb_votes: movie.tmdb_votes ?? undefined,
      rt_score: movie.rt_score ?? undefined,
      rt_id: (('rt_id' in movie ? movie.rt_id : null) as string | null) ?? undefined,
      metacritic_id: (('metacritic_id' in movie ? movie.metacritic_id : null) as string | null) ?? undefined,
      metascore: movie.metascore ?? undefined,
      collection_id: movie.collection_id ?? undefined,
      collection_name: movie.collection_name ?? undefined,
      franchise: (('franchise' in movie ? movie.franchise : null) as string | null) ?? undefined,
      additional_franchises: ('additional_franchises' in movie ? movie.additional_franchises : []) as string[],
    }),
  );

  const mappedShows: WatchlistItem[] = (showsResult.data || []).map((show) => {
    const seasons = 'seasons' in show ? show.seasons : (show.tv_show_seasons || [])
      .sort((a, b) => a.season_number - b.season_number)
      .map((season) => ({
        id: season.id,
        season_number: season.season_number,
        release_date: season.release_date || undefined,
        watched: season.watched,
        episodes: (season.tv_show_episodes || [])
          .sort(
            (a, b) =>
              (a.episode_number || 0) - (b.episode_number || 0),
          )
          .map((ep) => ({
            id: ep.id,
            episode_number: ep.episode_number,
            // Filled in by loadShowEpisodes.
            title: '',
            watched: ep.watched,
            watched_at: 'watched_at' in ep ? (ep.watched_at ?? null) : null,
            runtime: ep.runtime ?? undefined,
            release_date: ep.release_date ?? undefined,
          })),
      }));
    return {
      id: show.id.toString(),
      library_state: show.library_state as LibraryState,
      last_activity_at: ('last_activity_at' in show ? show.last_activity_at : null) as string | null,
      franchise: (('franchise' in show ? show.franchise : null) as string | null) ?? undefined,
      additional_franchises: ('additional_franchises' in show ? show.additional_franchises : []) as string[],
      joined_shows: parseJoinedShows('joined_shows' in show ? show.joined_shows : []),
      watched_at: latestWatch(seasons),
      title: show.title,
      category: 'TV Shows' as const,
      status: show.status || 'Plan to Watch',
      description: undefined,
      descriptionLoaded: false,
      year: releaseYear(show.release_date),
      genres: show.genre
        ? show.genre.split(',').map((g: string) => g.trim())
        : [],
      genre_ids: ('genre_ids' in show ? show.genre_ids : null) as number[] | null,
      original_language: ('original_language' in show ? show.original_language : null) as string | null,
      origin_country: ('origin_country' in show ? show.origin_country : null) as string[] | null,
      image_url: show.poster || undefined,
      link: show.tmdb_id
        ? `https://www.themoviedb.org/tv/${show.tmdb_id}`
        : undefined,
      tmdb_id: show.tmdb_id || undefined,
      release_date: show.release_date || undefined,
      announced: 'announced' in show && show.announced === true,
      created_at: show.release_date
        ? new Date(show.release_date).toISOString()
        : new Date().toISOString(),
      streaming_platform: show.platform,
      streaming_platforms: ('platforms' in show ? show.platforms : null) as string[] | null,
      watch_links: ('watch_links' in show && show.watch_links && typeof show.watch_links === 'object' ? show.watch_links : {}) as Record<string, string>,
      series_status: show.status as WatchlistItem['series_status'],
      imdb_id: show.imdb_id ?? undefined,
      imdb_rating: show.imdb_rating ?? undefined,
      imdb_votes: show.imdb_votes ?? undefined,
      tmdb_rating: show.tmdb_rating ?? undefined,
      tmdb_votes: show.tmdb_votes ?? undefined,
      rt_score: show.rt_score ?? undefined,
      rt_id: (('rt_id' in show ? show.rt_id : null) as string | null) ?? undefined,
      metacritic_id: (('metacritic_id' in show ? show.metacritic_id : null) as string | null) ?? undefined,
      metascore: show.metascore ?? undefined,
      episodesLoaded: false,
      seasons,
    };
  });

  // A nested list at the API limit might omit the most recent watch.
  const capped = new Map(('packed' in showsResult ? [] : mappedShows)
    .filter(({ seasons }) => seasons && (seasons.length >= PAGE_ROWS || seasons.some(s => s.episodes.length >= PAGE_ROWS)))
    .map(show => [Number(show.id), show]));
  // A partial date could reorder a series incorrectly if the view is unavailable.
  for (const show of capped.values()) show.watched_at = null;
  for (const ids of inChunks([...capped.keys()], 100)) {
    const { data, error } = await supabase.from('watchlist_show_last_watched')
      .select('tv_show_id, last_watched_at').in('tv_show_id', ids);
    if (error) continue;
    for (const row of data ?? []) {
      const show = row.tv_show_id != null && capped.get(row.tv_show_id);
      if (show) show.watched_at = row.last_watched_at;
    }
  }

  const libraryByTmdb = new Map<string, WatchlistItem>();
  const libraryByTitle = new Map<string, WatchlistItem>();
  for (const item of [...mappedMovies, ...mappedShows]) {
    const media = item.category === 'TV Shows' ? 'tv' : 'movie';
    if (item.tmdb_id) libraryByTmdb.set(`${media}:${item.tmdb_id}`, item);
    libraryByTitle.set(`${media}:${item.title.trim().toLowerCase()}`, item);
  }

  const mappedFavourites: FavouriteItem[] = (
    favouritesResult.data || []
  ).map((fav) => {
    const media = fav.media_type as FavouriteItem['media_type'];
    const match =
      (fav.tmdb_id ? libraryByTmdb.get(`${media}:${fav.tmdb_id}`) : undefined) ??
      libraryByTitle.get(`${media}:${fav.title.trim().toLowerCase()}`);
    const facts: TmdbFacts = {
      original_language: fav.original_language || match?.original_language || null,
      origin_country: fav.origin_country ?? match?.origin_country ?? null,
      genre_ids: fav.genre_ids ?? match?.genre_ids ?? null,
    };
    return {
      id: fav.id.toString(),
      title: fav.title,
      poster: fav.poster || match?.image_url || undefined,
      // A plain text column; the union is this file's contract for
      // what the add flows are allowed to write.
      media_type: media,
      tmdb_id: fav.tmdb_id || match?.tmdb_id || undefined,
      created_at: fav.created_at || new Date().toISOString(),
      // TMDB facts first, the stored string only as a fallback. A row
      // synced from TMDB reclassifies itself when the rules improve; a
      // row that predates the facts columns keeps whatever the old
      // add-flow guessed, until the facts sync reaches it.
      category: resolveFavouriteCategory(facts, fav.category),
      facts,
    };
  });

  return { watchlist: [...mappedMovies, ...mappedShows], favourites: mappedFavourites };
}

/**
 * The library as one cache entry, so the site warm-up can read it before
 * /watchlist opens and leaving the page does not throw it away.
 *
 * `WatchlistProvider` seeds its state from this entry on mount and writes its
 * own edits back into it, so the entry is the provider's state kept alive
 * across unmounts rather than a plain database read.
 */
export const watchlistLibraryQuery = queryOptions({
  queryKey: ['watchlist', 'library'],
  queryFn: readWatchlistLibrary,
  staleTime: 10 * 60 * 1000,
  // The provider owns these objects' identity and writes them back on every
  // edit; structural sharing would deep-compare ~7,600 episode rows each time
  // to preserve references nothing relies on.
  structuralSharing: false,
});

/** The `show-sN-eN` keys of every watched episode in a library. */
export function watchedEpisodeKeys(watchlist: WatchlistItem[]): Set<string> {
  const keys = new Set<string>();
  watchlist.forEach((show) => {
    show.seasons?.forEach((season) => {
      season.episodes.forEach((ep) => {
        if (ep.watched) {
          keys.add(`${show.id}-s${season.season_number}-e${ep.episode_number}`);
        }
      });
    });
  });
  return keys;
}
