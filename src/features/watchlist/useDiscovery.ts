import { useEffect, useMemo, useRef, useState } from 'react';
import { keepPreviousData, useInfiniteQuery, useQueries, useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { MAX_PERSISTED_AGE_MS } from '@/lib/query-cache-persistence';
import { useWatchlist } from './useWatchlist';
import {
  SEEDS_PER_PAGE,
  admitWildcards,
  curateDiscovery,
  discoveryDate,
  discoveryKey,
  discoverySeeds,
  filmGroupsNeeded,
  previewRecommendations,
  franchiseUpcomingItems,
  interleaveFreshBySeed,
  interleaveUpcoming,
  justLoggedSeeds,
  keepFirstSeenOrder,
  knownDiscoveryKeys,
  LIKELY_SEEN_POOL_PAGES,
  likelySeenConsensus,
  likelySeenLanguage,
  likelySeenPoolPageItems,
  likelySeenPoolSources,
  likelySeenStillPaging,
  loggedStates,
  SEED_LIMITS,
  takeTurns,
  upcomingGenreParams,
  upcomingRelevanceScore,
  weekIndex,
  type DiscoveryItem,
  type DiscoveryMedia,
  type DiscoverySeed,
  type DiscoverySource,
  type LikelySeenLanguages,
  type LoggedState,
} from './discovery';
import { discoverySourceOptions } from './discovery-source-cache';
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
import { loadSources, sourceItems, useDiscoveryPages } from './useDiscoveryPages';
import { createCallPacer } from './call-pacer';
import { collectionPartsQuery } from './collection-parts-query';
import { yearOf, type DismissSource } from './discovery-answers';
import { detailRetry, detailRetryDelay, isNotFound, useTMDB } from './useTMDB';
import { useDismissedSuggestions, type AnswerTarget } from './useDismissedSuggestions';
import { visibleLibraryFor, type LibraryType } from './library-state';
import { tvSeedIdsOf } from './wikidata-cache-query';
import { useNotSeen } from './useNotSeen';
import {
  buildTasteProfiles,
  recommendationFitScore,
  tasteScore,
  tasteSummary,
  tasteTitles,
  type TasteProfile,
} from './taste-profile';
import { languageDisplayName } from './language-groups';
import {
  MIN_CREDIT_VOTES,
  PEOPLE_PER_ROLE,
  historyPeople,
  lovedPeopleMovieKeys,
  matchPerson,
  personAnnouncedItems,
  personCreditDate,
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

// Seeds depend on the library, not the dismissal history. Start them while
// answers load, then observe the same raw queries the full page reads.
function useFirstMatches(sources: Source[], answersSettled: boolean, loadingPage: boolean) {
  return useQueries({
    queries: sources.map(({ endpoint, params }) => ({
      ...discoverySourceOptions(endpoint, params, () => request<TMDBSearchResponse>(endpoint, params)),
      enabled: !answersSettled,
    })),
    combine: (results) => results.flatMap(({ data, dataUpdatedAt }, i) =>
      loadingPage && data && Array.isArray(data.results) && Date.now() - dataUpdatedAt < MAX_PERSISTED_AGE_MS
        ? sourceItems(sources[i], data) : []),
  });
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
// - FOR YOU's franchise cards walk the library's film collections in a fixed
//   order, most recently touched first, a batch at a time, until it has
//   enough with something unanswered; Show more asks for six more. It takes
//   up to WALK_CALLS_PER_MINUTE, never fewer than 6. A collection
//   is kept for a day, so the walk is paid for once a day (about 200 calls
//   at most); a fresh cached one skips the queue.
// - Every other section's pages share PAGE_CALLS_PER_MINUTE, never fewer
//   than 16, so a tab's first pages (two of them FOR YOU's wildcards and up
//   to four Likely seen's) go at once and subsequent clicks borrow unused
//   walk budget up to 36 a minute.
// - With the nightly collections cache, All fits three recommendation
//   batches (30 calls), one Likely seen page (up to 4) and four people
//   (8) inside the 42-call window. Single-media views have room to page on.
const COLLECTIONS_PER_BATCH = 12;
const FRANCHISES_PER_STEP = 6;
const MAX_UPCOMING_PAGES = 4;
const TARGET_UPCOMING = 12;
const TARGET_RECOMMENDATIONS = 12;
const TARGET_LIKELY_SEEN = 4;
const AUTO_PAGE_CAP = 2;
const AUTO_EMPTY_ROUNDS = 2;
const AUTO_LIKELY_SEEN_PAGES = 2;
/** Titles logged in one visit that FOR YOU asks TMDB about at once; one call each. */
const MAX_JUST_LOGGED = 12;
/** How well an upcoming title fits a taste profile, with a gentle soonness boost so closer releases rise first among equally relevant titles. */
const fitUpcomingFor = (profiles: { movie: TasteProfile; tv: TasteProfile }, todayIso: string) => (item: DiscoveryItem) =>
  upcomingRelevanceScore(
    tasteScore(profiles[item.media], {
      genre_ids: item.genre_ids,
      original_language: item.original_language,
    }),
    discoveryDate(item),
    todayIso,
  );

export interface RecentDiscoverAnswer {
  key: string;
  media: DiscoveryMedia;
  id: number;
  kind: 'not_interested' | 'skip' | 'not_seen';
  answeredAt: string | null;
}

export function useDiscovery(type: LibraryType, visible: {
  likelySeen: boolean;
  recommendations: boolean;
  upcoming: boolean;
}) {
  const { watchlist, favourites, loading, ratingsStatus } = useWatchlist();
  const { getCollection, getTvSpinoffs, getFilmUniverses } = useTMDB();
  const { isAdmin } = useAuth();
  const {
    answers,
    answersSettled,
    notInterested,
    hiddenFromSuggestions,
    dismissMany,
    undismiss,
    resetDismissed,
    resettable,
    resettableNotInterested,
    resettableActiveSkips,
    ownerSynced,
  } = useDismissedSuggestions();
  const { notSeen, notSeenEntries, settled: notSeenSettled, markNotSeen, unmarkNotSeen, resetNotSeen, resettable: notSeenResettable, ownerSynced: notSeenSynced } = useNotSeen();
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
  const libraryReady = !loading && ratingsStatus !== 'loading';
  const feedsReady = libraryReady && answersSettled;
  const recommendationFeed = (media: DiscoveryMedia, seeds: DiscoverySeed[]) => ({
    queryKey: ['watchlist', 'discovery', 'recommendations', media, week, isAdmin],
    enabled: feedsReady && (visible.recommendations || visible.likelySeen) && (type === 'all' || type === media),
    staleTime: 60 * 60 * 1000,
    limit: MAX_PAGES,
    context: { seeds, taste: liveTaste[media] },
    sources: (context: { seeds: DiscoverySeed[]; taste: TasteProfile }, index: number) =>
      sourcesForMediaPage(context.seeds, index, media, wildcardQuery(context.taste, media, index, week)),
    read: request<TMDBSearchResponse>,
  });
  const movieRecommendations = useDiscoveryPages(recommendationFeed('movie', movieSeeds));
  const tvRecommendations = useDiscoveryPages(recommendationFeed('tv', tvSeeds));
  const preview = libraryReady && visible.recommendations;
  const firstFilms = useFirstMatches(preview && type !== 'tv' && movieRecommendations.isPending
    ? seedSources(movieSeeds, 0, 'movie') : [], answersSettled, movieRecommendations.isLoading);
  const firstShows = useFirstMatches(preview && type !== 'movie' && tvRecommendations.isPending
    ? seedSources(tvSeeds, 0, 'tv') : [], answersSettled, tvRecommendations.isLoading);

  const start = today.toLocaleDateString('en-CA');
  const movieUpcomingGenres = useMemo(() => upcomingGenreParams(liveTaste.movie), [liveTaste.movie]);
  const tvUpcomingGenres = useMemo(() => upcomingGenreParams(liveTaste.tv), [liveTaste.tv]);
  const upcomingGenreKey = `${movieUpcomingGenres.with_genres ?? ''}/${movieUpcomingGenres.without_genres ?? ''}|${tvUpcomingGenres.with_genres ?? ''}/${tvUpcomingGenres.without_genres ?? ''}`;
  const upcoming = useInfiniteQuery({
    queryKey: ['watchlist', 'discovery', 'upcoming', type, start, upcomingGenreKey],
    enabled: feedsReady && visible.upcoming,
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

  // Known titles leave before each seed is capped at four (see
  // `interleaveFreshBySeed`). Dismissing a tile lets that seed's next title
  // in at the end of its turns.
  const knownKeys = useMemo(
    () => knownDiscoveryKeys(watchlist, favourites, hiddenFromSuggestions),
    [watchlist, favourites, hiddenFromSuggestions],
  );
  // The profiles the shown pages were picked with, in words.
  const movieTaste = movieRecommendations.data?.pages[0]?.context.taste ?? (feedsReady ? liveTaste.movie : undefined);
  const tvTaste = tvRecommendations.data?.pages[0]?.context.taste ?? (feedsReady ? liveTaste.tv : undefined);
  const tasteWords = useMemo(() => ({
    movie: movieTaste ? tasteSummary(movieTaste, languageDisplayName) : null,
    tv: tvTaste ? tasteSummary(tvTaste, languageDisplayName) : null,
  }), [movieTaste, tvTaste]);
  // Every fresh title the loaded pages' seeds point to, uncapped: a seed's
  // fifth suggestion agrees with another seed as much as its first does.
  // Only seeds you have seen count towards Likely seen (`likelySeenConsensus`).
  const recommendationPages = useMemo(() => [
    ...(type === 'tv' ? [] : movieRecommendations.data?.pages ?? []),
    ...(type === 'movie' ? [] : tvRecommendations.data?.pages ?? []),
  ], [type, movieRecommendations.data, tvRecommendations.data]);
  const likelySeenRecommendationItems = useMemo(
    () => recommendationPages.flatMap((page) => page.items.filter((item) => !knownKeys.has(discoveryKey(item.media, item.id)))),
    [recommendationPages, knownKeys],
  );
  const seenSeedKeys = useMemo(
    () => new Set(recommendationPages.flatMap((page) => page.context.seeds.filter((seed) => seed.seen).map((seed) => discoveryKey(seed.media, seed.id)))),
    [recommendationPages],
  );

  // FOR YOU answers logging at once: a title seen for the first time or
  // rated 8 and up during this visit is asked about straight away, and its
  // suggestions join the end of the grid (`justLoggedSeeds`). "Before" is
  // the library as it first loaded, scores included (`feedsReady` waits for
  // them); a re-read after a write must not reset it. Seeds keep the order
  // they were first logged in, so the cap never pushes out one on screen.
  const [loggedBefore, setLoggedBefore] = useState<Map<string, LoggedState> | null>(null);
  useEffect(() => {
    if (feedsReady && loggedBefore === null) setLoggedBefore(loggedStates(watchlist));
  }, [feedsReady, loggedBefore, watchlist]);
  const justLoggedOrder = useRef(new Map<string, number>());
  const justLogged = useMemo(
    () => (loggedBefore
      ? keepFirstSeenOrder(justLoggedSeeds(loggedBefore, watchlist, favourites), (seed) => discoveryKey(seed.media, seed.id), justLoggedOrder.current)
        .filter((seed) => type === 'all' || seed.media === type)
        .slice(0, MAX_JUST_LOGGED)
      : []),
    [loggedBefore, watchlist, favourites, type],
  );
  // The same cached read as the seed's own page source, so a title already a
  // seed costs nothing more.
  const justLoggedPages = useQueries({
    queries: justLogged.map((seed) => {
      const endpoint = `${seed.media}/${seed.id}/recommendations`;
      return { ...discoverySourceOptions(endpoint, {}, () => request<TMDBSearchResponse>(endpoint, {})), enabled: visible.recommendations };
    }),
  });
  const justLoggedVersion = justLoggedPages.map((q) => q.dataUpdatedAt).join(',');
  const justLoggedItems = useMemo(
    () => justLogged.flatMap((seed, index) => {
      const data = justLoggedPages[index]?.data;
      if (!data) return [];
      // The shown page's taste, like the pages themselves: an answer must not re-pick them.
      const taste = (seed.media === 'movie' ? movieTaste : tvTaste) ?? liveTaste[seed.media];
      const score = (item: DiscoveryItem) => recommendationFitScore(taste, {
        genre_ids: item.genre_ids,
        year: yearOf(discoveryDate(item)),
        original_language: item.original_language,
        vote_average: item.vote_average,
        vote_count: item.vote_count,
      });
      return interleaveFreshBySeed(sourceItems(seedSources([seed], 0, seed.media)[0], data), knownKeys, score, () => seed.limit);
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `justLoggedVersion` stands in for `justLoggedPages`.
    [justLogged, justLoggedVersion, knownKeys, movieTaste, tvTaste, liveTaste],
  );

  const upcomingItems = useMemo(() => {
    const pages = upcoming.data?.pages ?? [];
    const score = fitUpcomingFor(liveTaste, start);
    return pages.flatMap((page) => interleaveUpcoming(
      page.items.filter((item) => type === 'all' || item.media === type),
      score,
    ));
  }, [upcoming.data?.pages, type, liveTaste, start]);

  // Rotating pool of widely-watched released titles so Likely seen always
  // has familiar films and series to log or dismiss.
  // The language other than English the taste profile leans to, films and
  // series apart: the library's, less what was turned down, so Not
  // interested on a language's titles switches its pool off. Like the
  // recommendation seeds, it is fixed when the first page loads and travels with the
  // pages, so an answer, a rating or a Seen it cannot start the pool over.
  const likelySeenLanguages = useMemo((): LikelySeenLanguages => ({
    movie: likelySeenLanguage(liveTaste.movie.language),
    tv: likelySeenLanguage(liveTaste.tv.language),
  }), [liveTaste]);
  // This pool rotates weekly. A reload across midnight must reuse the same released-title pages.
  const poolCutoff = new Date(week * 7 * 86_400_000).toISOString().slice(0, 10);
  const likelySeenPool = useDiscoveryPages({
    queryKey: ['watchlist', 'discovery', 'likely-seen-pool', week, isAdmin, type],
    enabled: feedsReady && visible.likelySeen,
    staleTime: Infinity,
    limit: LIKELY_SEEN_POOL_PAGES,
    context: likelySeenLanguages,
    sources: (languages, index) => likelySeenPoolSources(index, week, poolCutoff, languages)
      .filter((source) => type === 'all' || source.media === type),
    read: request<TMDBSearchResponse>,
  });

  const likelySeenPoolItems = useMemo(() => {
    const score = (item: DiscoveryItem) => tasteScore(liveTaste[item.media], {
      genre_ids: item.genre_ids,
      year: yearOf(discoveryDate(item)),
      original_language: item.original_language,
    });
    return (likelySeenPool.data?.pages ?? []).flatMap((page) => likelySeenPoolPageItems(page.items, type, score));
  }, [likelySeenPool.data?.pages, type, liveTaste]);

  // --- FOR YOU's grouped franchises & spin-offs -------------------------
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
    ...collectionPartsQuery,
    enabled: !loading && type !== 'tv' && libraryCollections.length > 0,
    retry: false,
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

  const recommendationsSettled =
    (type === 'tv' || !movieRecommendations.isPending) && (type === 'movie' || !tvRecommendations.isPending);

  // From the whole history: the directors and leads of the films most
  // watched, and their best-known other films (see history-sources.ts).
  // Credits are not in the library list, so one read fetches them; a
  // visitor's read skips hidden and stopped titles, as their seeds do.
  const historyFilms = useQuery({
    queryKey: ['watchlist', 'discovery-history-films', isAdmin],
    enabled: !loading && (type !== 'tv' || visible.upcoming),
    staleTime: 60 * 60 * 1000,
    retry: false,
    queryFn: async (): Promise<{ id: number; tmdb_id: number | null; directors: string[] | null; top_cast: string[] | null }[]> => {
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
  const watchedFilmCredits = useMemo((): WatchedFilmCredits[] => {
    const rows = historyFilms.data ?? [];
    if (rows.length === 0) return [];
    const ratingById = new Map<string, number | null>();
    for (const item of watchlist) {
      if (item.category === 'Movies') ratingById.set(item.id, item.personal_rating ?? null);
    }
    const favMovieIds = new Set(
      favourites.filter((f) => f.media_type === 'movie' && f.tmdb_id).map((f) => f.tmdb_id!),
    );
    return rows.map((row) => ({
      directors: row.directors,
      top_cast: row.top_cast,
      rating: ratingById.get(String(row.id)) ?? null,
      favourite: row.tmdb_id != null && favMovieIds.has(row.tmdb_id),
    }));
  }, [historyFilms.data, watchlist, favourites]);
  const people = useMemo(
    () => historyPeople(watchedFilmCredits, week, visible.upcoming ? PEOPLE_PER_ROLE : 2)
      .filter((person) => !visible.upcoming || person.loved),
    [watchedFilmCredits, week, visible.upcoming],
  );
  // Two calls a person, on the walk's share: the walk reads its cache and
  // rarely calls TMDB, and these are background work like it. Fresh for a
  // week in an open tab, since a person's best-known films change slowly;
  // the browser's saved copy lasts a day (query-cache-persistence.ts).
  const personCredits = useQueries({
    queries: people.map((person) => ({
      queryKey: ['watchlist', 'discovery-person', 'v3', person.role, person.name],
      enabled: (type !== 'tv' && visible.likelySeen) || visible.upcoming,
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
    })),
  });
  // `personCredits` is a new array every render; this changes only when one
  // of its results does.
  const personCreditsVersion = personCredits.map((q) => q.dataUpdatedAt).join(',');
  const personItems = useMemo(
    () => type === 'tv' ? [] : takeTurns(people.map((person, i) => {
      const credits = personCredits[i]?.data;
      return credits ? personHistoryItems(person, credits, start) : [];
    })),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `personCreditsVersion` stands in for `personCredits`.
    [type, people, start, personCreditsVersion],
  );
  const lovedPeopleKeys = useMemo(
    () => lovedPeopleMovieKeys(people, personCredits.map((q) => q.data)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `personCreditsVersion` stands in for `personCredits`.
    [people, personCreditsVersion],
  );
  const announcedPersonItems = useMemo(
    () => personAnnouncedItems(people, personCredits.map((q) => q.data), start, type),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `personCreditsVersion` stands in for `personCredits`.
    [type, people, start, personCreditsVersion],
  );
  const recommendationsOrderByType = useRef<Record<LibraryType, Map<string, number>>>({
    all: new Map(),
    movie: new Map(),
    tv: new Map(),
  });
  const previews = useRef<Record<LibraryType, Map<string, number>>>({
    all: new Map(), movie: new Map(), tv: new Map(),
  });
  const recommendationItems = useMemo(() => {
    // Rank within each seed by the page’s fixed taste profile plus
    // multi-seed consensus, unfamiliar-language nudge, and quality signal;
    // consensus hits (2+ recommending seeds) and loved-people matches rise first.
    const fresh = (page: { items: DiscoveryItem[]; context: { seeds: DiscoverySeed[]; taste: TasteProfile } }) => {
      // Each seed's share: more from a title loved, fewer from one only saved.
      const limits = new Map(page.context.seeds.map((seed) => [discoveryKey(seed.media, seed.id), seed.limit]));
      const limitOf = (seedKey: string) => limits.get(seedKey) ?? SEED_LIMITS.seen;
      const seedNamesByKey = new Map<string, string[]>();
      for (const item of page.items) {
        if (item.wildcard || !item.seedKey || item.seedKey.startsWith('filler:')) continue;
        const key = discoveryKey(item.media, item.id);
        const list = seedNamesByKey.get(key) ?? [];
        const label = item.shortReason?.startsWith('Like ') ? item.shortReason.slice(5) : null;
        if (label && !list.includes(label)) list.push(label);
        seedNamesByKey.set(key, list);
      }
      const score = (item: DiscoveryItem) => {
        const key = discoveryKey(item.media, item.id);
        const consensusCount = Math.max(1, seedNamesByKey.get(key)?.length ?? 1);
        return recommendationFitScore(
          page.context.taste,
          {
            genre_ids: item.genre_ids,
            year: yearOf(discoveryDate(item)),
            original_language: item.original_language,
            vote_average: item.vote_average,
            vote_count: item.vote_count,
          },
          consensusCount,
        );
      };
      const capped = interleaveFreshBySeed(page.items, knownKeys, score, limitOf, previews.current[type]).map((item) => {
        const key = discoveryKey(item.media, item.id);
        const seeds = seedNamesByKey.get(key);
        if (!item.wildcard && seeds && seeds.length >= 2) {
          const reason =
            seeds.length === 2
              ? `Like ${seeds[0]} & ${seeds[1]}`
              : `Like ${seeds[0]} +${seeds.length - 1}`;
          return { ...item, shortReason: reason };
        }
        return item;
      });
      const priority = (item: DiscoveryItem) => {
        const key = discoveryKey(item.media, item.id);
        const multiSeed = (seedNamesByKey.get(key)?.length ?? 0) >= 2;
        const lovedPerson = lovedPeopleKeys.has(key);
        return (multiSeed ? 2 : 0) + (lovedPerson ? 1 : 0);
      };
      const hasPriority = capped.some((item) => priority(item) > 0);
      if (!hasPriority) return capped;
      return capped
        .map((item, idx) => ({ item, idx, p: priority(item) }))
        .sort((a, b) => b.p - a.p || a.idx - b.idx)
        .map(({ item }) => item);
    };
    const moviePages = movieRecommendations.data?.pages ?? (movieTaste && firstFilms.length
      ? [{ items: firstFilms, context: { seeds: movieSeeds, taste: movieTaste } }] : []);
    const tvPages = tvRecommendations.data?.pages ?? (tvTaste && firstShows.length
      ? [{ items: firstShows, context: { seeds: tvSeeds, taste: tvTaste } }] : []);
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
  }, [type, movieRecommendations.data, tvRecommendations.data, knownKeys, lovedPeopleKeys, movieTaste, tvTaste, firstFilms, firstShows, movieSeeds, tvSeeds]);
  const peopleSettled = type === 'tv' || (!historyFilms.isPending && personCredits.every((q) => !q.isPending));
  // Brief settle gate so rating-weighted people get their first-turn slots in
  // Likely seen before the pool fills, capped at 1.5s.
  const [peopleWaitDone, setPeopleWaitDone] = useState(false);
  useEffect(() => {
    if (!visible.likelySeen || peopleSettled || peopleWaitDone) return;
    const timer = setTimeout(() => setPeopleWaitDone(true), 1_500);
    return () => clearTimeout(timer);
  }, [visible.likelySeen, peopleSettled, peopleWaitDone]);

  const upcomingOrderByType = useRef<Record<LibraryType, Map<string, number>>>({
    all: new Map(),
    movie: new Map(),
    tv: new Map(),
  });
  const likelySeenReady = feedsReady && notSeenSettled && (peopleSettled || peopleWaitDone);
  const likelySeenHidden = useMemo(
    () => new Set([...hiddenFromSuggestions, ...notSeen]),
    [hiddenFromSuggestions, notSeen],
  );
  const shownLikelySeen = useRef(new Set<string>());
  const likelySeenOrder = useRef(new Map<string, number>());
  const likelySeen = useMemo(() => {
    if (!likelySeenReady) return [];
    // The three sources take turns: films by people you watch, titles
    // recommended across several of yours, and widely watched ones.
    // A recommendation already on screen keeps its place when a slower source arrives.
    const claimed = new Set(franchiseEntryKeys);
    for (const item of recommendationItems) {
      const key = discoveryKey(item.media, item.id);
      if (visible.recommendations && recommendationsOrderByType.current[type].has(key) && !shownLikelySeen.current.has(key)) claimed.add(key);
    }
    const curated = curateDiscovery(
      takeTurns([personItems, likelySeenConsensus(likelySeenRecommendationItems, seenSeedKeys, today), likelySeenPoolItems]),
      watchlist,
      favourites,
      likelySeenHidden,
      claimed,
    );
    const ordered = keepFirstSeenOrder(curated, (item) => discoveryKey(item.media, item.id), likelySeenOrder.current);
    const shown = ordered.slice(0, TARGET_LIKELY_SEEN);
    if (visible.likelySeen) for (const item of shown) shownLikelySeen.current.add(discoveryKey(item.media, item.id));
    return shown;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `week` stands in for `today`.
  }, [likelySeenReady, personItems, likelySeenRecommendationItems, seenSeedKeys, likelySeenPoolItems, watchlist, favourites, likelySeenHidden, franchiseEntryKeys, recommendationItems, type, visible.recommendations, visible.likelySeen, week]);

  const alreadyWatchedKeys = useMemo(
    () => new Set([...franchiseEntryKeys, ...likelySeen.map((item) => discoveryKey(item.media, item.id))]),
    [franchiseEntryKeys, likelySeen],
  );

  // A tile passes itself, so its genres, language and year go with the answer.
  const dismiss = (target: AnswerTarget, source: DismissSource) => dismissMany([target], 'not_interested', source);
  // "Skip these" under FOR YOU: no to this page, for now.
  const skipMany = (items: ReadonlyArray<AnswerTarget>, source: DismissSource = 'you_might_like') => dismissMany(items, 'skip', source);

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

  const upcomingFranchiseItems = useMemo(() => {
    const stripPosterBase = (poster: string | null) =>
      poster && poster.startsWith(POSTER_BASE) ? poster.slice(POSTER_BASE.length) : poster;
    const byId = new Map(libraryCollections.map((c) => [c.collectionId, c.name]));
    // Only library collections are walked, so hidden/stopped collections never
    // leak to visitors; the parts come from the walk's own cached read.
    const cachedByCollection: { name: string; entries: { mediaType: 'movie'; tmdbId: number; title: string; releaseDate: string; posterPath: string | null }[] }[] = [];
    for (const c of libraryCollections) {
      const entries = [];
      for (const part of cachedCollections.data?.get(c.collectionId)?.parts ?? []) {
        if (part.id === undefined || !part.title || !part.release_date || part.release_date <= start) continue;
        entries.push({ mediaType: 'movie' as const, tmdbId: part.id, title: part.title, releaseDate: part.release_date, posterPath: part.poster_path ?? null });
      }
      if (entries.length > 0) cachedByCollection.push({ name: c.name, entries });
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
      ...(type !== 'tv' ? cachedByCollection : []),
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
  }, [type, libraryCollections, cachedCollections.data, expandedCollectionsData, tvFranchiseSummaries, start]);

  const recommendations = useMemo(() => {
    if (!feedsReady) return [];
    const keyOf = (item: DiscoveryItem) => discoveryKey(item.media, item.id);
    const seen = recommendationsOrderByType.current[type];
    const curated = curateDiscovery([...recommendationItems, ...justLoggedItems], watchlist, favourites, hiddenFromSuggestions, alreadyWatchedKeys);
    const candidates = admitWildcards(curated, keyOf, seen);
    // Only lock the preview positions. The rest can still alternate films and series.
    if (!recommendationsSettled) {
      const early = previewRecommendations(candidates, seen);
      for (const item of early) if (item.seedKey) previews.current[type].set(item.seedKey, item.id);
      return early;
    }
    return keepFirstSeenOrder(candidates, keyOf, seen);
  }, [feedsReady, recommendationsSettled, recommendationItems, justLoggedItems, watchlist, favourites, hiddenFromSuggestions, alreadyWatchedKeys, type]);
  const upcomingCurated = useMemo(() => {
    if (!answersSettled) return [];
    const curated = curateDiscovery(
      [...upcomingFranchiseItems, ...announcedPersonItems, ...upcomingItems],
      watchlist,
      favourites,
      hiddenFromSuggestions,
    );
    return keepFirstSeenOrder(curated, (item) => discoveryKey(item.media, item.id), upcomingOrderByType.current[type]);
  }, [answersSettled, upcomingFranchiseItems, announcedPersonItems, upcomingItems, watchlist, favourites, hiddenFromSuggestions, type]);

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
  // rotate forward so Likely seen keeps a share of FOR YOU.
  const {
    isPending: likelySeenPending,
    isFetchingNextPage: likelySeenFetchingNext,
    isError: likelySeenError,
    hasNextPage: likelySeenHasNext,
    fetchNextPage: fetchNextLikelySeen,
  } = likelySeenPool;
  // Automatic pages left this visit. Read in render: only the effect below
  // moves the ref, as it asks for a page, and that fetch re-renders.
  const likelySeenAutoPagesLeft = type === 'all' ? 0 : AUTO_LIKELY_SEEN_PAGES - autoLikelySeenRef.current;
  const likelySeenPaging = likelySeenStillPaging({
    ready: likelySeenReady && visible.likelySeen,
    shown: likelySeen.length,
    target: TARGET_LIKELY_SEEN,
    libraryLoading: loading,
    failed: likelySeenError,
    fetchingNext: likelySeenFetchingNext,
    hasNext: likelySeenHasNext,
    autoPagesLeft: likelySeenAutoPagesLeft,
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
    if (!visible.upcoming || !answersSettled || upcomingCurated.length >= TARGET_UPCOMING) return;
    if (loading || upcomingPending || upcomingFetchingNext || upcomingError || !upcomingHasNext) return;
    void fetchNextUpcoming();
  }, [visible.upcoming, answersSettled, upcomingCurated.length, loading, upcomingPending, upcomingFetchingNext, upcomingError, upcomingHasNext, fetchNextUpcoming]);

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
    if (!visible.recommendations || recommendations.length >= TARGET_RECOMMENDATIONS) return;
    // A preview is not a finished page and must not trigger more requests.
    if (!feedsReady || !recommendationsSettled || loadingMore || isError || !hasMore) return;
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
  }, [visible.recommendations, recommendations.length, feedsReady, recommendationsSettled, loadingMore, isError, hasMore, activeQueries, type]);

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

  const recentAnswers = useMemo((): RecentDiscoverAnswer[] => {
    const rows: RecentDiscoverAnswer[] = [];
    for (const [key, answer] of answers) {
      if (answer.reason === 'skip' && !hiddenFromSuggestions.has(key)) continue;
      const [media, rawId] = key.split(':');
      const id = Number(rawId);
      if ((media !== 'movie' && media !== 'tv') || !Number.isInteger(id) || id <= 0) continue;
      rows.push({
        key: `${answer.reason}:${key}`,
        media,
        id,
        kind: answer.reason,
        answeredAt: answer.answeredAt ?? null,
      });
    }
    for (const entry of notSeenEntries) {
      rows.push({
        key: `not_seen:${entry.key}`,
        media: entry.media,
        id: entry.id,
        kind: 'not_seen',
        answeredAt: entry.answeredAt,
      });
    }
    return rows.sort((a, b) => {
      if (a.answeredAt && b.answeredAt && a.answeredAt !== b.answeredAt) {
        return b.answeredAt.localeCompare(a.answeredAt);
      }
      if (a.answeredAt && !b.answeredAt) return -1;
      if (!a.answeredAt && b.answeredAt) return 1;
      return b.id - a.id;
    });
  }, [answers, hiddenFromSuggestions, notSeenEntries]);

  const revertAnswer = async (entry: RecentDiscoverAnswer) => {
    if (entry.kind === 'not_seen') {
      await unmarkNotSeen([{ media: entry.media, id: entry.id }]);
    } else {
      await undismiss(entry.media, entry.id);
    }
  };

  return {
    recommendations,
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
    loading: !feedsReady || isPending,
    // Both media have settled. Earlier matches can already be on screen.
    recommendationsReady: feedsReady && recommendationsSettled,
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
    likelySeenLoading: !likelySeenReady || (likelySeen.length === 0 && (likelySeenPending || !recommendationsSettled)),
    taste: tasteWords,
    dismiss,
    skipMany,
    markNotSeen,
    notSeen,
    recentAnswers,
    revertAnswer,
    resetDismissed: async () => { await Promise.all([resetDismissed(), resetNotSeen()]); },
    dismissedCount: resettable + notSeenResettable,
    answerCounts: {
      notInterested: resettableNotInterested,
      skip: resettableActiveSkips,
      notSeen: notSeenResettable,
    },
    // Only when both tables are, so the footnote never claims more.
    synced: ownerSynced && notSeenSynced,
  };
}
