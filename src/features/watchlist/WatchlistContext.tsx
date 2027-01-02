import {
  createContext,
  useContext,
  useState,
  useSyncExternalStore,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  ReactNode,
} from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { invalidateWatchDerived, persistWatchedProgress } from './up-next-query';
import { watchedEpisodeKeys, watchlistLibraryQuery, withWatchedDate, type WatchlistLibrary } from './library-query';
import { librarySaves } from './library-saves';
import { EPISODE_SCORES_PATTERN, mapTitleDetailRow, mergeTitleDetails, titleDetailsQuery, withoutTitleDetails } from './title-details-query';
import { waitForPublicQueryRestore } from '@/lib/query-cache-persistence';
import { beginSave, usedPreload } from '@/lib/load-metrics';
import { useToast } from '@/hooks/use-toast';
import { useCooldown } from '@/hooks/useCooldown';
import { supabase } from '@/integrations/supabase/client';
import { isSameTitle, isShowWithId, titleKey } from './title-ref';
import { prefersSavedData, whenIdle } from '@/lib/idle';
import { discoveryLoading } from './discovery-idle';
import { applyRatings, rollbackRating, saveRating, watchlistRatingsQuery, withRating, type RatingTarget } from './ratings-query';
import {
  queuedWatches,
  offlineEditSnapshot,
  subscribeToOfflineEdits,
  forgetQueued,
  isNetworkFailure,
  queueRating,
  queueWatched,
  readOfflineEdits,
  sendOfflineEdits,
  withOfflineEdits,
  withQueuedRatings,
} from './offline-edits';
import { localNoonIso, setWatchedArgs, type WatchedWhen } from './watched-when';
import {
  type FavouriteCategory,
} from './favourite-category';

import { useAuth } from '@/contexts/AuthContext';
import { notesQuery } from './notes-query';
import { rewatchesQuery } from './rewatch-query';
import { scheduleQuery } from './useSchedule';
import { useWatchlistSubscriptions } from './useWatchlistSubscriptions';
import { isLibraryState, isValidPersonalRating, type LibraryState, statusLabel } from './library-state';
import {
  FAVOURITE_FACTS_BATCH,
  fetchTMDBProxy,
  getNextAutoSync,
  hasAirDate,
  touchedNow,
  useStableCallback,
  type AiredEpisode,
  type ServerSyncResult,
  type SyncLogEntry,
} from './watchlist-sync-helpers';
import { createAdditions } from './watchlist-additions';
import { createSync } from './watchlist-sync';
import { seasonToggle } from './watchlist-utils';
import type { Season, WatchlistContextType, WatchlistItem, FavouriteItem } from './watchlist-types';

export {
  FAVOURITE_FACTS_BATCH,
  fetchTMDBProxy,
  getNextAutoSync,
  hasAirDate,
  touchedNow,
  useStableCallback,
  type AiredEpisode,
  type ServerSyncResult,
  type SyncLogEntry,
};

export type * from './watchlist-types';
export type { FavouriteCategory } from './favourite-category';

const WatchlistContext = createContext<WatchlistContextType | undefined>(
  undefined,
);

