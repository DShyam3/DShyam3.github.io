import { useEffect, useMemo, useRef, useState } from 'react';
import { useInfiniteQuery, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { MAX_PERSISTED_AGE_MS } from '@/lib/query-cache-persistence';
import { useWatchlist } from './useWatchlist';
import { todayLocal } from './watched-when';
import {
  admitWildcards,
  curateDiscovery,
  discoveryDate,
  discoverySeeds,
  filmGroupsNeeded,
  forYouTiles,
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
  upcomingRelevanceScore,
  weekIndex,
  type DiscoveryItem,
  type DiscoverySeed,
  type DiscoverySource,
  type LikelySeenLanguages,
  type LoggedState,
} from './discovery';
import { discoveryKey, type DiscoveryMedia } from './discovery-key';
import { blendCurrentPicks, currentSources, fillMatches, MATCH_BATCHES, matchSources, shownCurrentFirst } from './current-picks';
import { discoverySourceOptions } from './discovery-source-cache';
import { POSTER_BASE } from './components/franchise/EntryList';
import { siteQueue } from '@/hooks/site-queue';
import { recommendationTasks } from './discovery-warmup';
import { nextDiscoveryPage, sourceItems, useDiscoveryPages } from './useDiscoveryPages';
import {
  discoveryPeople,
  hasPageHeadroom,
  historyFilmsQuery,
  personCreditsQuery,
  request,
  seedSources,
  sourcesForMediaPage,
  upcomingQuery,
} from './discovery-requests';
import { yearOf, type DismissSource } from './discovery-answers';
import { useTMDB } from './useTMDB';
import { useDismissedSuggestions, type AnswerTarget } from './useDismissedSuggestions';
import { type LibraryType } from './library-state';
import { useNotSeen } from './useNotSeen';
import {
  answerTasteTitles,
  buildTasteProfiles,
  libraryTasteTitles,
  recommendationFitScore,
  recurringPlotTerms,
  tasteScore,
  tasteSummary,
  type TasteProfile,
} from './taste-profile';
import { languageDisplayName } from './language-groups';
import {
  PEOPLE_AFFINITY_BOOST,
  lovedPeopleByMovie,
  personAnnouncedItems,
  personHistoryItems,
} from './history-sources';
import type { TMDBSearchResponse } from './tmdb-types';
import { useDiscoveryFranchises } from './useDiscoveryFranchises';

/** TMDB stops paging at 500; the filler never needs to go that far. */
const MAX_PAGES = 200;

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

// Share the raw page cache with the main feed. Early matches can start
// while answers load, and optional sources can settle independently.
function useSourceMatches(sources: Source[], enabled: boolean, show: boolean) {
  return useQueries({
    queries: sources.map(({ endpoint, params }) => ({
      ...discoverySourceOptions(endpoint, params, () => request<TMDBSearchResponse>(endpoint, params)),
      enabled,
    })),
    combine: (results) => results.flatMap(({ data, dataUpdatedAt }, i) =>
      show && data && Array.isArray(data.results) && Date.now() - dataUpdatedAt < MAX_PERSISTED_AGE_MS
        ? sourceItems(sources[i], data) : []),
  });
}

// discovery-requests.ts budgets page loads separately from the collection and people lookups.
const COLLECTIONS_PER_BATCH = 12;
const FRANCHISES_PER_STEP = 6;
const TARGET_UPCOMING = 12;
const MAX_UPCOMING_TILES = 24;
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
  const { isAdmin, confirmedAdmin, session, mfaRequired } = useAuth();
  const client = useQueryClient();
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
  // A skip or dismissal changes the ranking without rescanning the library's synopses.
  const libraryTaste = useMemo(() => {
    const titles = libraryTasteTitles(watchlist, favourites, isAdmin, today);
    return {
      titles,
      keys: knownDiscoveryKeys(watchlist, favourites, new Set()),
      movie: recurringPlotTerms(titles, 'movie'),
      tv: recurringPlotTerms(titles, 'tv'),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `week` stands in for `today`.
  }, [watchlist, favourites, isAdmin, week]);
  const liveTaste = useMemo(() => {
    const feedback = answerTasteTitles(answers, libraryTaste.keys, today);
    const profiles = buildTasteProfiles([...libraryTaste.titles, ...feedback]);
    return {
      movie: { ...profiles.movie, plotTerms: libraryTaste.movie },
      tv: { ...profiles.tv, plotTerms: libraryTaste.tv },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `week` stands in for `today`.
  }, [libraryTaste, answers, week]);
  const libraryReady = !loading && ratingsStatus !== 'loading';
  const feedsReady = libraryReady && answersSettled;
  const recommendationFeed = (media: DiscoveryMedia, seeds: DiscoverySeed[]) => ({
    queryKey: ['watchlist', 'discovery', 'recommendations', media, week, isAdmin],
    enabled: feedsReady && (visible.recommendations || visible.likelySeen) && (type === 'all' || type === media),
    staleTime: 60 * 60 * 1000,
    limit: MAX_PAGES,
    context: { seeds, taste: liveTaste[media] },
    sources: (context: { seeds: DiscoverySeed[]; taste: TasteProfile }, index: number) =>
      sourcesForMediaPage(context.seeds, index, media, context.taste, week),
    read: request<TMDBSearchResponse>,
  });
  const movieRecommendations = useDiscoveryPages(recommendationFeed('movie', movieSeeds));
  const tvRecommendations = useDiscoveryPages(recommendationFeed('tv', tvSeeds));
  // Give fast sources a turn before repeats from the first source take permanent places.
  const [expandedByType, setExpandedByType] = useState<Partial<Record<LibraryType, boolean>>>({});
  const expandedPreview = expandedByType[type];
  const preview = libraryReady && visible.recommendations;
  // Observe the full page, including wildcards, only once the feed owns the requests.
  const previewSources = (seeds: DiscoverySeed[], media: DiscoveryMedia) =>
    answersSettled && expandedPreview
      ? sourcesForMediaPage(seeds, 0, media, liveTaste[media], week)
      : seedSources(seeds, 0, media);
  const firstFilms = useSourceMatches(preview && type !== 'tv' && movieRecommendations.isPending
    ? previewSources(movieSeeds, 'movie') : [], !answersSettled, movieRecommendations.isLoading);
  const firstShows = useSourceMatches(preview && type !== 'movie' && tvRecommendations.isPending
    ? previewSources(tvSeeds, 'tv') : [], !answersSettled, tvRecommendations.isLoading);

  const start = todayLocal(today);
  // Changing the genre filters mid-visit would discard loaded pages. Only
  // freeze the source query. The grid still scores replacements with liveTaste.
  const upcomingVisit = feedsReady && visible.upcoming ? `${type}:${start}:${isAdmin}` : null;
  const [upcomingSource, setUpcomingSource] = useState(() => ({
    visit: upcomingVisit, query: upcomingQuery(type, start, liveTaste),
  }));
  if (upcomingSource.visit !== upcomingVisit) {
    setUpcomingSource({ visit: upcomingVisit, query: upcomingQuery(type, start, liveTaste) });
  }
  const upcoming = useInfiniteQuery({
    ...upcomingSource.query,
    enabled: upcomingVisit !== null && upcomingSource.visit === upcomingVisit,
  });

  // Known titles leave before each seed is capped at four (see
  // `interleaveFreshBySeed`). Dismissing a tile lets that seed's next title
  // in at the end of its turns.
  const knownKeys = useMemo(
    () => new Set([...libraryTaste.keys, ...hiddenFromSuggestions]),
    [libraryTaste.keys, hiddenFromSuggestions],
  );
  const tasteWords = useMemo(() => ({
    movie: feedsReady ? tasteSummary(liveTaste.movie, languageDisplayName) : null,
    tv: feedsReady ? tasteSummary(liveTaste.tv, languageDisplayName) : null,
  }), [feedsReady, liveTaste]);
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
  const shownBySeed = useRef<Record<LibraryType, Map<string, Set<number>>>>({
    all: new Map(), movie: new Map(), tv: new Map(),
  });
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
      const score = (item: DiscoveryItem) => recommendationFitScore(liveTaste[seed.media], {
        ...item,
        year: yearOf(discoveryDate(item)),
      });
      return interleaveFreshBySeed(sourceItems(seedSources([seed], 0, seed.media)[0], data), knownKeys, score, () => seed.limit, shownBySeed.current[type]);
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `justLoggedVersion` stands in for `justLoggedPages`.
    [justLogged, justLoggedVersion, knownKeys, liveTaste, type],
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
  const {
    libraryCollections, cachedCollections, collectionQueries, expandedCollectionsData, collectionsPending,
    filmUniverses, universesPending, tvSeedIds, tvSpinoffs, tvFranchiseSummaries, franchiseGroups,
    franchiseEntryKeys,
  } = useDiscoveryFranchises({
    watchlist, loading, isAdmin, type, today, week, start, collectionLimit, notInterested, notSeen,
    getCollection, getTvSpinoffs, getFilmUniverses,
  });

  const recommendationsSettled =
    (type === 'tv' || !movieRecommendations.isPending) && (type === 'movie' || !tvRecommendations.isPending);

  // Credits load alongside the library. Wait for the ratings before choosing people.
  const historyFilms = useQuery({
    ...historyFilmsQuery(isAdmin),
    enabled: type !== 'tv' || visible.upcoming,
  });
  const people = useMemo(
    () => libraryReady ? discoveryPeople(historyFilms.data ?? [], watchlist, favourites, week, visible.upcoming) : [],
    [libraryReady, historyFilms.data, watchlist, favourites, week, visible.upcoming],
  );
  const personCredits = useQueries({
    queries: people.map((person) => ({
      ...personCreditsQuery(person, start),
      enabled: (type !== 'tv' && visible.likelySeen) || visible.upcoming,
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
  const lovedByMovie = useMemo(
    () => lovedPeopleByMovie(people, personCredits.map((q) => q.data)),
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
  const recommendationItems = useMemo(() => {
    // Rank within each seed by current taste plus
    // multi-seed consensus, unfamiliar-language nudge, and quality signal;
    // consensus hits (2+ recommending seeds) and loved-people matches rise first.
    const fresh = (page: { items: DiscoveryItem[]; context: { seeds: DiscoverySeed[] } }) => {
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
          liveTaste[item.media],
          { ...item, year: yearOf(discoveryDate(item)) },
          consensusCount,
        ) + (lovedByMovie.has(key) ? PEOPLE_AFFINITY_BOOST : 0);
      };
      const capped = interleaveFreshBySeed(page.items, knownKeys, score, limitOf, shownBySeed.current[type]).map((item) => {
        const key = discoveryKey(item.media, item.id);
        if (item.wildcard) return item;
        const seeds = seedNamesByKey.get(key);
        if (seeds && seeds.length >= 2) {
          const reason =
            seeds.length === 2
              ? `Like ${seeds[0]} & ${seeds[1]}`
              : `Like ${seeds[0]} +${seeds.length - 1}`;
          return { ...item, shortReason: reason, detailReason: `Similar to ${seeds[0]} and ${seeds[1]}` };
        }
        const person = lovedByMovie.get(key);
        if (!person) return item;
        const credit = person.role === 'director' ? 'directed' : 'appeared in';
        return { ...item, detailReason: `${item.reason}. ${person.name} ${credit} this and another film you rated highly or favourited.` };
      });
      const priority = (item: DiscoveryItem) => {
        const key = discoveryKey(item.media, item.id);
        const multiSeed = (seedNamesByKey.get(key)?.length ?? 0) >= 2;
        const lovedPerson = lovedByMovie.has(key);
        return (multiSeed ? 2 : 0) + (lovedPerson ? 1 : 0);
      };
      const hasPriority = capped.some((item) => priority(item) > 0);
      if (!hasPriority) return capped;
      return capped
        .map((item, idx) => ({ item, idx, p: priority(item) }))
        .sort((a, b) => b.p - a.p || a.idx - b.idx)
        .map(({ item }) => item);
    };
    const moviePages = movieRecommendations.data?.pages ?? (feedsReady && firstFilms.length
      ? [{ items: firstFilms, context: { seeds: movieSeeds } }] : []);
    const tvPages = tvRecommendations.data?.pages ?? (feedsReady && firstShows.length
      ? [{ items: firstShows, context: { seeds: tvSeeds } }] : []);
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
  }, [type, movieRecommendations.data, tvRecommendations.data, knownKeys, lovedByMovie, feedsReady, liveTaste, firstFilms, firstShows, movieSeeds, tvSeeds]);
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
  // Two public trend lists can overlap the library. Keep the other 14 guaranteed
  // calls for title matches, wildcards and Likely seen before adding new releases.
  const feedsStarted = feedsReady &&
    (type === 'tv' || !movieRecommendations.isPending || movieRecommendations.isLoading) &&
    (type === 'movie' || !tvRecommendations.isPending || tvRecommendations.isLoading);
  const current = useSourceMatches(
    visible.recommendations ? currentSources(type, start, feedsStarted) : [],
    // Let cached library matches restore before trends can claim the first slots.
    true, feedsStarted,
  );
  const likelySeen = useMemo(() => {
    if (!likelySeenReady) return [];
    // The three sources take turns: films by people you watch, titles
    // recommended across several of yours, and widely watched ones.
    // A recommendation already on screen keeps its place when a slower source arrives.
    const claimed = new Set(franchiseEntryKeys);
    if (visible.recommendations) for (const key of recommendationsOrderByType.current[type].keys()) {
      if (!shownLikelySeen.current.has(key)) claimed.add(key);
    }
    const curated = curateDiscovery(
      takeTurns([personItems, likelySeenConsensus(likelySeenRecommendationItems, seenSeedKeys, today), likelySeenPoolItems]),
      watchlist,
      favourites,
      likelySeenHidden,
      claimed,
    );
    const shown = keepFirstSeenOrder(curated, (item) => discoveryKey(item.media, item.id), likelySeenOrder.current, TARGET_LIKELY_SEEN);
    if (visible.likelySeen) for (const item of shown) shownLikelySeen.current.add(discoveryKey(item.media, item.id));
    return shown;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `week` stands in for `today`.
  }, [likelySeenReady, personItems, likelySeenRecommendationItems, seenSeedKeys, likelySeenPoolItems, watchlist, favourites, likelySeenHidden, franchiseEntryKeys, type, visible.recommendations, visible.likelySeen, week]);

  const alreadyWatchedKeys = useMemo(
    () => new Set([...franchiseEntryKeys, ...likelySeen.map((item) => discoveryKey(item.media, item.id))]),
    [franchiseEntryKeys, likelySeen],
  );

  // A tile passes itself, so its genres, language and year go with the answer.
  const dismiss = (target: AnswerTarget, source: DismissSource) => dismissMany([target], 'not_interested', source);
  // "Skip these" applies only to the rendered batch and records its source.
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
    activeQueries.some((q) => q.data?.pages.at(-1)?.failed)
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

  const directMatches = useMemo(() => {
    if (!feedsReady) return [];
    const keyOf = (item: DiscoveryItem) => discoveryKey(item.media, item.id);
    const seen = recommendationsOrderByType.current[type];
    const ordered = shownCurrentFirst(current, shownBySeed.current[type]);
    const curated = curateDiscovery([...recommendationItems, ...justLoggedItems, ...ordered], watchlist, favourites, hiddenFromSuggestions, alreadyWatchedKeys);
    const blended = blendCurrentPicks(curated, liveTaste, shownBySeed.current[type], start);
    const candidates = admitWildcards(blended, keyOf, seen);
    const shown = recommendationsSettled
      ? keepFirstSeenOrder(candidates, keyOf, seen)
      : previewRecommendations(candidates, seen, expandedPreview ? TARGET_RECOMMENDATIONS : undefined);
    for (const item of shown) {
      if (!item.seedKey || item.wildcard || item.seedKey.startsWith('filler:')) continue;
      const ids = shownBySeed.current[type].get(item.seedKey) ?? new Set<number>();
      ids.add(item.id);
      shownBySeed.current[type].set(item.seedKey, ids);
    }
    return shown;
  }, [feedsReady, recommendationsSettled, expandedPreview, recommendationItems, justLoggedItems, current, liveTaste, start, watchlist, favourites, hiddenFromSuggestions, alreadyWatchedKeys, type]);

  const waiting = visible.recommendations && feedsReady && !recommendationsSettled && directMatches.length > 0;
  useEffect(() => {
    if (!waiting || expandedPreview) return;
    const timer = setTimeout(() => setExpandedByType(previous => ({ ...previous, [type]: true })), 250);
    return () => clearTimeout(timer);
  }, [waiting, type, expandedPreview]);

  // Freeze source filters at the first page, but score unshown titles with current feedback.
  const filmTaste = movieRecommendations.data?.pages[0]?.context.taste;
  const seriesTaste = tvRecommendations.data?.pages[0]?.context.taste;
  const matchFeeds = useMemo(() => {
    if (!visible.recommendations || !feedsReady || !recommendationsSettled) return [];
    return (['movie', 'tv'] as const).flatMap(media => {
      const profile = media === 'movie' ? filmTaste : seriesTaste;
      if (!profile || (type !== 'all' && media !== type)) return [];
      const first = matchSources(media, profile, week);
      return first.length ? [{ media, profile, first }] : [];
    });
  }, [type, visible.recommendations, feedsReady, recommendationsSettled, filmTaste, seriesTaste, week]);

  // Expanding one filter must not expand another or spend its refill allowance.
  type Expansion = { target: number; before?: number; pages: number; genresFirst: boolean };
  const [requests, setRequests] = useState<Partial<Record<LibraryType, Expansion>>>({});
  const expansion = requests[type];
  const target = expansion?.target ?? TARGET_RECOMMENDATIONS;
  const needsMatches = matchFeeds.length > 0 && directMatches.length < target;
  const pool = useDiscoveryPages({
    queryKey: ['watchlist', 'discovery', 'genre-matches', week, isAdmin, type, matchFeeds.map(f => f.first[0].params)],
    enabled: needsMatches,
    staleTime: Infinity,
    limit: MATCH_BATCHES,
    context: matchFeeds,
    sources: (feeds, index) => feeds.flatMap(({ first, profile, media }) =>
      index === 0 ? first : matchSources(media, profile, week, index)),
    read: request<TMDBSearchResponse>,
  });
  // Observe the same reads as the pending batch. A slow source needn't hold up eligible cards.
  const nextMatchIndex = pool.data ? nextDiscoveryPage(pool.data.pageParams, MATCH_BATCHES) : undefined;
  const arriving = useSourceMatches(
    expansion?.before !== undefined && pool.isFetchingNextPage && nextMatchIndex !== undefined
      ? matchFeeds.flatMap(({ media, profile }) => matchSources(media, profile, week, nextMatchIndex))
      : [], false, feedsReady,
  );
  const { items: recommendations, spareCount } = useMemo(() => {
    if (!matchFeeds.length || !pool.data) return { items: directMatches, spareCount: 0 };
    // Keep most places open for the full ranking, even if one source answers first.
    const limit = arriving.length ? target - TARGET_RECOMMENDATIONS + 4 : target;
    return fillMatches(type, directMatches, pool.data.pages.flatMap(page => page.items).concat(arriving), liveTaste,
      knownKeys, alreadyWatchedKeys, recommendationsOrderByType.current[type], limit, start);
  }, [type, directMatches, matchFeeds, pool.data, arriving, liveTaste, knownKeys, alreadyWatchedKeys, target, start]);

  // A whole batch can be known. Bound the follow-up reads even when nothing qualifies.
  const rounds = useRef({ movie: new Set<number>(), tv: new Set<number>(), all: new Set<number>() });
  const batches = pool.data?.pages.length ?? 0;
  const { fetchNextPage: nextMatches, hasNextPage: moreMatches, isFetching: readingMatches, isError: matchesFailed } = pool;
  const short = needsMatches && recommendations.length < target;
  const canAdvance = short && moreMatches && !matchesFailed && rounds.current[type].size < AUTO_PAGE_CAP &&
    !rounds.current[type].has(batches);
  useEffect(() => {
    if (!canAdvance || readingMatches || rounds.current[type].has(batches)) return;
    rounds.current[type].add(batches);
    void nextMatches({ cancelRefetch: false });
  }, [canAdvance, readingMatches, type, batches, nextMatches, expansion]);
  const findingMatches = short && (pool.isPending || readingMatches || canAdvance);
  // Track all cards shown in this filter. Dismissing a new card must not restart the last search.
  const forYouOrder = useRef<Record<LibraryType, Map<string, number>>>({ all: new Map(), movie: new Map(), tv: new Map() });
  const forYouSettled = feedsReady && recommendationsSettled;
  const forYou = useMemo(
    () => forYouTiles(recommendations, forYouSettled ? likelySeen : [], forYouOrder.current[type]),
    [recommendations, likelySeen, type, forYouSettled],
  );
  const noNewMatches = expansion?.before === forYouOrder.current[type].size;
  const directPages = activeQueries.reduce((sum, query) => sum + (query.data?.pages.length ?? 0), 0);
  // One direct round is still available if the cheaper batches fell short or failed.
  const deferredDirect = !!expansion?.genresFirst && short && !findingMatches && directPages === expansion.pages;
  // With no genre pool left, look past an empty direct page on an explicit click.
  const emptyDirect = noNewMatches && (!matchFeeds.length || (!!pool.data && !moreMatches)) &&
    directPages - expansion.pages < AUTO_EMPTY_ROUNDS * activeQueries.length;
  const continueDirect = (deferredDirect || emptyDirect) && hasMore && !isError && !partlyFailed;
  const upcomingCurated = useMemo(() => {
    if (!visible.upcoming || !answersSettled) return [];
    const curated = curateDiscovery(
      [...upcomingFranchiseItems, ...announcedPersonItems, ...upcomingItems],
      watchlist,
      favourites,
      hiddenFromSuggestions,
    );
    return keepFirstSeenOrder(curated, (item) => discoveryKey(item.media, item.id), upcomingOrderByType.current[type], MAX_UPCOMING_TILES);
  }, [visible.upcoming, answersSettled, upcomingFranchiseItems, announcedPersonItems, upcomingItems, watchlist, favourites, hiddenFromSuggestions, type]);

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
  const autoRecPagesRef = useRef(new Set<string>());
  const filmData = movieRecommendations.data;
  const showData = tvRecommendations.data;
  const filmIndex = type !== 'tv' && filmData ? nextDiscoveryPage(filmData.pageParams, MAX_PAGES) : undefined;
  const showIndex = type !== 'movie' && showData ? nextDiscoveryPage(showData.pageParams, MAX_PAGES) : undefined;
  // Preparing and then displaying the same batch costs one automatic round.
  const batch = `${filmIndex}/${showIndex}`;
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
    if (!visible.recommendations || (!continueDirect && recommendations.length >= TARGET_RECOMMENDATIONS)) return;
    // A preview is not a finished page and must not trigger more requests.
    if (!feedsReady || !recommendationsSettled || loadingMore || isError || !hasMore) return;
    if (continueDirect) {
      for (const q of activeQueries) loadNext(q);
      return;
    }
    if (!autoRecPagesRef.current.has(batch) && autoRecPagesRef.current.size >= AUTO_PAGE_CAP) return;
    // Counted in titles ever shown, not tiles now on screen: the walk and
    // Likely seen take tiles away without any page having landed.
    const empty = autoRecEmptyRef.current[type];
    const seen = recommendationsOrderByType.current[type].size;
    if (empty.seen >= 0) empty.rounds = seen > empty.seen ? 0 : empty.rounds + 1;
    empty.seen = seen;
    if (empty.rounds >= AUTO_EMPTY_ROUNDS) return;
    autoRecPagesRef.current.add(batch);
    for (const q of activeQueries) loadNext(q);
  }, [visible.recommendations, recommendations.length, continueDirect, feedsReady, recommendationsSettled, loadingMore, isError, hasMore, activeQueries, type, batch]);

  // A full grid can prepare one more batch without displaying it or using
  // extra calls beyond the automatic page budget. Show more joins these reads.
  const refillIndex = needsMatches ? nextMatchIndex : undefined;
  const warmBatch = refillIndex === undefined ? batch : `genres/${type}/${refillIndex}`;
  const warmNext = !!session && isAdmin && confirmedAdmin && !mfaRequired && visible.recommendations && feedsReady &&
    recommendationsSettled && !loadingMore && !readingMatches && !isError && !matchesFailed &&
    recommendations.length >= target && spareCount < TARGET_RECOMMENDATIONS;
  useEffect(() => {
    if (!warmNext || !hasPageHeadroom() || (!autoRecPagesRef.current.has(warmBatch) && autoRecPagesRef.current.size >= AUTO_PAGE_CAP)) return;
    // When the grid needed genre matches, prepare the next refill instead of another sparse direct page.
    const sources = refillIndex !== undefined
      ? matchFeeds.map(({ media, profile }) => matchSources(media, profile, week, refillIndex))
      : (['movie', 'tv'] as const).map(media => {
          const data = media === 'movie' ? filmData : showData;
          const index = media === 'movie' ? filmIndex : showIndex;
          if (!data || index === undefined) return [];
          const { seeds, taste } = data.pages[data.pages.length - 1].context;
          return sourcesForMediaPage(seeds, index, media, taste, week);
        });
    const tasks = recommendationTasks(client, takeTurns(sources), true);
    if (!tasks.length) return;
    const queue = siteQueue();
    queue.add(tasks.map(task => () => {
      autoRecPagesRef.current.add(warmBatch);
      return task();
    }));
    return queue.stop;
  }, [warmNext, filmData, showData, filmIndex, showIndex, warmBatch, client, week, refillIndex, matchFeeds]);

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
    forYou,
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
    recommendationsReady: forYouSettled,
    upcomingLoading: loading || upcoming.isPending || !answersSettled,
    upcomingLoadingMore: upcoming.isFetchingNextPage,
    failed: isError,
    partlyFailed: partlyFailed || (short && (matchesFailed || !!pool.data?.pages.at(-1)?.failed)),
    upcomingFailed: upcoming.isError || Boolean(upcoming.data?.pages.some((page) => page.failed)),
    hasMore: hasMore || spareCount > 0 || (matchFeeds.length > 0 && (!pool.data || moreMatches)),
    loadingMore: loadingMore || findingMatches || continueDirect,
    noNewMatches,
    loadMore: (afterSkip = false) => {
      rounds.current[type].clear();
      const before = afterSkip ? undefined : forYouOrder.current[type].size;
      const target = (afterSkip ? 0 : recommendations.length) + TARGET_RECOMMENDATIONS;
      // When genre matches already fill gaps, avoid racing a second set of requests near the limit.
      const genresFirst = !afterSkip && !isError && !partlyFailed && needsMatches && moreMatches && !matchesFailed &&
        spareCount < TARGET_RECOMMENDATIONS && !hasPageHeadroom();
      setRequests(previous => ({ ...previous, [type]: { target, before, pages: directPages, genresFirst } }));
      if (spareCount >= TARGET_RECOMMENDATIONS || genresFirst) return;
      if (matchesFailed) loadNext(pool);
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
