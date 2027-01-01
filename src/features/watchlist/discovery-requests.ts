import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import type { LibraryType } from './library-state';
import type { TasteProfile, TasteProfiles } from './taste-profile';
import { loadSources } from './useDiscoveryPages';
import { supabase } from '@/integrations/supabase/client';
import { selectAllPages } from '@/integrations/supabase/select-all-pages';
import type { FavouriteItem, WatchlistItem } from './watchlist-types';
import {
  MIN_CREDIT_VOTES,
  PEOPLE_PER_ROLE,
  historyPeople,
  matchPerson,
  personCreditDate,
  type HistoryPerson,
  type PersonCreditEntry,
  type PersonSearchResult,
} from './history-sources';
import { createCallPacer } from './call-pacer';
import { SEEDS_PER_PAGE, upcomingGenreParams, type DiscoverySeed, type DiscoverySource as Source } from './discovery';
import { discoveryKey, type DiscoveryMedia } from './discovery-key';
import type { TMDBSearchResponse } from './tmdb-types';
import { detailRetry, detailRetryDelay } from './useTMDB';
import { wildcardQuery, type WildcardQuery } from './wildcards';

// The hosted tmdb-proxy allows 120 general calls per minute. Keep 34 free outside Discover.
const PAGE_CALLS_PER_MINUTE = 60;
const WALK_CALLS_PER_MINUTE = 26;
const DISCOVER_CALLS_PER_MINUTE = PAGE_CALLS_PER_MINUTE + WALK_CALLS_PER_MINUTE;
const discoverSlot = createCallPacer(DISCOVER_CALLS_PER_MINUTE, 60_000);
const pageShare = { kind: 'page', limit: PAGE_CALLS_PER_MINUTE };
const pageSlot = () => discoverSlot(pageShare);
// Leave half the page allowance for clicks across both media.
export const hasPageHeadroom = () => discoverSlot.remaining(pageShare) > PAGE_CALLS_PER_MINUTE / 2;
export const walkSlot = () => discoverSlot({ kind: 'walk', limit: WALK_CALLS_PER_MINUTE });

/**
 * One tmdb-proxy call for a section's page, paced by `pageSlot`. A 429 (from
 * calls outside the pacer) waits and tries again: 5s, 20s, 40s, together
 * longer than the proxy's one-minute window.
 */
export async function request<T = TMDBSearchResponse>(
  endpoint: string,
  params: Record<string, string>,
  slot: () => Promise<void> = pageSlot,
): Promise<T> {
  const query = new URLSearchParams({ endpoint, language: 'en-GB', page: '1', ...params });
  for (let failures = 0; ; failures += 1) {
    await slot();
    const { data, error } = await supabase.functions.invoke(`tmdb-proxy?${query}`, { method: 'GET' });
    if (!error) return data as T;
    if (!detailRetry(failures, error)) throw error;
    await new Promise((resolve) => setTimeout(resolve, detailRetryDelay(failures)));
  }
}

/**
 * One page of suggestions for one media type (`movie` or `tv`). Pages walk
 * that media type's seed list four at a time; once it runs out, they continue
 * with TMDB's most-voted titles of that media type, page by page. A page
 * also asks for its wildcards while a genre outside the usual has yet to have
 * its turn this visit (`wildcardQuery`).
 */
export function sourcesForMediaPage(seeds: DiscoverySeed[], page: number, media: DiscoveryMedia, taste: TasteProfile, week: number): Source[] {
  return [...seedSources(seeds, page, media), ...wildcardSources(taste, media, page, week)];
}

export function wildcardSources(taste: TasteProfile, media: DiscoveryMedia, page: number, week: number): Source[] {
  const wildcard = wildcardQuery(taste, media, page, week);
  return wildcard ? [wildcardSource(wildcard, media)] : [];
}

function wildcardSource(query: WildcardQuery, media: DiscoveryMedia): Source {
  return {
    endpoint: `discover/${media}`,
    params: query.params,
    media,
    reason: `A wildcard: one of the best-loved ${query.name} ${media === 'movie' ? 'films' : 'series'}, outside the genres you usually watch`,
    shortReason: `Wildcard · ${query.name}`,
    kind: 'recommendation',
    seedKey: `wildcard:${media}`,
    wildcard: true,
  };
}

export function seedSources(seeds: DiscoverySeed[], page: number, media: DiscoveryMedia): Source[] {
  const slice = seeds.slice(page * SEEDS_PER_PAGE, (page + 1) * SEEDS_PER_PAGE);
  if (slice.length > 0) {
    return slice.map((seed) => ({
      endpoint: `${seed.media}/${seed.id}/recommendations`,
      params: {},
      media: seed.media,
      reason: seed.reason,
      shortReason: `Like ${seed.title}`,
      kind: 'recommendation' as const,
      seedKey: discoveryKey(seed.media, seed.id),
    }));
  }
  const fillerPage = page - Math.ceil(seeds.length / SEEDS_PER_PAGE) + 1;
  return [{
    endpoint: `discover/${media}`,
    params: { sort_by: 'vote_count.desc', include_adult: 'false', page: String(fillerPage) },
    media,
    reason: 'Widely loved on TMDB',
    shortReason: 'Widely loved',
    kind: 'recommendation' as const,
    seedKey: `filler:${media}`,
  }];
}

const MAX_UPCOMING_PAGES = 4;

