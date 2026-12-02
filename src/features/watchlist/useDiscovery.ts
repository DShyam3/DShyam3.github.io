import { useEffect, useMemo, useRef, useState } from 'react';
import { keepPreviousData, useInfiniteQuery, useQueries, useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useWatchlist } from './useWatchlist';
import {
  SEEDS_PER_PAGE,
  admitWildcards,
  curateDiscovery,
  discoveryDate,
  discoveryKey,
  discoverySeeds,
  filmGroupsNeeded,
  franchiseUpcomingItems,
  interleaveFreshBySeed,
  interleaveUpcoming,
  keepFirstSeenOrder,
  knownDiscoveryKeys,
  LIKELY_SEEN_POOL_PAGES,
  likelySeenConsensus,
  likelySeenLanguage,
  likelySeenPoolPageItems,
  likelySeenPoolSources,
  likelySeenStillPaging,
  takeTurns,
  weekIndex,
  type DiscoveryItem,
  type DiscoveryMedia,
  type DiscoverySeed,
  type DiscoverySource,
  type LikelySeenLanguages,
} from './discovery';
import {
  buildOrderView,
  collectionPartsToEntries,
  collectionsFromLibrary,
  collectionsInsideUniverses,
  filmUniversesFromMembers,
  hasWatchGap,
  unseenFilmCount,
  libraryLookup,
  compareLastTouched,
  lastTouched,
  orderByLastTouched,
  type LastTouched,
  tvFranchisesFromLinks,
  type OrderEntryInput,
  type OrderView,
  type UniverseLibraryFilm,
} from './franchise';
import { POSTER_BASE } from './components/franchise/EntryList';
import { createCallPacer } from './call-pacer';
import { fetchCachedCollections } from './collection-parts-query';
import { yearOf, type DismissSource } from './discovery-answers';
import { detailRetry, detailRetryDelay, isNotFound, useTMDB } from './useTMDB';
import { useDismissedSuggestions, type AnswerTarget } from './useDismissedSuggestions';
import { visibleLibraryFor, type LibraryType } from './library-state';
import { tvSeedIdsOf } from './wikidata-cache-query';
import { useNotSeen } from './useNotSeen';
import {
  buildTasteProfiles,
  tasteScore,
  tasteSummary,
  tasteTitles,
  type TasteProfile,
} from './taste-profile';
import { languageDisplayName } from './language-groups';
import {
  MIN_CREDIT_VOTES,
  historyPeople,
  matchPerson,
  personHistoryItems,
  type PersonCreditEntry,
  type PersonSearchResult,
  type WatchedFilmCredits,
} from './history-sources';
import { selectAllPages } from '@/integrations/supabase/select-all-pages';
import { wildcardQuery, type WildcardQuery } from './wildcards';
import type { TMDBCollection, TMDBSearchResponse } from './tmdb-types';

/** TMDB stops paging at 500; the filler never needs to go that far. */
const MAX_PAGES = 200;

/**
 * Discover's own share of tmdb-proxy's 60 calls a minute. Everything Discover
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
const walkSlot = () => discoverSlot({ kind: 'walk', limit: WALK_CALLS_PER_MINUTE });

/**
 * One tmdb-proxy call for a section's page, paced by `pageSlot`. A 429 (from
 * calls outside the pacer) waits and tries again: 5s, 20s, 40s, together
 * longer than the proxy's one-minute window.
 */
