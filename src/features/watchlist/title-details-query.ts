import { queryOptions } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { selectAllPages } from '@/integrations/supabase/select-all-pages';
import { titleKey } from './title-ref';
import type { Episode, Season, WatchlistItem } from './WatchlistContext';

/** What a title's detail view shows that the library grid does not read. */
export interface TitleDetail {
  cinema_facts?: WatchlistItem['cinema_facts'];
  description: string;
  trailer_key?: string;
  directors?: string[];
  creators?: string[];
  top_cast?: string[];
  backdrop_url?: string;
}

export type EpisodeDetail = Pick<Episode, 'imdb_id' | 'imdb_rating' | 'tmdb_rating' | 'tmdb_votes'> & {
  title: string | null;
};

/**
 * Every title's detail fields in one read, keyed for merging into the
 * library: titles by `titleKey`, episodes and season trailers by row id.
 * Plain objects, not Maps, so the entry survives the IndexedDB snapshot.
 */
export interface TitleDetails {
  titles: Record<string, TitleDetail>;
  episodes: Record<string, EpisodeDetail>;
  seasonTrailers: Record<string, string>;
}

export const EPISODE_SCORES_PATTERN = /(?:imdb_id|imdb_rating|tmdb_rating|tmdb_votes)/i;

export interface RawTitleDetailRow {
  cinema_facts?: import('@/integrations/supabase/types').Json | null;
  overview?: string | null;
  trailer_key?: string | null;
  directors?: string[] | null;
  creators?: string[] | null;
  top_cast?: string[] | null;
  backdrop?: string | null;
}

/** Shared row -> TitleDetail mapping used by both bulk idle preload and per-title open. */
export function mapTitleDetailRow(row: RawTitleDetailRow | null | undefined): TitleDetail {
  return {
    cinema_facts: row?.cinema_facts && typeof row.cinema_facts === 'object' && !Array.isArray(row.cinema_facts)
      ? row.cinema_facts as WatchlistItem['cinema_facts'] : undefined,
    description: row?.overview || '',
    trailer_key: row?.trailer_key || undefined,
    ...(row && 'directors' in row ? { directors: row.directors ?? undefined } : {}),
    ...(row && 'creators' in row ? { creators: row.creators ?? undefined } : {}),
    top_cast: row?.top_cast ?? undefined,
    backdrop_url: row?.backdrop || undefined,
  };
}

async function readTitleDetails(): Promise<TitleDetails> {
  const [movies, shows, seasons, scoredEpisodes] = await Promise.all([
    selectAllPages((from, to) => supabase.from('movies')
      .select('id, overview, trailer_key, directors, top_cast, backdrop, cinema_facts', { count: 'exact' })
      .order('id', { ascending: true }).range(from, to), (row) => String(row.id)),
    selectAllPages((from, to) => supabase.from('tv_shows')
      .select('id, overview, trailer_key, creators, top_cast, backdrop, cinema_facts', { count: 'exact' })
      .order('id', { ascending: true }).range(from, to), (row) => String(row.id)),
    selectAllPages((from, to) => supabase.from('tv_show_seasons')
      .select('id, trailer_key', { count: 'exact' })
      .not('trailer_key', 'is', null)
      .order('id', { ascending: true }).range(from, to), (row) => String(row.id)),
    selectAllPages((from, to) => supabase.from('tv_show_episodes')
      .select('id, title, imdb_id, imdb_rating, tmdb_rating, tmdb_votes', { count: 'exact' })
      .order('id', { ascending: true }).range(from, to), (row) => String(row.id)),
  ]);
  // A stack without the episode score columns still gets episode titles.
  const episodes = scoredEpisodes.error && EPISODE_SCORES_PATTERN.test(scoredEpisodes.error.message)
    ? await selectAllPages((from, to) => supabase.from('tv_show_episodes')
      .select('id, title', { count: 'exact' })
      .order('id', { ascending: true }).range(from, to), (row) => String(row.id))
    : scoredEpisodes;
  for (const result of [movies, shows, seasons, episodes]) if (result.error) throw result.error;

  const details: TitleDetails = { titles: {}, episodes: {}, seasonTrailers: {} };
  for (const row of movies.data ?? []) {
    details.titles[titleKey({ category: 'Movies', id: String(row.id) })] = mapTitleDetailRow(row);
  }
  for (const row of shows.data ?? []) {
    details.titles[titleKey({ category: 'TV Shows', id: String(row.id) })] = mapTitleDetailRow(row);
  }
  for (const row of seasons.data ?? []) {
    if (row.trailer_key) details.seasonTrailers[String(row.id)] = row.trailer_key;
  }
  for (const row of (episodes.data ?? []) as Array<{ id: number; title: string | null } & Partial<Record<'imdb_id', string | null> & Record<'imdb_rating' | 'tmdb_rating' | 'tmdb_votes', number | null>>>) {
    details.episodes[String(row.id)] = {
      title: row.title,
      imdb_id: row.imdb_id ?? undefined,
      imdb_rating: row.imdb_rating ?? undefined,
      tmdb_rating: row.tmdb_rating ?? undefined,
      tmdb_votes: row.tmdb_votes ?? undefined,
    };
  }
  return details;
}