export function upcomingQuery(type: LibraryType, start: string, taste: TasteProfiles) {
  const staleTime = 60 * 60 * 1000;
  const movieUpcomingGenres = upcomingGenreParams(taste.movie);
  const tvUpcomingGenres = upcomingGenreParams(taste.tv);
  const upcomingGenreKey = `${movieUpcomingGenres.with_genres ?? ''}/${movieUpcomingGenres.without_genres ?? ''}|${tvUpcomingGenres.with_genres ?? ''}/${tvUpcomingGenres.without_genres ?? ''}`;
  return infiniteQueryOptions({
    queryKey: ['watchlist', 'discovery', 'upcoming', type, start, upcomingGenreKey],
    staleTime,
    retry: false,
    initialPageParam: 1,
    queryFn: ({ client, pageParam }) => {
      const sources: Source[] = [];
      if (type !== 'tv') {
        sources.push({
          endpoint: 'discover/movie',
          params: {
            region: 'GB',
            'release_date.gte': start,
            sort_by: 'popularity.desc',
            include_adult: 'false',
            page: String(pageParam),
            ...movieUpcomingGenres,
          },
          media: 'movie' as const,
          reason: 'Upcoming film',
          kind: 'upcoming' as const,
        });
      }
      if (type !== 'movie') {
        sources.push({
          endpoint: 'discover/tv',
          params: {
            'first_air_date.gte': start,
            sort_by: 'popularity.desc',
            include_adult: 'false',
            page: String(pageParam),
            ...tvUpcomingGenres,
          },
          media: 'tv' as const,
          reason: 'Upcoming series',
          kind: 'upcoming' as const,
        });
      }
      // Share raw pages across filters in memory. Only the combined query goes to disk.
      return loadSources(sources, (endpoint, params) => client.fetchQuery({
        queryKey: ['watchlist', 'discovery', 'upcoming-page', endpoint, params],
        queryFn: () => request<TMDBSearchResponse>(endpoint, params),
        staleTime,
        gcTime: staleTime,
        retry: false,
      }));
    },
    getNextPageParam: (_lastPage, _pages, lastParam) => (
      lastParam < MAX_UPCOMING_PAGES ? lastParam + 1 : undefined
    ),
  });
}

type HistoryFilm = { id: number; tmdb_id: number | null; directors: string[] | null; top_cast: string[] | null };

export function historyFilmsQuery(isAdmin: boolean) {
  return queryOptions({
    queryKey: ['watchlist', 'discovery-history-films', isAdmin],
    staleTime: 60 * 60 * 1000,
    retry: false,
    queryFn: async (): Promise<HistoryFilm[]> => {
      const { data, error } = await selectAllPages((from, to) => supabase
        .from('movies')
        .select('id, tmdb_id, directors, top_cast, library_state', { count: 'exact' })
        .eq('watched', true)
        .order('id', { ascending: true })
        .range(from, to), (row) => String(row.id));
      if (error) throw new Error(error.message);
      return data
        .filter((row) => isAdmin || (row.library_state !== 'hidden' && row.library_state !== 'stopped'))
        .map((row) => ({ id: row.id, tmdb_id: row.tmdb_id, directors: row.directors, top_cast: row.top_cast }));
    },
  });
}

export function discoveryPeople(
  rows: HistoryFilm[], watchlist: WatchlistItem[], favourites: FavouriteItem[], week: number, upcoming: boolean,
) {
  if (rows.length === 0) return [];
  const ratingById = new Map<string, number | null>();
  for (const item of watchlist) {
    if (item.category === 'Movies') ratingById.set(item.id, item.personal_rating ?? null);
  }
  const favMovieIds = new Set(
    favourites.filter((f) => f.media_type === 'movie' && f.tmdb_id).map((f) => f.tmdb_id!),
  );
  const films = rows.map((row) => ({
    directors: row.directors,
    top_cast: row.top_cast,
    rating: ratingById.get(String(row.id)) ?? null,
    favourite: row.tmdb_id != null && favMovieIds.has(row.tmdb_id),
  }));
  return historyPeople(films, week, upcoming ? PEOPLE_PER_ROLE : 2)
    .filter((person) => !upcoming || person.loved);
}

// Two calls per person share the walk's budget. Only raw credits go to disk.
export function personCreditsQuery(person: HistoryPerson, start: string) {
  return queryOptions({
    queryKey: ['watchlist', 'discovery-person', 'v3', person.role, person.name],
    staleTime: 7 * 24 * 60 * 60 * 1000,
    retry: false,
    queryFn: async (): Promise<{ cast: PersonCreditEntry[]; crew: PersonCreditEntry[] }> => {
      const search = await request<{ results?: PersonSearchResult[] }>(
        'search/person', { query: person.name, include_adult: 'false' }, walkSlot,
      );
      const match = matchPerson(search.results ?? [], person);
      if (!match) return { cast: [], crew: [] };
      const credits = await request<{ cast?: PersonCreditEntry[]; crew?: PersonCreditEntry[] }>(
        `person/${match.id}/combined_credits`, {}, walkSlot,
      );
      // Keep widely-watched released films (for Likely seen) plus future or
      // undated announced films (for Upcoming's personalised radar).
      const keep = (entries?: PersonCreditEntry[]) =>
        (entries ?? []).filter((entry) => {
          if ((entry.media_type !== 'movie' && entry.media_type !== 'tv') || entry.adult) return false;
          const date = personCreditDate(entry);
          return (entry.media_type === 'movie' && (entry.vote_count ?? 0) >= MIN_CREDIT_VOTES) || !date || date > start;
        });
      return { cast: keep(credits.cast), crew: keep(credits.crew) };
    },
  });
}
