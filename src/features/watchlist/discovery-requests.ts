import { infiniteQueryOptions } from '@tanstack/react-query';
import type { LibraryType } from './library-state';
import type { TasteProfile, TasteProfiles } from './taste-profile';
import { loadSources } from './useDiscoveryPages';
import { supabase } from '@/integrations/supabase/client';
import { createCallPacer } from './call-pacer';
import { discoveryKey, SEEDS_PER_PAGE, upcomingGenreParams, type DiscoveryMedia, type DiscoverySeed, type DiscoverySource as Source } from './discovery';
import type { TMDBSearchResponse } from './tmdb-types';
import { detailRetry, detailRetryDelay } from './useTMDB';
import { wildcardQuery, type WildcardQuery } from './wildcards';

/**
 * Discover's own share of tmdb-proxy's per-minute allowance. Everything Discover
 * fetches by itself waits its turn here; the rest of the minute stays free for
 * the owner's adds, "Seen it" and searches, which do not.
 */
const DISCOVER_CALLS_PER_MINUTE = 42;
/**
 * How those are shared. Each share is a ceiling, so neither can take the
 * other's last places: pages keep at least 16 a minute (the most the first
 * page in All can be, so it goes at once even while the walk is running), and
 * the walk keeps at least 6 a minute. When the walk is cached or idle, pages
 * borrow the rest up to 36 a minute so "Show more" and "Skip these" do not
 * sleep a full minute right after the first load.
 */
const PAGE_CALLS_PER_MINUTE = 36;
/** Also carries Likely seen's people lookups: up to 16 calls, two a person. */
const WALK_CALLS_PER_MINUTE = 26;
const discoverSlot = createCallPacer(DISCOVER_CALLS_PER_MINUTE, 60_000);
const pageSlot = () => discoverSlot({ kind: 'page', limit: PAGE_CALLS_PER_MINUTE });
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
  const wildcard = wildcardQuery(taste, media, page, week);
  return [...seedSources(seeds, page, media), ...(wildcard ? [wildcardSource(wildcard, media)] : [])];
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
  const movieUpcomingGenres = upcomingGenreParams(taste.movie);
  const tvUpcomingGenres = upcomingGenreParams(taste.tv);
  const upcomingGenreKey = `${movieUpcomingGenres.with_genres ?? ''}/${movieUpcomingGenres.without_genres ?? ''}|${tvUpcomingGenres.with_genres ?? ''}/${tvUpcomingGenres.without_genres ?? ''}`;
  return infiniteQueryOptions({
    queryKey: ['watchlist', 'discovery', 'upcoming', type, start, upcomingGenreKey],
    staleTime: 60 * 60 * 1000,
    retry: false,
    initialPageParam: 1,
    queryFn: ({ pageParam }) => {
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
      return loadSources(sources, request);
    },
    getNextPageParam: (_lastPage, _pages, lastParam) => (
      lastParam < MAX_UPCOMING_PAGES ? lastParam + 1 : undefined
    ),
  });
}