export const WatchlistProvider = ({ children }: { children: ReactNode }) => {
  const queryClient = useQueryClient();
  // Seeded from the cache when the site warm-up or an earlier visit has
  // filled it, so the page renders its library without waiting on a read.
  // Detail fields (synopsis, credits, episode titles) come from their own
  // cache entry, so a title opened offline or before any request is complete.
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>(
    () => mergeTitleDetails(
      queryClient.getQueryData(watchlistLibraryQuery.queryKey)?.watchlist ?? [],
      queryClient.getQueryData(titleDetailsQuery.queryKey),
    ),
  );
  const [favourites, setFavourites] = useState<FavouriteItem[]>(
    () => queryClient.getQueryData(watchlistLibraryQuery.queryKey)?.favourites ?? [],
  );
  const [loading, setLoading] = useState(
    () => !queryClient.getQueryData(watchlistLibraryQuery.queryKey),
  );
  const [syncing, setSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState<number | null>(0);
  const [syncStep, setSyncStep] = useState<string | null>(null);
  const { until: syncAvailableAt, start: startSyncCooldown } = useCooldown('watchlist-sync');
  const [nextAutoSyncTime, setNextAutoSyncTime] = useState<string>(
    getNextAutoSync().toISOString(),
  );
  // Tracks TV shows/movies currently mid-add so a rapid double-click (or a
  // slow network + impatient user) can't insert the same item twice while
  // the multi-second TMDB season fetch is still in flight.
  const [pendingAddKeys, setPendingAddKeys] = useState<Set<string>>(new Set());
  // Lets a favourite-facts sync be stopped mid-flight. Checked between
  // titles rather than aborting the request in flight, so "stop" takes
  // effect after the current one finishes. A library sync runs server-side
  // and cannot be stopped from here.
  const syncCancelRef = useRef(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  /** Shows whose full episode rows have been fetched, so we fetch once each. */
  const loadedShowsRef = useRef<Set<string>>(new Set());
  /** Same, for plot summaries. */
  const loadedDescriptionsRef = useRef<Set<string>>(new Set());
  const { isAdmin, confirmedAdmin, isAuthLoading, session, ownerId: userId } = useAuth();
  const queueSnapshot = useSyncExternalStore(subscribeToOfflineEdits, () => offlineEditSnapshot(userId));
  const edits = useMemo(() => readOfflineEdits(userId, Date.now(), queueSnapshot), [userId, queueSnapshot]);
  const displayedWatchlist = useMemo(() => withOfflineEdits(watchlist, edits), [watchlist, edits]);
  const watchedEpisodes = useMemo(() => watchedEpisodeKeys(displayedWatchlist), [displayedWatchlist]);
  const accessToken = session?.access_token ?? null;
  // Public visitors can browse the watchlist (fetchData below), but the
  // auto-sync writes to sync_log/tv_shows/etc. and is admin-only -- RLS now
  // enforces that at the DB level, so gate it client-side too rather than
  // let it fail with permission errors for every non-admin visitor.
  const autoSyncEnabled = isAdmin;
  const { toast } = useToast();

  // The lists the library cache entry already matches: a read, or the last
  // edit written back. Title details are not part of that entry
  // (titleDetailsQuery keeps them), so laying them on keeps the lists synced.
  const syncedRef = useRef({ watchlist, favourites });
  /** Sets detail fields only: no edit to write back, no News to mark stale. */
  const setDetails = useCallback((update: (prev: WatchlistItem[]) => WatchlistItem[]) => {
    setWatchlist((prev) => {
      const next = update(prev);
      if (next !== prev && syncedRef.current.watchlist === prev) syncedRef.current = { ...syncedRef.current, watchlist: next };
      return next;
    });
  }, []);

  /** Puts a library read into state. The lists are replaced, so per-show and
   *  per-item detail loads start again. Watched marks made offline and not
   *  yet sent are laid over it. */
  const applyLibrary = useCallback((library: WatchlistLibrary) => {
    loadedShowsRef.current.clear();
    loadedDescriptionsRef.current.clear();
    const details = queryClient.getQueryData(titleDetailsQuery.queryKey);
    if (details) usedPreload(queryClient, titleDetailsQuery.queryKey);
    const items = mergeTitleDetails(library.watchlist, details);
    syncedRef.current = { watchlist: items, favourites: library.favourites };
    setWatchlist(items);
    setFavourites(library.favourites);
  }, [queryClient]);

  /**
   * `force` re-reads the database whatever the cache holds, which is what
   * every call after a write needs. Without it -- the page mounting -- a
   * cached library is shown at once and re-read only if it is older than the
   * query client's staleTime, so returning to the page does not reload it.
   */
  const loadLibrary = useCallback(async (force: boolean) => {
    if (!force && !queryClient.getQueryData(watchlistLibraryQuery.queryKey)) {
      // A reload: the copy kept in the browser is restored first and shown at
      // once, offline included, and the read below only refreshes it. Without
      // this wait an offline reload waits on the network for good.
      await waitForPublicQueryRestore(queryClient);
      const restored = queryClient.getQueryData(watchlistLibraryQuery.queryKey);
      if (restored) {
        applyLibrary(restored);
        setLoading(false);
      }
    }
    if (force || !queryClient.getQueryData(watchlistLibraryQuery.queryKey)) {
      setLoading(true);
    }
    // A forced read follows a write or a sync, which can change details too:
    // the idle read below takes them again once this one is on screen.
    if (force) void queryClient.invalidateQueries({ queryKey: titleDetailsQuery.queryKey, refetchType: 'none' });
    try {
      if (force) librarySaves.outdate();
      const library = librarySaves.read((again) => {
        // A dropped read is still the cached one: old until the next lands.
        if (again) void queryClient.invalidateQueries({ queryKey: watchlistLibraryQuery.queryKey, refetchType: 'none' });
        return queryClient.fetchQuery(
          force || again ? { ...watchlistLibraryQuery, staleTime: 0 } : watchlistLibraryQuery,
        );
      });
      if (!force) usedPreload(queryClient, watchlistLibraryQuery.queryKey);
      applyLibrary(await library);
    } catch (error) {
      console.error('Error fetching data:', error);
    } finally {
      setLoading(false);
    }
  }, [queryClient, applyLibrary]);

  const fetchData = useCallback(() => loadLibrary(true), [loadLibrary]);

  // Write this provider's edits back into the cache entry it was seeded from,
  // so leaving /watchlist and coming back shows the library as it was left
  // rather than as it was last read. The entry keeps its read time: an edit
  // is not a fresh read, and must not stop a stale library being re-read.
  // News rows (watched flags, pins) are derived from the same tables, so they
  // are marked stale too -- without refetching while the page is still open.
  // Reads and detail loads (setDetails) leave syncedRef matching, so only an
  // edit reaches here. The entry is kept without detail fields:
  // titleDetailsQuery holds those.
  useEffect(() => {
    if (loading) return;
    const synced = syncedRef.current;
    if (synced.watchlist === watchlist && synced.favourites === favourites) return;
    syncedRef.current = { watchlist, favourites };
    const key = watchlistLibraryQuery.queryKey;
    queryClient.setQueryData(key, { watchlist: watchlist.map(withoutTitleDetails), favourites }, {
      updatedAt: queryClient.getQueryState(key)?.dataUpdatedAt,
    });
    void queryClient.invalidateQueries({ queryKey: ['watchlist', 'news'], refetchType: 'none' });
  }, [queryClient, loading, watchlist, favourites]);

  // Every title's details, read once the library is on screen and the page
  // is idle, then kept in the browser: the next detail view needs no request.
  // The owner's only: it is what reopens offline, and a visitor's detail view
  // loads its one title (about 2.4 MB of JSON for the whole library).
  useEffect(() => {
    if (loading || !confirmedAdmin || !isAdmin || prefersSavedData()) return;
    let cancelled = false;
    let cancelIdle: (() => void) | undefined;
    const schedule = () => window.setTimeout(() => { cancelIdle = whenIdle(run); }, 1500);
    const run = () => {
      if (cancelled || prefersSavedData()) return;
      if (document.hidden || !navigator.onLine || discoveryLoading(queryClient, window.location.pathname)) {
        timer = schedule();
        return;
      }
      const before = queryClient.getQueryState(titleDetailsQuery.queryKey)?.dataUpdatedAt;
      void queryClient.fetchQuery({ ...titleDetailsQuery, meta: { warm: true } }).then((details) => {
        if (cancelled) return;
        const fresh = queryClient.getQueryState(titleDetailsQuery.queryKey)?.dataUpdatedAt !== before;
        setDetails((prev) => mergeTitleDetails(prev, details, fresh));
      }).catch(() => { /* Offline or failed: each detail view loads its own. */ });
    };
    let timer = schedule();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      cancelIdle?.();
    };
  }, [queryClient, loading, confirmedAdmin, isAdmin, setDetails]);

  // Watched marks and ratings made offline (offline-edits.ts) are sent once a
  // signed-in session and a connection are both back. `online` can fire before
  // requests work, so it is tried again on a refreshed token, on returning to
  // the tab, and every half minute while anything waits. One toast says an
  // edit was kept, not one per tap.
  const keptOfflineRef = useRef(false);
  const keepForLater = useCallback(() => {
    if (keptOfflineRef.current) return;
    keptOfflineRef.current = true;
    toast({ title: 'Saved on this device', description: 'It syncs when you are back online.' });
  }, [toast]);
  const sendingEditsRef = useRef(false);
  useEffect(() => {
    if (!isAdmin || !accessToken) return;
    const send = async () => {
      if (sendingEditsRef.current || !navigator.onLine) return;
      sendingEditsRef.current = true;
      try {
        const { sent, refused, superseded = 0, expired = 0 } = await sendOfflineEdits(userId);
        if (sent + refused + superseded + expired === 0) return;
        keptOfflineRef.current = false;
        await Promise.all([
          fetchData(),
          invalidateWatchDerived(queryClient),
          queryClient.invalidateQueries({ queryKey: watchlistRatingsQuery.queryKey }, { throwOnError: false }),
        ]);
        if (refused > 0) {
          toast({
            title: 'Some offline changes were not saved',
            description: `${refused} change${refused === 1 ? ' was' : 's were'} refused by the database.`,
            variant: 'destructive',
          });
        } else if (superseded > 0) {
          toast({ title: 'Latest changes kept', description: `${superseded} offline edit${superseded === 1 ? ' was' : 's were'} already applied or superseded.` });
        } else if (sent > 0) {
          toast({ title: 'Offline changes synced', description: `${sent} change${sent === 1 ? '' : 's'} saved.` });
        }
      } finally {
        sendingEditsRef.current = false;
      }
    };
    const trySend = () => {
      if (document.visibilityState === 'visible') void send();
    };
    trySend();
    const retry = window.setInterval(trySend, 30_000);
    window.addEventListener('online', trySend);
    document.addEventListener('visibilitychange', trySend);
    return () => {
      window.clearInterval(retry);
      window.removeEventListener('online', trySend);
      document.removeEventListener('visibilitychange', trySend);
    };
  }, [isAdmin, accessToken, userId, queryClient, fetchData, toast]);

  /**
   * Fetch one item's plot summary, which the list query deliberately skips.
   * Called when a detail dialog opens -- the only place it is displayed.
   */
  const loadItemDescription = useCallback(async (item: WatchlistItem) => {
    // movies and tv_shows number their rows independently, so a film and a
    // show can share an id. Keyed and matched on id alone, opening one wrote
    // its overview, trailer and credits onto the other, and the other never
    // loaded its own.
    const key = titleKey(item);
    if (item.descriptionLoaded || loadedDescriptionsRef.current.has(key)) return;
    loadedDescriptionsRef.current.add(key);

    const id = parseInt(item.id);
    const isMovie = item.category === 'Movies';
    const { data, error } = isMovie
      ? await supabase.from('movies')
        .select('overview, trailer_key, directors, top_cast, backdrop, cinema_facts')
        .eq('id', id)
        .maybeSingle()
      : await supabase.from('tv_shows')
        .select('overview, trailer_key, creators, top_cast, backdrop, cinema_facts')
        .eq('id', id)
        .maybeSingle();

    if (error) {
      // Allow a retry on the next open rather than leaving the panel blank.
      loadedDescriptionsRef.current.delete(key);
      console.error('Error loading description:', error);
      return;
    }

    const mapped = mapTitleDetailRow(data);
    setDetails((prev) =>
      prev.map((i) =>
        isSameTitle(i, item)
          ? {
            ...i,
            ...mapped,
            backdrop_url: i.backdrop_url ?? mapped.backdrop_url,
            descriptionLoaded: true,
          }
          : i,
      ),
    );
  }, [setDetails]);

  /**
   * Load a single show's episodes in full -- titles, air dates and runtimes --
   * and merge them into the item already in state. Called when a detail dialog
   * opens, so the page mount stays cheap.
   *
   * A no-op if the show has already been loaded.
   */
  const loadShowEpisodes = useCallback(async (showId: string) => {
    if (loadedShowsRef.current.has(showId)) return;
    loadedShowsRef.current.add(showId);

    const showIdNum = parseInt(showId);
    const firstQuery = await supabase
      .from('tv_show_seasons')
      .select(
        'id, trailer_key, tv_show_episodes (id, episode_number, title, release_date, runtime, watched, imdb_id, imdb_rating, tmdb_rating, tmdb_votes)',
      )
      .eq('tv_show_id', showIdNum);
    const { data, error } =
      firstQuery.error && EPISODE_SCORES_PATTERN.test(firstQuery.error.message)
        ? await supabase
            .from('tv_show_seasons')
            .select(
              'id, trailer_key, tv_show_episodes (id, episode_number, title, release_date, runtime, watched)',
            )
            .eq('tv_show_id', showIdNum)
        : firstQuery;

    if (error) {
      // Allow a retry on the next open rather than leaving the show blank.
      loadedShowsRef.current.delete(showId);
      console.error('Error loading episodes:', error);
      return;
    }

    /** One episode row as `loadShowEpisodes` selects it. */
    type LoadedEpisode = {
      episode_number: number;
      title: string | null;
      release_date: string | null;
      runtime: number | null;
      imdb_id?: string | null;
      imdb_rating?: number | null;
      tmdb_rating?: number | null;
      tmdb_votes?: number | null;
    };

    // season id -> its full episode rows, keyed by episode number
    const bySeason = new Map<number, Map<number, LoadedEpisode>>();
    // season id -> its trailer's YouTube key
    const trailerBySeason = new Map<number, string>();
    (data || []).forEach((season) => {
      const episodes: LoadedEpisode[] = season.tv_show_episodes || [];
      bySeason.set(
        season.id,
        new Map(
          episodes.map((ep) => [ep.episode_number, ep]),
        ),
      );
      if (season.trailer_key) trailerBySeason.set(season.id, season.trailer_key);
    });

    setDetails((prev) =>
      prev.map((item) => {
        if (!isShowWithId(item, showId)) return item;
        return {
          ...item,
          episodesLoaded: true,
          seasons: item.seasons?.map((season) => {
            const full = season.id ? bySeason.get(season.id) : undefined;
            if (!full) return season;
            return {
              ...season,
              trailer_key: season.id ? trailerBySeason.get(season.id) : undefined,
              episodes: season.episodes.map((ep) => {
                const row = full.get(ep.episode_number);
                if (!row) return ep;
                return {
                  ...ep,
                  title: row.title || `Episode ${ep.episode_number}`,
                  release_date: row.release_date || undefined,
                  runtime: row.runtime || undefined,
                  imdb_id: row.imdb_id ?? undefined,
                  imdb_rating: row.imdb_rating ?? undefined,
                  tmdb_rating: row.tmdb_rating ?? undefined,
                  tmdb_votes: row.tmdb_votes ?? undefined,
                };
              }),
            };
          }),
        };
      }),
    );
  }, [setDetails]);

  // Fetch sync log from Supabase via React Query (in-memory only, never
  // persisted to IndexedDB). Admin-only: `sync_log`'s RLS restricts reads to
  // is_admin(), and migration 20260905160000 revoked anon's table grant on it.
  // Caching it in React Query stops WatchlistProvider remounts from hitting
  // `sync_log` on every route switch back to /watchlist.
  const syncLogQuery = useQuery<SyncLogEntry[]>({
    queryKey: ['watchlist', 'sync-log'] as const,
    enabled: isAdmin,
    staleTime: 10 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.from('sync_log')
        .select('id, synced_at, sync_type, status, items_synced, error_message, duration_ms, shard, shard_count')
        .order('synced_at', { ascending: false })
        .limit(20);
      if (error) {
        console.error('Error fetching sync log:', error);
        return [];
      }
      return (data ?? []) as SyncLogEntry[];
    },
  });

  const syncLog = useMemo(() => (isAdmin ? syncLogQuery.data ?? [] : []), [isAdmin, syncLogQuery.data]);
  const lastSyncTime = useMemo(
    () => syncLog.find((e) => e.status === 'success')?.synced_at ?? null,
    [syncLog],
  );
  const lastAutoSyncTime = useMemo(
    () => syncLog.find((e) => e.sync_type === 'auto' && e.status === 'success')?.synced_at ?? null,
    [syncLog],
  );

  const fetchSyncLog = useCallback(async () => {
    if (!isAdmin) return;
    await queryClient.invalidateQueries({ queryKey: ['watchlist', 'sync-log'] });
  }, [isAdmin, queryClient]);

  useEffect(() => {
    void loadLibrary(false);
  }, [loadLibrary]);

  // The pill text is pure and tested in library-state (statusLabel), shared
  // with the shelf rule so the two never disagree.
  const getAutoStatus = useCallback((item: WatchlistItem) => statusLabel(item), []);

  const reportPersonalUpdateError = (error: unknown) => {
    toast({
      title: 'Could not save',
      description: navigator.onLine
        ? 'Your library change was not saved. Please try again.'
        : 'You are offline. This change needs a connection.',
      variant: 'destructive',
    });
    throw error;
  };

  /** Watched episodes and ratings are kept on the device when a write
   *  cannot reach the database; every other edit needs a connection. */
  const saveEpisodesWatched = async (ids: number[], watched: boolean, when?: WatchedWhen) => {
    const editedAt = Date.now();
    if (navigator.onLine) {
      try {
        await persistWatchedProgress(queryClient, ids, watched, when);
        forgetQueued(userId, { kind: 'episode', ids }, null, editedAt);
        return true;
      } catch (error) {
        if (!isNetworkFailure(error)) throw error;
      }
    }
    queueWatched('episode', ids, watched, when, userId, editedAt);
    keepForLater();
    return false;
  };

  const writeMovieWatched = async (id: number, watched: boolean, when?: WatchedWhen) => {
    // Any "when" but now goes through set_watched: the trigger stamps now()
    // whenever `watched` flips, so a client-sent watched_at cannot win.
    if (watched && when && when.mode !== 'now') {
      const { error: rpcError } = await supabase.rpc('set_watched', setWatchedArgs('movie', [id], true, when));
      if (rpcError) throw rpcError;
      const { data, error } = await supabase.from('movies').select('id, watched, watched_at').eq('id', id).single();
      if (error || !data) throw error ?? new Error('Movie update failed');
      return data;
    }
    const { data, error } = await supabase
      .from('movies')
      .update({ watched })
      .eq('id', id)
      .select('id, watched, watched_at')
      .single();
    if (error || !data) throw error ?? new Error('Movie update failed');
    return data;
  };

  const setMovieWatched = async (item: WatchlistItem, watched: boolean, when?: WatchedWhen) => {
    const prevSnapshot = {
      watched: item.watched,
      watched_at: item.watched_at,
      last_activity_at: item.last_activity_at,
    };
    const restoreMovie = () => {
      setWatchlist((prev) =>
        prev.map((row) =>
          row.category === item.category && row.id === item.id
            ? { ...row, ...prevSnapshot }
            : row,
        ),
      );
    };
    try {
      if (!isAdmin || item.category !== 'Movies') throw new Error('Movie update unavailable');
      const id = Number(item.id);
      const editedAt = Date.now();
      const optimisticWatchedAt = !watched
        ? null
        : when?.mode === 'unknown'
          ? null
          : when?.mode === 'release'
            ? item.release_date ?? null
            : when?.mode === 'at'
              ? localNoonIso(when.date)
              : new Date().toISOString();
      if (navigator.onLine) {
        setWatchlist((prev) =>
          prev.map((row) =>
            row.category === item.category && row.id === item.id
              ? { ...row, watched, watched_at: optimisticWatchedAt, ...touchedNow() }
              : row,
          ),
        );
      }
      let updated: { watched: boolean; watched_at: string | null } | null = null;
      if (navigator.onLine) {
        try {
          updated = await writeMovieWatched(id, watched, when);
          forgetQueued(userId, { kind: 'movie', ids: [id] }, null, editedAt);
        } catch (error) {
          if (!isNetworkFailure(error)) throw error;
        }
      }
      if (!updated) {
        restoreMovie();
        queueWatched('movie', [id], watched, when, userId, editedAt);
        keepForLater();
        return;
      }
      const { watched: nextWatched, watched_at } = updated;
      if (nextWatched !== watched || watched_at !== optimisticWatchedAt) {
        setWatchlist((prev) =>
          prev.map((row) =>
            row.category === item.category && row.id === item.id
              ? { ...row, watched: nextWatched, watched_at }
              : row,
          ),
        );
      }
      void invalidateWatchDerived(queryClient);
    } catch (error) {
      restoreMovie();
      reportPersonalUpdateError(error);
    }
  };

  const setLibraryState = async (item: WatchlistItem, library_state: LibraryState) => {
    const prevState = item.library_state;
    const prevActivity = item.last_activity_at;
    try {
      if (!isAdmin || !isLibraryState(library_state, item.category)) throw new Error('Library update unavailable');
      setWatchlist((prev) =>
        prev.map((row) =>
          row.category === item.category && row.id === item.id
            ? { ...row, library_state, ...touchedNow() }
            : row,
        ),
      );
      const table = item.category === 'Movies' ? 'movies' : 'tv_shows';
      const { data, error } = await supabase.from(table).update({ library_state }).eq('id', Number(item.id)).select('id').single();
      if (error || !data) throw error ?? new Error('Library update failed');
      void invalidateWatchDerived(queryClient);
    } catch (error) {
      setWatchlist((prev) =>
        prev.map((row) =>
          row.category === item.category && row.id === item.id
            ? { ...row, library_state: prevState, last_activity_at: prevActivity }
            : row,
        ),
      );
      reportPersonalUpdateError(error);
    }
  };

  const setFranchise = async (item: WatchlistItem, rawFranchise: string | null) => {
    const prevFranchise = item.franchise;
    try {
      if (!isAdmin) throw new Error('Library update unavailable');
      const franchise = rawFranchise?.trim() || null;
      setWatchlist((prev) =>
        prev.map((row) =>
          row.category === item.category && row.id === item.id
            ? { ...row, franchise }
            : row,
        ),
      );
      const table = item.category === 'Movies' ? 'movies' : 'tv_shows';
      const { data, error } = await supabase.from(table).update({ franchise }).eq('id', Number(item.id)).select('id').single();
      if (error || !data) throw error ?? new Error('Franchise update failed');
    } catch (error) {
      setWatchlist((prev) =>
        prev.map((row) =>
          row.category === item.category && row.id === item.id
            ? { ...row, franchise: prevFranchise }
            : row,
        ),
      );
      reportPersonalUpdateError(error);
    }
  };

  const editAdditionalFranchise = async (item: WatchlistItem, name: string, add: boolean) => {
    try {
      if (!isAdmin || (item.category !== 'Movies' && item.category !== 'TV Shows')) throw new Error('Library update unavailable');
      const trimmedName = name.trim();
      if (!trimmedName || trimmedName.length > 80) throw new Error('Invalid franchise name');
      const { data: additional_franchises, error } = await supabase.rpc('edit_watchlist_franchise_membership', {
        p_media_type: item.category === 'Movies' ? 'movie' : 'tv',
        p_id: Number(item.id),
        p_name: trimmedName,
        p_add: add,
      });
      if (error || !additional_franchises) throw error ?? new Error('Franchise update failed');
      setWatchlist((prev) => prev.map((row) => row.category === item.category && row.id === item.id
        ? { ...row, additional_franchises } : row));
    } catch (error) { reportPersonalUpdateError(error); }
  };

  /**
   * Joins or parts a show in the database, has the sync fill in what moved,
   * and reads the library again. Only the database step is an edit to guard:
   * the read below would wait for ever for a save it was part of.
   */
  const changeParts = async (item: WatchlistItem, change: () => PromiseLike<{ data: number | null | undefined; error: unknown }>) => {
    let partedId: number | null | undefined;
    try {
      if (!isAdmin || item.category !== 'TV Shows') throw new Error('Library update unavailable');
      const { data, error } = await librarySaves.save(async () => change());
      if (error) throw error;
      partedId = data;
    } catch (error) { reportPersonalUpdateError(error); }
    // Both parts need a refresh, and the server admits one sync at a time.
    let incomplete = false;
    for (const id of new Set([Number(item.id), partedId])) {
      if (!id) continue;
      const { error } = await supabase.functions.invoke('watchlist-cron-sync', { body: { category: 'TV Shows', id } });
      if (error) incomplete = true;
    }
    if (incomplete) {
      toast({ title: 'Episodes still to come', description: 'The next sync brings them.' });
    }
    await Promise.all([
      fetchData(),
      invalidateWatchDerived(queryClient),
      queryClient.invalidateQueries({ queryKey: watchlistRatingsQuery.queryKey }, { throwOnError: false }),
      queryClient.invalidateQueries({ queryKey: scheduleQuery.queryKey }, { throwOnError: false }),
      queryClient.invalidateQueries({ queryKey: rewatchesQuery.queryKey }, { throwOnError: false }),
      queryClient.invalidateQueries({ queryKey: notesQuery.queryKey }, { throwOnError: false }),
    ]);
  };

  const joinShow = (item: WatchlistItem, show: { tmdb_id: number; title: string }) =>
    changeParts(item, () => supabase.rpc('join_tv_show', { p_id: Number(item.id), p_tmdb_id: show.tmdb_id, p_title: show.title }));

  const partShow = (item: WatchlistItem, tmdbId: number) =>
    changeParts(item, () => supabase.rpc('part_tv_show', { p_id: Number(item.id), p_tmdb_id: tmdbId }));

  const setSeriesStatus = async (item: WatchlistItem, status: NonNullable<WatchlistItem['series_status']>) => {
    try {
      if (!isAdmin || item.category !== 'TV Shows') throw new Error('Status update unavailable');
      const { data, error } = await supabase.from('tv_shows')
        .update({ status }).eq('id', Number(item.id)).select('id').single();
      if (error || !data) throw error ?? new Error('Status update failed');
      setWatchlist((prev) => prev.map((row) => row.category === 'TV Shows' && row.id === item.id
        ? { ...row, status, series_status: status } : row));
      await invalidateWatchDerived(queryClient);
    } catch (error) { reportPersonalUpdateError(error); }
  };

  // Scores live in the owner-only watchlist_ratings table, one row per
  // title, season or episode. The library itself never carries them; they
  // are laid on at render (applyRatings) from their own query, so they are
  // never in the public library cache.
  const pendingRatings = useRef(new Map<string, RatingTarget>());
  const ratingWrites = useRef(0);
  const reconcileRatings = useRef(false);
  const setPersonalRating = async (item: WatchlistItem, personal_rating: number | null, seasonNumber?: number, episodeNumber?: number) => {
    const confirmed = beginSave('Watchlist');
    let restoreRatings: (() => void) | undefined;
    let finish: (() => void) | undefined;
    try {
      if (!isAdmin || !isValidPersonalRating(personal_rating)) throw new Error('Invalid rating');
      if (episodeNumber !== undefined && seasonNumber === undefined) throw new Error('Season required');
      const current = watchlist.find((row) => isSameTitle(row, item));
      if (!current) throw new Error('Title unavailable');
      const season = current.seasons?.find((row) => row.season_number === seasonNumber);
      const episode = season?.episodes.find((row) => row.episode_number === episodeNumber);
      if (seasonNumber !== undefined && item.category !== 'TV Shows') throw new Error('Rating target unavailable');
      const targetId = episodeNumber !== undefined ? episode?.id : seasonNumber !== undefined ? season?.id : Number(item.id);
      if (!targetId) throw new Error('Rating target unavailable');
      const target: RatingTarget = episodeNumber !== undefined
        ? { episode_id: targetId }
        : seasonNumber !== undefined
          ? { season_id: targetId }
          : item.category === 'Movies' ? { movie_id: targetId } : { tv_show_id: targetId };
      if (!userId) throw new Error('Missing rating owner');
      // A later edit can repeat the same value, including a second clear.
      const key = JSON.stringify(target);
      ratingWrites.current++;
      if (pendingRatings.current.has(key)) reconcileRatings.current = true;
      pendingRatings.current.set(key, target);
      const isLatest = () => pendingRatings.current.get(key) === target;
      finish = () => {
        if (isLatest()) pendingRatings.current.delete(key);
        if (--ratingWrites.current === 0 && reconcileRatings.current) {
          reconcileRatings.current = false;
          const filter = { queryKey: watchlistRatingsQuery.queryKey };
          void queryClient.cancelQueries(filter).then(() => queryClient.invalidateQueries(filter));
        }
      };
      const editedAt = Date.now();
      const before = queryClient.getQueryData(watchlistRatingsQuery.queryKey);
      if (navigator.onLine && !before) reconcileRatings.current = true;
      if (navigator.onLine && before) {
        // Never turn a single rating into a complete cached library.
        void queryClient.cancelQueries({ queryKey: watchlistRatingsQuery.queryKey });
        queryClient.setQueryData(watchlistRatingsQuery.queryKey, withRating(before, target, personal_rating));
        restoreRatings = () => {
          if (!isLatest()) return;
          queryClient.setQueryData(watchlistRatingsQuery.queryKey, (rows) =>
            rows && rollbackRating(rows, before, target, personal_rating),
          );
        };
      }
      const write = navigator.onLine ? await saveRating(userId, target, personal_rating, editedAt) : null;
      if (!isLatest()) return;
      if (!write || isNetworkFailure(write.error)) {
        restoreRatings?.();
        queueRating(target, personal_rating, userId, editedAt);
        keepForLater();
        return;
      }
      if (write.error) throw write.error;
      if (write.data > 0) confirmed();
      forgetQueued(userId, null, target, editedAt);
      if (write.data === 0) reconcileRatings.current = true;
    } catch (error) {
      restoreRatings?.();
      reportPersonalUpdateError(error);
    } finally {
      finish?.();
    }
  };

  const {
    addWatchlistItem, isAddPending, removeWatchlistItem, addFavourite, removeFavourite,
  } = createAdditions({
    watchlist, favourites, setWatchlist, setFavourites, pendingAddKeys, setPendingAddKeys, loadedShowsRef,
    queryClient, toast,
  });

  const markEpisodesWatched = (ids: number[], watched: boolean, when?: WatchedWhen) => {
    const entries = queuedWatches('episode', ids, watched, when);
    const edits = { watched: Object.fromEntries(entries.map((entry) => [entry.id, entry])), ratings: {} };
    setWatchlist((previous) => withOfflineEdits(previous, edits));
  };

  /** The series' latest watch, re-read after a watched write: the database
   *  stamps episode dates, and an unwatch can move it back or clear it. A
   *  failed read leaves the old date; the next library read corrects it. */
  const showWatchedAtReads = useRef(new Map<string, number>());
  const refreshShowWatchedAt = async (showId: string) => {
    // Quick toggles on one show fire overlapping reads; only the latest one
    // applies, so an older reply cannot bring back a date just undone.
    const read = (showWatchedAtReads.current.get(showId) ?? 0) + 1;
    showWatchedAtReads.current.set(showId, read);
    const { data, error } = await supabase
      .from('watchlist_show_last_watched')
      .select('last_watched_at')
      .eq('tv_show_id', Number(showId))
      .maybeSingle();
    if (error || showWatchedAtReads.current.get(showId) !== read) return;
    const watchedAt = data?.last_watched_at ?? null;
    setWatchlist((prev) => {
      const current = prev.find((show) => isShowWithId(show, showId));
      if (!current || current.watched_at === watchedAt) return prev;
      return prev.map((show) => isShowWithId(show, showId) ? { ...show, watched_at: watchedAt } : show);
    });
  };

  const toggleEpisodeWatched = async (
    showId: string,
    seasonNumber: number,
    episodeNumber: number,
    watched?: boolean,
  ) => {
    if (!isAdmin) return false;
    const episodeKey = `${showId}-s${seasonNumber}-e${episodeNumber}`;
    const nextWatched = watched ?? !watchedEpisodes.has(episodeKey);
    const show = watchlist.find((s) => isShowWithId(s, showId));
    const restoreShow = () => {
      if (!show) return;
      setWatchlist((prev) => prev.map((row) => isShowWithId(row, showId) ? show : row));
    };

    try {
      const season = show?.seasons?.find(
        (s) => s.season_number === seasonNumber,
      );
      const episode = season?.episodes.find(
        (e) => e.episode_number === episodeNumber,
      );
      if (!episode?.id) throw new Error('Missing episode id');
      if (navigator.onLine) {
        markEpisodesWatched([episode.id], nextWatched);
      }
      if (await saveEpisodesWatched([episode.id], nextWatched)) {
        void refreshShowWatchedAt(showId);
      } else {
        // Offline queue owns the pending visual overlay via withOfflineEdits.
        restoreShow();
      }
      return true;
    } catch (error) {
      restoreShow();
      console.error(error);
      toast({ title: 'Error', description: 'Failed to update watched progress', variant: 'destructive' });
      return false;
    }
  };

  const isEpisodeWatched = (
    showId: string,
    seasonNumber: number,
    episodeNumber: number,
  ) => {
    return watchedEpisodes.has(`${showId}-s${seasonNumber}-e${episodeNumber}`);
  };

  const isSeasonWatched = (showId: string, season: Season) => {
    return season.episodes.every((ep) =>
      isEpisodeWatched(showId, season.season_number, ep.episode_number),
    );
  };

  const toggleSeasonWatched = async (
    showId: string,
    seasonNumber: number,
    when?: WatchedWhen,
  ) => {
    if (!isAdmin) return;
    const show = watchlist.find((s) => isShowWithId(s, showId));
    const season = show?.seasons?.find((s) => s.season_number === seasonNumber);
    const change = seasonToggle(season?.episodes ?? [], (ep) => isEpisodeWatched(showId, seasonNumber, ep.episode_number));
    if (!change) return;
    const nextWatched = change.watched;
    const restoreShow = () => {
      if (!show) return;
      setWatchlist((prev) => prev.map((row) => isShowWithId(row, showId) ? show : row));
    };

    try {
      const ids = change.episodes.map((ep) => {
        if (!ep.id) throw new Error('Missing episode id');
        return ep.id;
      });
      if (navigator.onLine) {
        markEpisodesWatched(ids, nextWatched, when);
      }
      if (await saveEpisodesWatched(ids, nextWatched, when)) {
        void refreshShowWatchedAt(showId);
      } else {
        restoreShow();
      }
    } catch (error) {
      restoreShow();
      console.error('Error toggling season watched:', error);
      toast({ title: 'Error', description: 'Failed to update watched progress', variant: 'destructive' });
    }
  };

  const setWatchedDates = async (kind: 'episode' | 'movie', ids: number[], watchedAt: string | null) => {
    if (!isAdmin) throw new Error('Not signed in as admin');
    if (ids.length === 0) return;
    if (watchedAt !== null && Date.parse(watchedAt) > Date.now() + 24 * 60 * 60 * 1000) {
      throw new Error('A watch date cannot be in the future');
    }
    // Only watched_at is in the SET list, so the trigger that stamps now()
    // on a watched flip does not fire; `.eq('watched', true)` keeps a date
    // off a row that is not watched.
    const { data, error } = kind === 'movie'
      ? await supabase.from('movies').update({ watched_at: watchedAt })
        .in('id', ids).eq('watched', true).select('id')
      : await supabase.from('tv_show_episodes').update({ watched_at: watchedAt })
        .in('id', ids).eq('watched', true).select('id');
    if (error) throw error;
    if ((data?.length ?? 0) !== new Set(ids).size) {
      throw new Error('Some of these are no longer marked watched');
    }
    setWatchlist((prev) => withWatchedDate(prev, kind, ids, watchedAt, touchedNow()));
  };

  const {
    syncWatchlist, syncSingleItem, syncFavouriteFacts, cancelSync,
  } = createSync({
    watchlist, favourites, setWatchlist, setFavourites, syncing, setSyncing, setSyncProgress, setSyncStep,
    setNextAutoSyncTime, startSyncCooldown, syncCancelRef, loadedShowsRef, loadedDescriptionsRef, fetchData,
    fetchSyncLog, queryClient, toast,
  });

  // There is deliberately no client-side auto-sync here any more.
  //
  // It used to fire whenever an admin opened the page and no successful sync
  // had happened since the most recent local 6 AM, logging as sync_type
  // 'daily'. Once the pg_cron job became reliable that only produced
  // duplicate syncs at arbitrary times -- 21:34, 06:06, 09:37 -- which is
  // what made the sync history look erratic. The cron
  // (watchlist-cron-sync, logged as 'auto') is the scheduled path; the
  // Sync Updates button is the manual one.

  // Every edit to the library's own rows goes through the gate, so a refresh
  // that overlaps it cannot take it off the screen. Ratings have their own query.
  // One that ends after the page was left can no longer reach this state or the
  // cache, so the cache is marked old and the next visit reads the database.
  const saving = <A extends unknown[], T>(edit: (...args: A) => Promise<T>) => (...args: A) =>
    librarySaves.save(async () => {
      try {
        return await edit(...args);
      } finally {
        if (!mountedRef.current) {
          void queryClient.invalidateQueries({ queryKey: watchlistLibraryQuery.queryKey, refetchType: 'none' });
        }
      }
    });
  const stableSyncWatchlist = useStableCallback(syncWatchlist);
  const stableSyncSingleItem = useStableCallback(syncSingleItem);
  const stableSyncFavouriteFacts = useStableCallback(syncFavouriteFacts);
  const stableCancelSync = useStableCallback(cancelSync);
  const stableAddWatchlistItem = useStableCallback(saving(addWatchlistItem));
  const stableIsAddPending = useStableCallback(isAddPending);
  const stableSetMovieWatched = useStableCallback(saving(setMovieWatched));
  const stableSetLibraryState = useStableCallback(saving(setLibraryState));
  const stableSetFranchise = useStableCallback(saving(setFranchise));
  const stableEditAdditionalFranchise = useStableCallback(saving(editAdditionalFranchise));
  const stableJoinShow = useStableCallback(joinShow);
  const stablePartShow = useStableCallback(partShow);
  const stableSetSeriesStatus = useStableCallback(saving(setSeriesStatus));
  const stableSetPersonalRating = useStableCallback(setPersonalRating);
  const stableRemoveWatchlistItem = useStableCallback(saving(removeWatchlistItem));
  const stableAddFavourite = useStableCallback(saving(addFavourite));
  const stableRemoveFavourite = useStableCallback(saving(removeFavourite));
  const stableToggleEpisodeWatched = useStableCallback(saving(toggleEpisodeWatched));
  const stableToggleSeasonWatched = useStableCallback(saving(toggleSeasonWatched));
  const stableIsEpisodeWatched = useStableCallback(isEpisodeWatched);
  const stableIsSeasonWatched = useStableCallback(isSeasonWatched);
  const stableSetWatchedDates = useStableCallback(saving(setWatchedDates));

  // The owner's scores, public since 2026-11-18 (the owner's choice): every
  // visitor reads them and sees them beside TMDB's; only the admin writes.
  const ratings = useQuery(watchlistRatingsQuery);
  const { subscribedPlatforms, toggleSubscription } = useWatchlistSubscriptions();
  // Scores kept offline are laid over each read until they are sent. The
  // queue changes only with a write, and every write sets the ratings data.
  const ratedWatchlist = useMemo(
    () => applyRatings(displayedWatchlist, withQueuedRatings(ratings.data ?? [], edits)),
    [ratings.data, displayedWatchlist, edits],
  );
  const ratingsStatus: WatchlistContextType['ratingsStatus'] = isAuthLoading
    ? 'loading'
    // Scores already in stay usable when a background refetch fails.
    : ratings.data !== undefined ? 'ready' : ratings.isError ? 'failed' : 'loading';

  const value = useMemo(
    () => ({
      watchlist: ratedWatchlist,
      favourites,
      loading,
      syncing,
      syncProgress,
      syncStep,
      syncAvailableAt,
      lastSyncTime,
      lastAutoSyncTime,
      nextAutoSyncTime,
      syncLog,
      autoSyncEnabled,
      syncWatchlist: stableSyncWatchlist,
      syncSingleItem: stableSyncSingleItem,
      syncFavouriteFacts: stableSyncFavouriteFacts,
      cancelSync: stableCancelSync,
      addWatchlistItem: stableAddWatchlistItem,
      isAddPending: stableIsAddPending,
      removeWatchlistItem: stableRemoveWatchlistItem,
      setMovieWatched: stableSetMovieWatched,
      setLibraryState: stableSetLibraryState,
      setFranchise: stableSetFranchise,
      editAdditionalFranchise: stableEditAdditionalFranchise,
      setSeriesStatus: stableSetSeriesStatus,
      joinShow: stableJoinShow,
      partShow: stablePartShow,
      setPersonalRating: stableSetPersonalRating,
      ratingsStatus,
      addFavourite: stableAddFavourite,
      removeFavourite: stableRemoveFavourite,
      toggleEpisodeWatched: stableToggleEpisodeWatched,
      toggleSeasonWatched: stableToggleSeasonWatched,
      isEpisodeWatched: stableIsEpisodeWatched,
      isSeasonWatched: stableIsSeasonWatched,
      setWatchedDates: stableSetWatchedDates,
      getAutoStatus,
      loadShowEpisodes,
      loadItemDescription,
      fetchData,
      subscribedPlatforms,
      toggleSubscription,
    }),
    [
      ratedWatchlist,
      favourites,
      loading,
      syncing,
      syncProgress,
      syncStep,
      syncAvailableAt,
      lastSyncTime,
      lastAutoSyncTime,
      nextAutoSyncTime,
      syncLog,
      autoSyncEnabled,
      stableSyncWatchlist,
      stableSyncSingleItem,
      stableSyncFavouriteFacts,
      stableCancelSync,
      stableAddWatchlistItem,
      stableIsAddPending,
      stableRemoveWatchlistItem,
      stableSetMovieWatched,
      stableSetLibraryState,
      stableSetFranchise,
      stableEditAdditionalFranchise,
      stableSetSeriesStatus,
      stableJoinShow,
      stablePartShow,
      stableSetPersonalRating,
      ratingsStatus,
      stableAddFavourite,
      stableRemoveFavourite,
      stableToggleEpisodeWatched,
      stableToggleSeasonWatched,
      stableIsEpisodeWatched,
      stableIsSeasonWatched,
      stableSetWatchedDates,
      getAutoStatus,
      loadShowEpisodes,
      loadItemDescription,
      fetchData,
      subscribedPlatforms,
      toggleSubscription,
    ],
  );

  return (
    <WatchlistContext.Provider value={value}>
      {children}
    </WatchlistContext.Provider>
  );
};

export const useWatchlistContext = () => {
  const context = useContext(WatchlistContext);
  if (!context)
    throw new Error(
      'useWatchlistContext must be used within a WatchlistProvider',
    );
  return context;
};
