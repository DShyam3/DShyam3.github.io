/** Discover's franchises: film collections, film universes and TV spin-offs the library has part of. */
import { useMemo } from 'react';
import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query';
import type { DiscoveryMedia } from './discovery-key';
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
import { walkSlot } from './discovery-requests';
import { collectionPartsQuery } from './collection-parts-query';
import { isNotFound } from './useTMDB';
import { visibleLibraryFor, type LibraryType } from './library-state';
import { tvSeedIdsOf } from './wikidata-cache-query';
import type { TMDBCollection } from './tmdb-types';
import type { useTMDB } from './useTMDB';
import type { WatchlistItem } from './watchlist-types';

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

type Tmdb = ReturnType<typeof useTMDB>;

interface DiscoveryFranchisesInput {
  watchlist: WatchlistItem[];
  loading: boolean;
  isAdmin: boolean;
  type: LibraryType;
  today: Date;
  week: number;
  start: string;
  /** How many collections are looked up so far. */
  collectionLimit: number;
  notInterested: ReadonlySet<string>;
  notSeen: ReadonlySet<string>;
  getCollection: Tmdb['getCollection'];
  getTvSpinoffs: Tmdb['getTvSpinoffs'];
  getFilmUniverses: Tmdb['getFilmUniverses'];
}

export function useDiscoveryFranchises({
  watchlist, loading, isAdmin, type, today, week, start, collectionLimit, notInterested, notSeen,
  getCollection, getTvSpinoffs, getFilmUniverses,
}: DiscoveryFranchisesInput) {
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
  const activeCollectionIds = useMemo(
    () => cachedCollectionsRead && type !== 'tv'
      ? libraryCollections.slice(0, collectionLimit).map((c) => c.collectionId) : [],
    [cachedCollectionsRead, type, libraryCollections, collectionLimit],
  );
  const cachedParts = cachedCollections.data;
  const missingIds = activeCollectionIds.filter((id) => !cachedParts?.has(id));

  // `getCollection` caches under `['watchlist', 'tmdb-collection', id]`;
  // using a distinct outer key avoids React Query's same-key fetchQuery deadlock.
  const collectionQueries = useQueries({
    queries: missingIds.map((collectionId) => ({
      queryKey: ['watchlist', 'discovery-collection', collectionId] as const,
      enabled: !loading,
      staleTime: 24 * 60 * 60 * 1000,
      retry: false,
      // A failure is thrown, so it is retried on the next visit instead of
      // cached as empty. A collection TMDB no longer has (removed or merged)
      // is not a failure: it has no parts, so it makes no card.
      queryFn: async (): Promise<TMDBCollection> => {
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
    // Keep the walk's original order and batch boundaries without mounting
    // hundreds of query observers for rows already in the nightly snapshot.
    combine: (results) => {
      let next = 0;
      return activeCollectionIds.map((id) => {
        const cached = cachedParts?.get(id);
        if (cached) return { data: cached, isPending: false, isError: false as const };
        const { data, isPending, isError, isFetching, refetch } = results[next++];
        return { data, isPending, isError, isFetching, refetch };
      });
    },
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
  const collectionsPending = libraryCollections.length > 0 && (!cachedCollectionsRead || collectionQueries.some((q) => q.isPending));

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

  return {
    libraryCollections, cachedCollections, collectionQueries, expandedCollectionsData, collectionsPending,
    filmUniverses, universesPending, tvSeedIds, tvSpinoffs, tvFranchiseSummaries, franchiseGroups,
    franchiseEntryKeys,
  };
}