/**
 * Loaded in idle time once the library is on screen, and kept in the browser
 * (query-cache-persistence), so a detail view opens complete -- synopsis,
 * credits, trailer, backdrop and episode scores -- with no request, offline
 * included. The nightly sync is what changes these, hence the long staleTime.
 */
export const titleDetailsQuery = queryOptions({
  queryKey: ['watchlist', 'title-details'] as const,
  queryFn: readTitleDetails,
  staleTime: 6 * 60 * 60 * 1000,
});

function withEpisodeDetails(season: Season, details: TitleDetails): { season: Season; complete: boolean } {
  let complete = true;
  const trailer = season.id ? details.seasonTrailers[String(season.id)] : undefined;
  const episodes = season.episodes.map((ep) => {
    const row = ep.id ? details.episodes[String(ep.id)] : undefined;
    if (!row) {
      complete = false;
      return ep;
    }
    return {
      ...ep,
      title: row.title || `Episode ${ep.episode_number}`,
      imdb_id: row.imdb_id,
      imdb_rating: row.imdb_rating,
      tmdb_rating: row.tmdb_rating,
      tmdb_votes: row.tmdb_votes,
    };
  });
  return { season: { ...season, trailer_key: trailer ?? season.trailer_key, episodes }, complete };
}

/**
 * One title with the detail fields it has not loaded yet. A field already
 * loaded is kept, unless `fresh`: a read just taken replaces an older one laid
 * on from the browser's copy (a per-title load reads the same rows). An
 * episode missing from `details` (added since the read) leaves the show to
 * load its own on open. Returns the same object when nothing changes.
 */
export function withTitleDetails(item: WatchlistItem, details: TitleDetails, fresh = false): WatchlistItem {
  let next = item;
  const title = item.descriptionLoaded && !fresh ? undefined : details.titles[titleKey(item)];
  if (title) {
    next = {
      ...next,
      cinema_facts: title.cinema_facts,
      description: title.description,
      trailer_key: title.trailer_key,
      directors: title.directors,
      creators: title.creators,
      top_cast: title.top_cast,
      backdrop_url: item.backdrop_url ?? title.backdrop_url,
      descriptionLoaded: true,
    };
  }
  if (item.category === 'TV Shows' && (!item.episodesLoaded || fresh) && item.seasons?.length) {
    const merged = item.seasons.map((season) => withEpisodeDetails(season, details));
    next = {
      ...next,
      seasons: merged.map((m) => m.season),
      episodesLoaded: merged.every((m) => m.complete),
    };
  }
  return next;
}

/** The whole library with `withTitleDetails`; the same array when nothing changes. */
export function mergeTitleDetails(items: WatchlistItem[], details: TitleDetails | undefined, fresh = false): WatchlistItem[] {
  if (!details) return items;
  let changed = false;
  const merged = items.map((item) => {
    const next = withTitleDetails(item, details, fresh);
    if (next !== item) changed = true;
    return next;
  });
  return changed ? merged : items;
}

/**
 * The library as its cache entry keeps it: without the detail fields, which
 * `titleDetailsQuery` keeps, so the browser does not store them twice.
 */
export function withoutTitleDetails(item: WatchlistItem): WatchlistItem {
  if (!item.descriptionLoaded && !item.episodesLoaded) return item;
  return {
    ...item,
    cinema_facts: undefined,
    description: undefined,
    descriptionLoaded: false,
    trailer_key: undefined,
    directors: undefined,
    creators: undefined,
    top_cast: undefined,
    backdrop_url: undefined,
    episodesLoaded: item.category === 'TV Shows' ? false : item.episodesLoaded,
    seasons: item.episodesLoaded
      ? item.seasons?.map((season) => ({
        ...season,
        trailer_key: undefined,
        episodes: season.episodes.map(({ title: _title, imdb_id: _imdbId, imdb_rating: _imdb, tmdb_rating: _tmdb, tmdb_votes: _votes, ...ep }) => ({ ...ep, title: '' })),
      }))
      : item.seasons,
  };
}