async function request<T = TMDBSearchResponse>(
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

type Source = DiscoverySource;

interface Loaded { items: DiscoveryItem[]; failed: boolean }

/**
 * A page of suggestions, and the seed list and taste profile every later
 * page uses: fixed with the first page, they travel with the pages, so
 * leaving Discover and coming back cannot re-pick tiles already shown.
 */
interface SuggestionPage extends Loaded { seeds: DiscoverySeed[]; taste: TasteProfile }
interface PageParam { page: number; seeds: DiscoverySeed[] | null; taste: TasteProfile | null }
/** A Likely seen pool page, with the languages fixed by its first page. */
interface PoolPage extends Loaded { languages: LikelySeenLanguages }
interface PoolParam { index: number; languages: LikelySeenLanguages | null }

async function load(sources: Source[]): Promise<Loaded> {
  const results = await Promise.allSettled(sources.map(async (source) => {
    const data = await request(source.endpoint, source.params);
    return (data.results ?? [])
      .filter((row) => !(row as { adult?: boolean }).adult)
      .map((row): DiscoveryItem => ({
        ...row,
        media: source.media,
        reason: source.reason,
        kind: source.kind,
        seedKey: source.seedKey,
        shortReason: source.shortReason,
        ...(source.wildcard ? { wildcard: true } : {}),
      }));
  }));
  if (results.length > 0 && results.every((result) => result.status === 'rejected')) {
    throw new Error('Failed to load suggestions');
  }
  return {
    items: results.flatMap((result) => (result.status === 'fulfilled' ? result.value : [])),
    failed: results.some((result) => result.status === 'rejected'),
  };
}

interface PagedSource {
  isFetching: boolean;
  isError: boolean;
  hasNextPage: boolean;
  data?: { pages: unknown[] };
  refetch: () => Promise<unknown>;
  fetchNextPage: () => Promise<unknown>;
}

/**
 * The next page of one source. One that failed with pages already loaded asks
 * for the next page again; a refetch would re-read every loaded page.
 */
function loadNext(q: PagedSource) {
  if (q.isFetching) return;
  if (q.isError && !q.data?.pages.length) void q.refetch();
  else if (q.hasNextPage) void q.fetchNextPage();
}

/**
 * One page of suggestions for one media type (`movie` or `tv`). Pages walk
 * that media type's seed list four at a time; once it runs out, they continue
 * with TMDB's most-voted titles of that media type, page by page. A page
 * also asks for its wildcards while a genre outside the usual has yet to have
 * its turn this visit (`wildcardQuery`).
 */
function sourcesForMediaPage(seeds: DiscoverySeed[], page: number, media: DiscoveryMedia, wildcard: WildcardQuery | null): Source[] {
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

function seedSources(seeds: DiscoverySeed[], page: number, media: DiscoveryMedia): Source[] {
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

export interface DiscoveryFranchiseGroup {
  key: string;
  name: string;
  kind: 'collection' | 'tv-spinoff' | 'universe';
  media: DiscoveryMedia;
  view: OrderView;
  missingCount: number;
  hasGap: boolean;
  /** When the owner last touched a library title in it; see `lastTouched`. */
  touched: LastTouched;
}

// How much each section fetches by itself. All of it goes through
// `discoverSlot`, so however much there is, it arrives at no more than
// DISCOVER_CALLS_PER_MINUTE:
// - HAVE YOU ALREADY WATCHED? walks the library's film collections in a fixed
//   order, most recently touched first, a batch at a time, until it has
//   enough with something unanswered; Show more asks for six more. It takes
//   up to WALK_CALLS_PER_MINUTE, never fewer than 6. A collection
//   is kept for a day, so the walk is paid for once a day (about 200 calls
//   at most); a fresh cached one skips the queue.
// - Every other section's pages share PAGE_CALLS_PER_MINUTE, never fewer
//   than 16, so the sections' first pages (up to 16 calls in All, two of
//   them YOU MIGHT LIKE's wildcards and up to four Likely seen's) go at once
//   and subsequent clicks borrow unused walk budget up to 36 a minute.
// - COMING SOON pages until its grid is full, at most 10 pages (20 calls).
// - YOU MIGHT LIKE and Likely seen page until full, at most 6 and 5 pages
//   automatically per visit; Show more is the owner's own call. An empty
//   Likely seen on screen pages on until its pool's LIKELY_SEEN_POOL_PAGES
//   run out (likelySeenStillPaging). A Likely seen page is two calls, up to
//   four for its first
//   LIKELY_SEEN_LANGUAGE_PAGES (likelySeenPoolSources).
const COLLECTIONS_PER_BATCH = 12;
const FRANCHISES_PER_STEP = 6;
const MAX_UPCOMING_PAGES = 10;
const TARGET_UPCOMING = 12;
const TARGET_RECOMMENDATIONS = 12;
const TARGET_LIKELY_SEEN = 12;
const AUTO_PAGE_CAP = 6;
const AUTO_EMPTY_ROUNDS = 2;
const AUTO_LIKELY_SEEN_PAGES = 5;
/**
 * Pages a "None of these" may still ask for once the automatic ones are
 * spent. With a large library a whole page of widely watched titles can
 * curate down to nothing, so one page per click often showed none.
 */
const LIKELY_SEEN_PAGES_PER_ANSWER = 3;
/** How well a suggestion fits a taste profile (taste-profile.ts). */
const fitFor = (profile: TasteProfile) => (item: DiscoveryItem) => tasteScore(profile, {
  genre_ids: item.genre_ids,
  year: yearOf(discoveryDate(item)),
  original_language: item.original_language,
});

/** How long Likely seen waits for people lookups once its other sources are in. */
const PEOPLE_WAIT_MS = 8_000;

/** `likelySeenOnScreen`: whether Likely seen is shown, so an empty grid may page on. */
export function useDiscovery(type: LibraryType, likelySeenOnScreen = true) {
  const { watchlist, favourites, loading, ratingsStatus } = useWatchlist();
  const { getCollection, getTvSpinoffs, getFilmUniverses } = useTMDB();
  const { isAdmin } = useAuth();
  const { answers, answersSettled, notInterested, hiddenFromSuggestions, dismissMany, resetDismissed, resettable, ownerSynced } = useDismissedSuggestions();
  const { notSeen, settled: notSeenSettled, markNotSeen, markManyNotSeen, unmarkNotSeen, resetNotSeen, resettable: notSeenResettable, ownerSynced: notSeenSynced } = useNotSeen();
  // Both answer lists are read each visit (never kept on disk), so until they
  // are in, every list they filter would show titles already answered and
  // then drop them. Sections hold their tiles back until then.
  const answersReady = answersSettled && notSeenSettled;
  const [collectionLimit, setCollectionLimit] = useState(COLLECTIONS_PER_BATCH);
  const [franchiseTarget, setFranchiseTarget] = useState(FRANCHISES_PER_STEP);
  const today = new Date();
  const week = weekIndex(today);

  // Seeds are read at fetch time rather than keyed on: adding a suggestion
  // changes the library, and must not throw the pages already loaded away.
  // Ranking walks the whole library, so only when its inputs change.
  // Built separately for films and series so All, Films and Series read from
  // the exact same movie and TV caches: every film shown in All is in Films,
  // and every series shown in All is in Series.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `week` stands in for `today`.
  const movieSeeds = useMemo(() => discoverySeeds(watchlist, favourites, today, 'movie'), [watchlist, favourites, week]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `week` stands in for `today`.
  const tvSeeds = useMemo(() => discoverySeeds(watchlist, favourites, today, 'tv'), [watchlist, favourites, week]);
  // The taste profiles (taste-profile.ts), read when a first page loads and
  // carried with the pages like the seeds. A visitor's comes from the titles
  // they can see.
  const liveTaste = useMemo(
    () => buildTasteProfiles(tasteTitles(watchlist, favourites, answers, isAdmin, today)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `week` stands in for `today`.
    [watchlist, favourites, isAdmin, answers, week],
  );
  const movieSeedsRef = useRef(movieSeeds);
  const tvSeedsRef = useRef(tvSeeds);
  const liveTasteRef = useRef(liveTaste);
  // Declared before the query, so the first fetch already sees these seeds.
  useEffect(() => {
    movieSeedsRef.current = movieSeeds;
    tvSeedsRef.current = tvSeeds;
    liveTasteRef.current = liveTaste;
  }, [movieSeeds, tvSeeds, liveTaste]);

  // The seed list is fixed when the first page loads and travels with the
  // pages, so it survives the cache: adding or "Seen it"-ing a title
  // reorders the seeds, and paging must not repeat or skip one -- also after
  // leaving Discover and coming back, or switching type and back.
  const movieRecommendations = useInfiniteQuery({
    // isAdmin in the key: pages seeded as a visitor (no scores) must not be
    // what the owner gets after signing in.
    queryKey: ['watchlist', 'discovery', 'recommendations', 'movie', week, isAdmin],
    // Ratings decide the first seeds (8 and up lead, under 6 never seed), and
    // ratings and answers both shape the taste the pages keep, so the first
    // page waits for them rather than freezing without them.
    enabled: !loading && ratingsStatus !== 'loading' && answersSettled && type !== 'tv',
    staleTime: 60 * 60 * 1000,
    retry: false,
    initialPageParam: { page: 0, seeds: null, taste: null } as PageParam,
    queryFn: async ({ pageParam }): Promise<SuggestionPage> => {
      const pageSeeds = pageParam.seeds ?? movieSeedsRef.current;
      const pageTaste = pageParam.taste ?? liveTasteRef.current.movie;
      const loaded = await load(sourcesForMediaPage(pageSeeds, pageParam.page, 'movie', wildcardQuery(pageTaste, 'movie', pageParam.page, week)));
      return { ...loaded, seeds: pageSeeds, taste: pageTaste };
    },
    getNextPageParam: (lastPage, _pages, lastParam): PageParam | undefined => (
      lastParam.page + 1 < MAX_PAGES ? { page: lastParam.page + 1, seeds: lastPage.seeds, taste: lastPage.taste } : undefined
    ),
  });

  const tvRecommendations = useInfiniteQuery({
    queryKey: ['watchlist', 'discovery', 'recommendations', 'tv', week, isAdmin],
    enabled: !loading && ratingsStatus !== 'loading' && answersSettled && type !== 'movie',
    staleTime: 60 * 60 * 1000,
    retry: false,
    initialPageParam: { page: 0, seeds: null, taste: null } as PageParam,
    queryFn: async ({ pageParam }): Promise<SuggestionPage> => {
      const pageSeeds = pageParam.seeds ?? tvSeedsRef.current;
      const pageTaste = pageParam.taste ?? liveTasteRef.current.tv;
      const loaded = await load(sourcesForMediaPage(pageSeeds, pageParam.page, 'tv', wildcardQuery(pageTaste, 'tv', pageParam.page, week)));
      return { ...loaded, seeds: pageSeeds, taste: pageTaste };
    },
    getNextPageParam: (lastPage, _pages, lastParam): PageParam | undefined => (
      lastParam.page + 1 < MAX_PAGES ? { page: lastParam.page + 1, seeds: lastPage.seeds, taste: lastPage.taste } : undefined
    ),
  });

  const start = today.toLocaleDateString('en-CA');
  const endDate = new Date(today); endDate.setDate(endDate.getDate() + 180);
  const end = endDate.toLocaleDateString('en-CA');
  const upcoming = useInfiniteQuery({
    queryKey: ['watchlist', 'discovery', 'upcoming', start],
    enabled: !loading,
    staleTime: 60 * 60 * 1000,
    retry: false,
    initialPageParam: 1,
    queryFn: ({ pageParam }) => load([
      { endpoint: 'discover/movie', params: { region: 'GB', 'release_date.gte': start, 'release_date.lte': end, with_release_type: '3', sort_by: 'popularity.desc', include_adult: 'false', page: String(pageParam) }, media: 'movie' as const, reason: 'In UK cinemas soon', kind: 'upcoming' as const },
      { endpoint: 'discover/tv', params: { 'first_air_date.gte': start, 'first_air_date.lte': end, sort_by: 'popularity.desc', include_adult: 'false', page: String(pageParam) }, media: 'tv' as const, reason: 'New series', kind: 'upcoming' as const },
    ]),
    getNextPageParam: (_lastPage, _pages, lastParam) => (
      lastParam < MAX_UPCOMING_PAGES ? lastParam + 1 : undefined
    ),
  });

  // Known titles leave before each seed is capped at four (see
  // `interleaveFreshBySeed`). Dismissing a tile lets that seed's next title
  // in at the end of its turns.
  const knownKeys = useMemo(
    () => knownDiscoveryKeys(watchlist, favourites, hiddenFromSuggestions),
    [watchlist, favourites, hiddenFromSuggestions],
  );
  const recommendationItems = useMemo(() => {
    // Each seed offers its best fits first, by the profile its page was
    // picked with: films by the film profile, series by the series one.
    // A page without a profile (never from a fetch, but cheap to survive)
    // keeps TMDB's order.
    const fresh = (page: SuggestionPage) => interleaveFreshBySeed(page.items, knownKeys, page.taste ? fitFor(page.taste) : undefined);
    const moviePages = movieRecommendations.data?.pages ?? [];
    const tvPages = tvRecommendations.data?.pages ?? [];
    if (type === 'movie') return moviePages.flatMap(fresh);
    if (type === 'tv') return tvPages.flatMap(fresh);
    const pageCount = Math.max(moviePages.length, tvPages.length);
    const interleaved: DiscoveryItem[] = [];
    for (let i = 0; i < pageCount; i += 1) {
      const m = moviePages[i] ? fresh(moviePages[i]) : [];
      const t = tvPages[i] ? fresh(tvPages[i]) : [];
      interleaved.push(...interleaveUpcoming([...m, ...t]));
    }
    return interleaved;
  }, [type, movieRecommendations.data, tvRecommendations.data, knownKeys]);
  // The profiles the shown pages were picked with, in words.
  const movieTaste = movieRecommendations.data?.pages[0]?.taste;
  const tvTaste = tvRecommendations.data?.pages[0]?.taste;
  const tasteWords = useMemo(() => ({
    movie: movieTaste ? tasteSummary(movieTaste, languageDisplayName) : null,
    tv: tvTaste ? tasteSummary(tvTaste, languageDisplayName) : null,
  }), [movieTaste, tvTaste]);
  // The same pages for Likely seen, with skipped titles kept in: it asks
  // whether you have seen a title, which a skip in YOU MIGHT LIKE does not
  // answer. Capped per seed as above, so only the filter differs.
  const likelySeenKnownKeys = useMemo(
    () => knownDiscoveryKeys(watchlist, favourites, notInterested),
    [watchlist, favourites, notInterested],
  );
  const likelySeenRecommendationItems = useMemo(() => [
    ...(type === 'tv' ? [] : movieRecommendations.data?.pages ?? []),
    ...(type === 'movie' ? [] : tvRecommendations.data?.pages ?? []),
  ].flatMap((page) => interleaveFreshBySeed(page.items, likelySeenKnownKeys)), [type, movieRecommendations.data, tvRecommendations.data, likelySeenKnownKeys]);

  const upcomingItems = useMemo(() => {
    const pages = upcoming.data?.pages ?? [];
    const items = pages.flatMap((page) => (type === 'all' ? interleaveUpcoming(page.items) : page.items));
    return items.filter((item) => type === 'all' || item.media === type);
  }, [upcoming.data?.pages, type]);

  // Rotating pool of widely-watched released titles so "Have you already
  // watched?" always has familiar films and series to log or dismiss.
  // The language other than English the taste profile leans to, films and
  // series apart: the library's, less what was turned down, so Not
  // interested on a language's titles switches its pool off. Like YOU MIGHT
  // LIKE's seeds, it is fixed when the first page loads and travels with the
  // pages, so an answer, a rating or a Seen it cannot start the pool over.
  const likelySeenLanguages = useMemo((): LikelySeenLanguages => ({
    movie: likelySeenLanguage(liveTaste.movie.language),
    tv: likelySeenLanguage(liveTaste.tv.language),
  }), [liveTaste]);
  const likelySeenLanguagesRef = useRef(likelySeenLanguages);
  // Declared before the query, so the first fetch already sees them.
  useEffect(() => {
    likelySeenLanguagesRef.current = likelySeenLanguages;
  }, [likelySeenLanguages]);
  const likelySeenPool = useInfiniteQuery({
    queryKey: ['watchlist', 'discovery', 'likely-seen-pool', week],
    // Ratings and answers weigh the language, so the first page waits for
    // them, as YOU MIGHT LIKE's does.
    enabled: !loading && ratingsStatus !== 'loading' && answersSettled,
    // Never refetched in place: a refetch would read the languages afresh
    // and swap tiles already on screen. The week in the key moves it on.
    staleTime: Infinity,
    retry: false,
    initialPageParam: { index: 0, languages: null } as PoolParam,
    queryFn: async ({ pageParam }): Promise<PoolPage> => {
      const languages = pageParam.languages ?? likelySeenLanguagesRef.current;
      const loaded = await load(likelySeenPoolSources(pageParam.index, week, start, languages));
      return { ...loaded, languages };
    },
    getNextPageParam: (lastPage, _pages, lastParam): PoolParam | undefined => (
      lastParam.index + 1 < LIKELY_SEEN_POOL_PAGES ? { index: lastParam.index + 1, languages: lastPage.languages } : undefined
    ),
  });

  const likelySeenPoolItems = useMemo(
    () => (likelySeenPool.data?.pages ?? []).flatMap((page) => likelySeenPoolPageItems(page.items, type)),
    [likelySeenPool.data?.pages, type],
  );

  // --- "Have you already watched?" grouped franchises & spin-offs ----------
  // A visitor's cards read only what a visitor's seeds do: a hidden or
  // stopped title is neither a seed nor shown as in the library, so a card
  // never reveals it (its tick, its count, its details).
  const visibleLibrary = useMemo(() => visibleLibraryFor(watchlist, isAdmin), [watchlist, isAdmin]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `week` stands in for `today`.
  const lookup = useMemo(() => libraryLookup(visibleLibrary, today), [visibleLibrary, week]);

  // Fetched in this order, a batch at a time, so the collection touched most
  // recently (added to, watched from, re-filed) is looked up first. Never by
  // release date: `created_at` on a library item is its release date.
  const libraryCollections = useMemo(() => {
    return collectionsFromLibrary(
      visibleLibrary.flatMap((item) =>
        item.category === 'Movies' && item.collection_id != null
          ? [{
              id: item.id,
              tmdbId: item.tmdb_id ?? null,
              title: item.title,
              watched: !!item.watched,
              releaseDate: item.release_date ?? null,
              poster: item.image_url ?? null,
              collectionId: item.collection_id,
              collectionName: item.collection_name ?? null,
              lastActivityAt: item.last_activity_at ?? null,
            }]
          : [],
      ),
    )
      .map((collection) => ({ ...collection, touched: lastTouched(collection.films) }))
      .sort((a, b) => compareLastTouched(a.touched, b.touched) || a.name.localeCompare(b.name));
  }, [visibleLibrary]);

  const activeCollectionIds = useMemo(
    () => libraryCollections.slice(0, collectionLimit).map((c) => c.collectionId),
    [libraryCollections, collectionLimit],
  );

  // The nightly parts cache answers most collections in one read, before the
  // walk starts; a failed read leaves every collection to tmdb-proxy.
  const cachedCollections = useQuery({
    queryKey: ['watchlist', 'collection-parts'],
    enabled: !loading && type !== 'tv' && libraryCollections.length > 0,
    staleTime: 60 * 60 * 1000,
    retry: false,
    queryFn: fetchCachedCollections,
  });
  // Read, or failed and not being read again: a failed read retried on a
  // later visit must not send the walk to tmdb-proxy while it is in flight.
  const cachedCollectionsRead =
    cachedCollections.data !== undefined || (cachedCollections.isError && !cachedCollections.isFetching);

  // `getCollection` caches under `['watchlist', 'tmdb-collection', id]`;
  // using a distinct outer key avoids React Query's same-key fetchQuery deadlock.
  const collectionQueries = useQueries({
    queries: activeCollectionIds.map((collectionId) => ({
      queryKey: ['watchlist', 'discovery-collection', collectionId] as const,
      enabled: !loading && type !== 'tv' && cachedCollectionsRead,
      staleTime: 24 * 60 * 60 * 1000,
      retry: false,
      // A failure is thrown, so it is retried on the next visit instead of
      // cached as empty. A collection TMDB no longer has (removed or merged)
      // is not a failure: it has no parts, so it makes no card.
      queryFn: async (): Promise<TMDBCollection> => {
        const cached = cachedCollections.data?.get(collectionId);
        if (cached) return cached;
        try {
          // Paced per network attempt, so a collection cached and still
          // fresh costs nothing and a stale one waits its turn.
          const collection = await getCollection(collectionId, { throwOnError: true, beforeFetch: walkSlot });
          if (!collection) throw new Error('Collection unavailable');
          return collection;
        } catch (error) {
          if (isNotFound(error)) return { id: collectionId, parts: [] };
          throw error;
        }
      },
    })),
  });
  const expandedCollectionsData = useMemo(
    () =>
      activeCollectionIds.flatMap((collectionId, idx) => {
        const data = collectionQueries[idx]?.data;
        if (!data) return [];
        return [{ collectionId, entries: collectionPartsToEntries(data.parts ?? [], POSTER_BASE, lookup.movies) }];
      }),
    [activeCollectionIds, collectionQueries, lookup.movies],
  );
  const collectionsPending = activeCollectionIds.length > 0 && collectionQueries.some((q) => q.isPending);

  // Shared universes (the MCU) span several collections, so the collection
  // lookups above cannot see them. One call, whatever the library holds: the
  // proxy names the universes, and the library decides which are started.
  const universeLibrary = useMemo(() => {
    const films = new Map<number, UniverseLibraryFilm>();
    for (const item of visibleLibrary) {
      if (item.category !== 'Movies' || item.tmdb_id == null) continue;
      films.set(item.tmdb_id, {
        id: item.id,
        title: item.title,
        releaseDate: item.release_date ?? null,
        poster: item.image_url ?? null,
        lastActivityAt: item.last_activity_at ?? null,
        franchise: item.franchise ?? null,
      });
    }
    return films;
  }, [visibleLibrary]);
  const filmUniverses = useQuery({
    queryKey: ['watchlist', 'film-universes'],
    enabled: !loading && type !== 'tv' && universeLibrary.size > 0,
    staleTime: 24 * 60 * 60 * 1000,
    retry: false,
    // Thrown on failure, as for spin-offs: persisted, and a failed lookup
    // must not be kept for a day as "no universes".
    queryFn: () => getFilmUniverses({ throwOnError: true }),
  });
  const filmUniverseSummaries = useMemo(
    () => filmUniversesFromMembers(filmUniverses.data ?? [], universeLibrary, POSTER_BASE),
    [filmUniverses.data, universeLibrary],
  );
  const universesPending = type !== 'tv' && universeLibrary.size > 0 && filmUniverses.isPending;

  const tvSeedIds = useMemo(() => tvSeedIdsOf(visibleLibrary), [visibleLibrary]);
  const tvSpinoffs = useQuery({
    queryKey: ['watchlist', 'tv-spinoffs', 'v3', tvSeedIds],
    enabled: !loading && type !== 'movie' && tvSeedIds.length > 0,
    staleTime: 24 * 60 * 60 * 1000,
    retry: false,
    placeholderData: keepPreviousData,
    // Thrown on failure: this key is persisted, and a failed lookup must not
    // be kept for a day as "no spin-offs".
    queryFn: () => getTvSpinoffs(tvSeedIds, { throwOnError: true }),
  });
  const tvFranchiseSummaries = useMemo(
    () => tvFranchisesFromLinks(tvSpinoffs.data ?? [], visibleLibrary, POSTER_BASE),
    [tvSpinoffs.data, visibleLibrary],
  );

  const filterDismissedEntries = (entries: OrderEntryInput[]) =>
    entries.filter((entry) => {
      const inLibrary = entry.mediaType === 'movie' ? lookup.movies.has(entry.tmdbId) : lookup.shows.has(entry.tmdbId);
      return inLibrary || !notInterested.has(entry.key);
    });

  // A franchise is two or more titles, and it shows once one of them is in
  // the library and another is not, or, for the owner, who can answer it, in
  // a franchise already started (`franchiseStarted`), a released film in it
  // is in the library but not yet watched, stopped or answered Not seen: one
  // they may have seen and not logged.
  const franchiseGroups = useMemo((): DiscoveryFranchiseGroup[] => {
    const groups: DiscoveryFranchiseGroup[] = [];
    if (type !== 'tv') {
      const byId = new Map(libraryCollections.map((c) => [c.collectionId, c]));
      // A collection wholly inside a universe is shown as part of it.
      const insideUniverse = collectionsInsideUniverses(expandedCollectionsData, filmUniverseSummaries);
      for (const universe of filmUniverseSummaries) {
        const view = buildOrderView(filterDismissedEntries(universe.entries), lookup);
        const missingCount = view.total - view.inLibrary;
        if (view.total >= 2 && (missingCount > 0 || (isAdmin && unseenFilmCount(view, start, notSeen) > 0))) {
          groups.push({
            key: `universe:${universe.id}`,
            name: universe.name,
            kind: 'universe',
            media: 'movie',
            view,
            missingCount,
            hasGap: hasWatchGap(view),
            touched: universe.touched,
          });
        }
      }
      for (const item of expandedCollectionsData) {
        if (insideUniverse.has(item.collectionId)) continue;
        const filtered = filterDismissedEntries(item.entries);
        const view = buildOrderView(filtered, lookup);
        const missingCount = view.total - view.inLibrary;
        if (view.total >= 2 && (missingCount > 0 || (isAdmin && unseenFilmCount(view, start, notSeen) > 0))) {
          groups.push({
            key: `collection:${item.collectionId}`,
            name: byId.get(item.collectionId)?.name ?? `Collection ${item.collectionId}`,
            kind: 'collection',
            media: 'movie',
            view,
            missingCount,
            hasGap: hasWatchGap(view),
            touched: byId.get(item.collectionId)?.touched ?? { at: -1, id: -1 },
          });
        }
      }
    }
    if (type !== 'movie') {
      for (const tvGroup of tvFranchiseSummaries) {
        const filtered = filterDismissedEntries(tvGroup.entries);
        const view = buildOrderView(filtered, lookup);
        const missingCount = view.total - view.inLibrary;
        if (view.total >= 2 && (missingCount > 0 || (isAdmin && unseenFilmCount(view, start, notSeen) > 0))) {
          groups.push({
            key: `spinoff:${tvGroup.key}`,
            name: tvGroup.name,
            kind: 'tv-spinoff',
            media: 'tv',
            view,
            missingCount,
            hasGap: hasWatchGap(view),
            touched: lastTouched(view.entries.flatMap((entry) => {
              if (!entry.libraryId) return [];
              const row = entry.mediaType === 'movie' ? lookup.movies.get(entry.tmdbId) : lookup.shows.get(entry.tmdbId);
              return [{ id: entry.libraryId, lastActivityAt: row?.lastActivityAt }];
            })),
          });
        }
      }
    }
    return orderByLastTouched(groups);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `notInterested` is read through filterDismissedEntries.
  }, [type, libraryCollections, expandedCollectionsData, filmUniverseSummaries, tvFranchiseSummaries, lookup, notInterested, start, isAdmin, notSeen]);

  const franchiseEntryKeys = useMemo(
    () => new Set(franchiseGroups.flatMap((g) => g.view.entries.map((e) => e.key))),
    [franchiseGroups],
  );

  // Likely seen: films by the people you watch most, multi-seed consensus,
  // and a weekly-rotating pool of widely-watched released titles, taking
  // turns, so HAVE YOU ALREADY WATCHED? always has familiar titles to log or
  // answer; excluded from YOU MIGHT LIKE. Nothing shows until every source
  // has answered, and from then on a title already on screen never moves;
  // new ones join the end.
  const recommendationsSettled =
    (type === 'tv' || !movieRecommendations.isPending) && (type === 'movie' || !tvRecommendations.isPending);

  // From the whole history: the directors and leads of the films most
  // watched, and their best-known other films (see history-sources.ts).
  // Credits are not in the library list, so one read fetches them; a
  // visitor's read skips hidden and stopped titles, as their seeds do.
  const historyFilms = useQuery({
    queryKey: ['watchlist', 'discovery-history-films', isAdmin],
    enabled: !loading && type !== 'tv',
    staleTime: 60 * 60 * 1000,
    retry: false,
    queryFn: async (): Promise<WatchedFilmCredits[]> => {
      const { data, error } = await selectAllPages((from, to) => supabase
        .from('movies')
        .select('id, directors, top_cast, library_state', { count: 'exact' })
        .eq('watched', true)
        .order('id', { ascending: true })
        .range(from, to), (row) => String(row.id));
      if (error) throw new Error(error.message);
      return data
        .filter((row) => isAdmin || (row.library_state !== 'hidden' && row.library_state !== 'stopped'))
        .map((row) => ({ directors: row.directors, top_cast: row.top_cast }));
    },
  });
  const people = useMemo(
    () => (type === 'tv' ? [] : historyPeople(historyFilms.data ?? [], week)),
    [type, historyFilms.data, week],
  );
  // Two calls a person, on the walk's share: the walk reads its cache and
  // rarely calls TMDB, and these are background work like it. Fresh for a
  // week in an open tab, since a person's best-known films change slowly;
  // the browser's saved copy lasts a day (query-cache-persistence.ts).
  const personCredits = useQueries({
    queries: people.map((person) => ({
      queryKey: ['watchlist', 'discovery-person', person.role, person.name],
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
        // Only what could ever be shown, so the cache stays small.
        const notable = (entries?: PersonCreditEntry[]) =>
          (entries ?? []).filter((entry) => entry.media_type === 'movie' && (entry.vote_count ?? 0) >= MIN_CREDIT_VOTES);
        return { cast: notable(credits.cast), crew: notable(credits.crew) };
      },
    })),
  });
  // `personCredits` is a new array every render; this changes only when one
  // of its results does.
  const personCreditsVersion = personCredits.map((q) => q.dataUpdatedAt).join(',');
  const personItems = useMemo(
    () => takeTurns(people.map((person, i) => {
      const credits = personCredits[i]?.data;
      return credits ? personHistoryItems(person, credits, start) : [];
    })),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `personCreditsVersion` stands in for `personCredits`.
    [people, start, personCreditsVersion],
  );
  const peopleSettled = type === 'tv' || (!historyFilms.isPending && personCredits.every((q) => !q.isPending));

  // Likely seen, and YOU MIGHT LIKE with it, wait for every source, so no
  // tile moves, or moves between the two, as a late one arrives; a failed
  // source just adds nothing. People get `PEOPLE_WAIT_MS` past the others:
  // after that the grid opens without the ones not back, which join its end
  // when they are. Once open it stays open for this week, sign-in and tab.
  const sourcesSettled = recommendationsSettled && !likelySeenPool.isPending && notSeenSettled;
  const readyKey = `${week}:${isAdmin}:${type}`;
  const [peopleWaitOver, setPeopleWaitOver] = useState<string | null>(null);
  useEffect(() => {
    if (!sourcesSettled || peopleSettled) return;
    const timer = setTimeout(() => setPeopleWaitOver(readyKey), PEOPLE_WAIT_MS);
    return () => clearTimeout(timer);
  }, [sourcesSettled, peopleSettled, readyKey]);
  const openedFor = useRef<string | null>(null);
  if (sourcesSettled && (peopleSettled || peopleWaitOver === readyKey)) openedFor.current = readyKey;
  const likelySeenReady = openedFor.current === readyKey;
  const likelySeenHidden = useMemo(() => new Set([...notInterested, ...notSeen]), [notInterested, notSeen]);
  const likelySeenOrder = useRef(new Map<string, number>());
  const likelySeen = useMemo(() => {
    if (!likelySeenReady) return [];
    // The three sources take turns: films by people you watch, titles
    // recommended across several of yours, and widely watched ones.
    const curated = curateDiscovery(
      takeTurns([personItems, likelySeenConsensus(likelySeenRecommendationItems, today), likelySeenPoolItems]),
      watchlist,
      favourites,
      likelySeenHidden,
      franchiseEntryKeys,
    );
    const ordered = keepFirstSeenOrder(curated, (item) => discoveryKey(item.media, item.id), likelySeenOrder.current);
    return ordered.slice(0, TARGET_LIKELY_SEEN);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `week` stands in for `today`.
  }, [likelySeenReady, personItems, likelySeenRecommendationItems, likelySeenPoolItems, watchlist, favourites, likelySeenHidden, franchiseEntryKeys, week]);

  const alreadyWatchedKeys = useMemo(
    () => new Set([...franchiseEntryKeys, ...likelySeen.map((item) => discoveryKey(item.media, item.id))]),
    [franchiseEntryKeys, likelySeen],
  );

  // A tile passes itself, so its genres, language and year go with the answer.
  const dismiss = (target: AnswerTarget, source: DismissSource) => dismissMany([target], 'not_interested', source);
  // "Skip these" under YOU MIGHT LIKE: no to this page, for now.
  const skipMany = (items: ReadonlyArray<AnswerTarget>) => dismissMany(items, 'skip', 'you_might_like');

  const activeQueries = useMemo(
    () => (type === 'movie'
      ? [movieRecommendations]
      : type === 'tv'
        ? [tvRecommendations]
        : [movieRecommendations, tvRecommendations]),
    [type, movieRecommendations, tvRecommendations],
  );
  const isPending = activeQueries.every((q) => q.isPending);
  const isError = activeQueries.every((q) => q.isError);
  const partlyFailed = !isError && (
    activeQueries.some((q) => q.isError) ||
    activeQueries.some((q) => q.data?.pages.some((page) => page.failed) ?? false)
  );
  const hasMore = activeQueries.some((q) => q.hasNextPage);
  const loadingMore = activeQueries.some((q) => q.isFetchingNextPage);

  const cachedCollectionUpcoming = useQuery({
    queryKey: ['watchlist', 'collection-upcoming', start],
    enabled: !loading && type !== 'tv' && libraryCollections.length > 0,
    staleTime: 60 * 60 * 1000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('watchlist_collection_upcoming')
        .select('collection_id, tmdb_id, collection_name, title, release_date, poster_path')
        .gt('release_date', start)
        .order('release_date', { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });

  const upcomingFranchiseItems = useMemo(() => {
    const stripPosterBase = (poster: string | null) =>
      poster && poster.startsWith(POSTER_BASE) ? poster.slice(POSTER_BASE.length) : poster;
    const byId = new Map(libraryCollections.map((c) => [c.collectionId, c.name]));
    // Only include cached rows whose collection belongs to a visible film in
    // this viewer's library (so hidden/stopped collections never leak to visitors).
    const cachedByCollection = new Map<number, { name: string; entries: { mediaType: 'movie'; tmdbId: number; title: string; releaseDate: string; posterPath: string | null }[] }>();
    for (const row of cachedCollectionUpcoming.data ?? []) {
      const libraryName = byId.get(row.collection_id);
      if (!libraryName) continue;
      const group = cachedByCollection.get(row.collection_id) ?? {
        name: row.collection_name || libraryName,
        entries: [],
      };
      group.entries.push({
        mediaType: 'movie',
        tmdbId: row.tmdb_id,
        title: row.title,
        releaseDate: row.release_date,
        posterPath: row.poster_path,
      });
      cachedByCollection.set(row.collection_id, group);
    }
    const sources = [
      ...(type !== 'tv'
        ? expandedCollectionsData.map((item) => ({
            name: byId.get(item.collectionId) ?? 'your franchise',
            entries: item.entries.map((entry) => ({
              mediaType: entry.mediaType,
              tmdbId: entry.tmdbId,
              title: entry.title,
              releaseDate: entry.releaseDate,
              posterPath: stripPosterBase(entry.poster),
            })),
          }))
        : []),
      ...(type !== 'tv' ? [...cachedByCollection.values()] : []),
      ...(type !== 'movie'
        ? tvFranchiseSummaries.map((franchise) => ({
            name: franchise.name,
            entries: franchise.entries.map((entry) => ({
              mediaType: entry.mediaType,
              tmdbId: entry.tmdbId,
              title: entry.title,
              releaseDate: entry.releaseDate,
              posterPath: stripPosterBase(entry.poster),
            })),
          }))
        : []),
    ];
    return franchiseUpcomingItems(sources, start).filter(
      (item) => type === 'all' || item.media === type,
    );
  }, [type, libraryCollections, cachedCollectionUpcoming.data, expandedCollectionsData, tvFranchiseSummaries, start]);

  const recommendationsOrderByType = useRef<Record<LibraryType, Map<string, number>>>({
    all: new Map(),
    movie: new Map(),
    tv: new Map(),
  });
  const recommendations = useMemo(() => {
    const keyOf = (item: DiscoveryItem) => discoveryKey(item.media, item.id);
    const seen = recommendationsOrderByType.current[type];
    const curated = curateDiscovery(recommendationItems, watchlist, favourites, hiddenFromSuggestions, alreadyWatchedKeys);
    return keepFirstSeenOrder(admitWildcards(curated, keyOf, seen), keyOf, seen);
  }, [recommendationItems, watchlist, favourites, hiddenFromSuggestions, alreadyWatchedKeys, type]);
  const upcomingCurated = useMemo(
    () => curateDiscovery([...upcomingFranchiseItems, ...upcomingItems], watchlist, favourites, hiddenFromSuggestions),
    [upcomingFranchiseItems, upcomingItems, watchlist, favourites, hiddenFromSuggestions],
  );

  // The walk stops when the latest batch failed whole, even after waiting out
  // 429s: earlier successes must not let it run on through the library.
  const latestBatch = collectionQueries.slice(-COLLECTIONS_PER_BATCH);
  const latestBatchFailed = latestBatch.length > 0 && !collectionsPending && latestBatch.every((q) => q.isError);
  const hasMoreCollections = type !== 'tv' && collectionLimit < libraryCollections.length;
  const collectionsChecked = collectionQueries.filter((q) => !q.isPending).length;
  const filmGroupCount = franchiseGroups.filter((group) => group.kind !== 'tv-spinoff').length;
  const filmGroupsWanted = filmGroupsNeeded(type, franchiseTarget, franchiseGroups.length - filmGroupCount);

  // Automatic pages of suggestions, counted once per visit to Discover and
  // never re-armed (not by a target being met, a type switch or a click).
  const autoLikelySeenRef = useRef(0);
  const autoRecPagesRef = useRef(0);
  // Rounds in a row that added nothing: with almost everything known, more
  // pages are calls the walk could have had.
  const autoRecEmptyRef = useRef<Record<LibraryType, { rounds: number; seen: number }>>({
    all: { rounds: 0, seen: -1 },
    movie: { rounds: 0, seen: -1 },
    tv: { rounds: 0, seen: -1 },
  });

  // If the current page of widely-watched titles is mostly logged/dismissed,
  // rotate forward so HAVE YOU ALREADY WATCHED? stays populated.
  const {
    isPending: likelySeenPending,
    isFetchingNextPage: likelySeenFetchingNext,
    isError: likelySeenError,
    hasNextPage: likelySeenHasNext,
    fetchNextPage: fetchNextLikelySeen,
  } = likelySeenPool;
  // "None of these" re-arms paging for a few pages, counted from the pool's
  // page count when it was pressed.
  const likelySeenPageCount = likelySeenPool.data?.pages.length ?? 0;
  const [answeredAtPage, setAnsweredAtPage] = useState<number | null>(null);
  const answerPagesLeft = answeredAtPage === null ? 0 : answeredAtPage + LIKELY_SEEN_PAGES_PER_ANSWER - likelySeenPageCount;
  // Automatic pages left this visit. Read in render: only the effect below
  // moves the ref, as it asks for a page, and that fetch re-renders.
  const likelySeenAutoPagesLeft = AUTO_LIKELY_SEEN_PAGES - autoLikelySeenRef.current;
  const likelySeenPaging = likelySeenStillPaging({
    ready: likelySeenReady,
    shown: likelySeen.length,
    target: TARGET_LIKELY_SEEN,
    libraryLoading: loading,
    failed: likelySeenError,
    fetchingNext: likelySeenFetchingNext,
    hasNext: likelySeenHasNext,
    autoPagesLeft: likelySeenAutoPagesLeft,
    answerPagesLeft,
    onScreen: likelySeenOnScreen,
  });
  useEffect(() => {
    if (!likelySeenPaging || likelySeenFetchingNext || likelySeenPending) return;
    if (autoLikelySeenRef.current < AUTO_LIKELY_SEEN_PAGES) autoLikelySeenRef.current += 1;
    void fetchNextLikelySeen();
  }, [likelySeenPaging, likelySeenFetchingNext, likelySeenPending, fetchNextLikelySeen]);

  // Page on until the grid is full: with a large library and many dismissals,
  // whole pages of popular releases can curate down to nothing.
  const {
    isPending: upcomingPending,
    isFetchingNextPage: upcomingFetchingNext,
    isError: upcomingError,
    hasNextPage: upcomingHasNext,
    fetchNextPage: fetchNextUpcoming,
  } = upcoming;
  useEffect(() => {
    if (!answersSettled || upcomingCurated.length >= TARGET_UPCOMING) return;
    if (loading || upcomingPending || upcomingFetchingNext || upcomingError || !upcomingHasNext) return;
    void fetchNextUpcoming();
  }, [answersSettled, upcomingCurated.length, loading, upcomingPending, upcomingFetchingNext, upcomingError, upcomingHasNext, fetchNextUpcoming]);

  // Collections are fetched most recently touched first, and most turn out to be
  // complete already; scan ahead until a healthy set of incomplete ones turns
  // up. Franchises lead this section, so "Likely seen" filling up never stops
  // the scan. Waits for the spin-off and universe lookups, whose groups count
  // too.
  const spinoffsPending = type !== 'movie' && tvSeedIds.length > 0 && tvSpinoffs.isPending;
  const walking = type !== 'tv' && hasMoreCollections && !latestBatchFailed && filmGroupCount < filmGroupsWanted;
  // `collectionLimit` is a dependency: a batch already cached settles in the
  // same render it is asked for, so nothing else changes to run this again.
  useEffect(() => {
    if (!walking || loading || collectionsPending || spinoffsPending || universesPending) return;
    setCollectionLimit((prev) => prev + COLLECTIONS_PER_BATCH);
  }, [walking, loading, collectionsPending, spinoffsPending, universesPending, collectionLimit]);

  // With a large library, a whole page of seed recommendations can curate down
  // to only a couple of titles; keep paging until a full grid is ready.
  useEffect(() => {
    if (recommendations.length >= TARGET_RECOMMENDATIONS) return;
    if (loading || ratingsStatus === 'loading' || isPending || loadingMore || isError || !hasMore) return;
    if (autoRecPagesRef.current >= AUTO_PAGE_CAP) return;
    // Counted in titles ever shown, not tiles now on screen: the walk and
    // Likely seen take tiles away without any page having landed.
    const empty = autoRecEmptyRef.current[type];
    const seen = recommendationsOrderByType.current[type].size;
    if (empty.seen >= 0) empty.rounds = seen > empty.seen ? 0 : empty.rounds + 1;
    empty.seen = seen;
    if (empty.rounds >= AUTO_EMPTY_ROUNDS) return;
    autoRecPagesRef.current += 1;
    for (const q of activeQueries) loadNext(q);
  }, [recommendations.length, loading, ratingsStatus, isPending, loadingMore, isError, hasMore, activeQueries, type]);

  const franchisesLoading =
    loading ||
    !answersReady ||
    (type !== 'tv' && (collectionsPending || walking)) ||
    spinoffsPending ||
    universesPending;
  const shownFranchises = useMemo(() => franchiseGroups.slice(0, franchiseTarget), [franchiseGroups, franchiseTarget]);
  const retryFranchises = () => {
    for (const q of collectionQueries) {
      if (q.isError && !q.isFetching) void q.refetch();
    }
    if (tvSpinoffs.isError && !tvSpinoffs.isFetching) void tvSpinoffs.refetch();
    if (filmUniverses.isError && !filmUniverses.isFetching) void filmUniverses.refetch();
  };
  const franchisesFailed =
    (type !== 'tv' && ((!collectionsPending && collectionQueries.some((q) => q.isError)) || filmUniverses.isError)) ||
    (type !== 'movie' && tvSpinoffs.isError);

  return {
    // Held back with Likely seen, so a title never shows here and then moves
    // up into it.
    recommendations: likelySeenReady ? recommendations : [],
    likelySeen,
    upcoming: answersSettled ? upcomingCurated : [],
    franchises: answersReady ? shownFranchises : [],
    franchisesLoading,
    franchisesFailed,
    hasMoreFranchises: answersReady && (franchiseGroups.length > franchiseTarget || hasMoreCollections),
    collectionsChecked: type === 'tv' ? 0 : collectionsChecked,
    collectionsTotal: type === 'tv' ? 0 : libraryCollections.length,
    // After a batch failed, Show more asks for it again, so the walk can go on.
    loadMoreFranchises: () => {
      setFranchiseTarget((prev) => prev + FRANCHISES_PER_STEP);
      if (latestBatchFailed) retryFranchises();
    },
    retryFranchises,
    loading: loading || ratingsStatus === 'loading' || isPending || !likelySeenReady,
    upcomingLoading: loading || upcoming.isPending || !answersSettled,
    upcomingLoadingMore: upcoming.isFetchingNextPage,
    failed: isError,
    partlyFailed,
    upcomingFailed: upcoming.isError || Boolean(upcoming.data?.pages.some((page) => page.failed)),
    hasMore,
    loadingMore,
    loadMore: () => {
      for (const q of activeQueries) loadNext(q);
    },
    // Only after a total failure, which is one page: refetching every loaded
    // page at once would run into tmdb-proxy's per-minute limit.
    retry: () => {
      for (const q of activeQueries) {
        if (q.isError) void q.refetch();
      }
    },
    likelySeenLoading: !likelySeenReady,
    likelySeenLoadingMore: likelySeenFetchingNext,
    /**
     * No tiles yet, but more are on their way: pool pages, or people
     * lookups past their wait, which join the grid when they are back.
     */
    likelySeenSearching: likelySeen.length === 0 && (likelySeenPaging || (likelySeenReady && !loading && !peopleSettled)),
    // No page left that this visit will ask for: none at all, or, once the
    // grid has a tile (an empty one pages on), the automatic ones and those
    // a "None of these" allowed are all spent.
    likelySeenExhausted: !likelySeenHasNext || (likelySeen.length > 0 && likelySeenAutoPagesLeft <= 0 && answerPagesLeft <= 0),
    taste: tasteWords,
    dismiss,
    skipMany,
    markNotSeen,
    notSeen,
    // Likely seen's "None of these": the owner's own call, so it asks for the
    // next page itself rather than spending the automatic ones.
    noneOfTheseLikelySeen: (items: ReadonlyArray<AnswerTarget>) => {
      markManyNotSeen(items);
      setAnsweredAtPage(likelySeenPageCount);
    },
    unmarkNotSeen,
    resetDismissed: async () => { await Promise.all([resetDismissed(), resetNotSeen()]); },
    dismissedCount: resettable + notSeenResettable,
    // Only when both tables are, so the footnote never claims more.
    synced: ownerSynced && notSeenSynced,
  };
}
