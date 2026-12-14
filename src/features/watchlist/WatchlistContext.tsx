import React, {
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
import { FunctionsHttpError } from '@supabase/supabase-js';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { invalidateWatchDerived, persistWatchedProgress } from './up-next-query';
import { watchedEpisodeKeys, watchlistLibraryQuery, type WatchlistLibrary } from './library-query';
import { EPISODE_SCORES_PATTERN, mapTitleDetailRow, mergeTitleDetails, titleDetailsQuery, withoutTitleDetails } from './title-details-query';
import { waitForPublicQueryRestore } from '@/lib/query-cache-persistence';
import { beginSave, usedPreload } from '@/lib/load-metrics';
import { useToast } from '@/hooks/use-toast';
import { useCooldown } from '@/hooks/useCooldown';
import { supabase } from '@/integrations/supabase/client';
import { selectAllPages } from '@/integrations/supabase/select-all-pages';
import {
  normalizeEpisodeGroup,
  pickSeasonEpisodeGroup,
  shouldProbeEpisodeGroups,
  type NormalizedGroupSeason,
  type TmdbEpisodeGroupDetail,
  type TmdbEpisodeGroupSummary,
} from '../../../supabase/functions/_shared/episode-groups';
import type { TMDBDetails, TMDBSeasonDetails, TMDBSeasonSummary } from './tmdb-types';
import { missingCategoryColumns } from './category-schema';
import { isSameTitle, isScheduleFor, isShowWithId, titleKey, type TitleRef } from './title-ref';
import { scheduleQuery } from './useSchedule';
import { prefersSavedData, whenIdle } from '@/lib/idle';
import { discoveryLoading } from './discovery-idle';
import { inChunks } from '@/lib/in-chunks';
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
import { pickTrailerKey, TRAILER_VIDEO_PARAMS } from './trailer';
import { pickTmdbEpisodeScores } from './tmdb-score';
import { localNoonIso, setWatchedArgs, type WatchedWhen } from './watched-when';
import {
  resolveFavouriteCategory,
  type FavouriteCategory,
  type TmdbFacts,
} from './favourite-category';

import { useAuth } from '@/contexts/AuthContext';
import { useWatchlistSubscriptions } from './useWatchlistSubscriptions';
import type { TrackedPlatform } from './subscriptions';
import { releaseYear } from './watchlist-utils';
import { isLibraryState, isValidPersonalRating, type LibraryState, statusLabel } from './library-state';
import {
  FAVOURITE_FACTS_BATCH,
  fetchTMDBProxy,
  getNextAutoSync,
  hasAirDate,
  readFunctionError,
  touchedNow,
  useStableCallback,
  type AiredEpisode,
  type ServerSyncResult,
  type SyncLogEntry,
} from './watchlist-sync-helpers';

export {
  FAVOURITE_FACTS_BATCH,
  fetchTMDBProxy,
  getNextAutoSync,
  hasAirDate,
  readFunctionError,
  touchedNow,
  useStableCallback,
  type AiredEpisode,
  type ServerSyncResult,
  type SyncLogEntry,
};

export interface Episode {
  personal_rating?: number | null;
  id?: number;
  episode_number: number;
  /**
   * Empty until the show's episodes are loaded in full. The grid only needs
   * episode_number and watched to compute a status badge; titles, runtimes
   * and air dates arrive when a detail dialog opens.
   */
  title: string;
  release_date?: string;
  runtime?: number;
  watched?: boolean;
  watched_at?: string | null;
  imdb_id?: string;
  imdb_rating?: number;
  tmdb_rating?: number;
  tmdb_votes?: number;
}

export interface Season {
  personal_rating?: number | null;
  id?: number;
  season_number: number;
  release_date?: string;
  episodes: Episode[];
  watched?: boolean;
  /** YouTube key of this season's trailer. Loaded with the episodes. */
  trailer_key?: string;
}

export interface WatchlistItem {
  announced?: boolean;
  cinema_facts?: import('../../../supabase/functions/_shared/cinema-facts').CinemaFacts;
  watched?: boolean;
  watched_at?: string | null;
  library_state?: LibraryState;
  personal_rating?: number | null;
  id: string;
  title: string;
  category: 'TV Shows' | 'Movies' | 'Upcoming';
  status?: string;
  description?: string;
  year?: number;
  runtime?: number;
  genres?: string[];
  genre_ids?: number[] | null;
  original_language?: string | null;
  origin_country?: string[] | null;
  image_url?: string;
  backdrop_url?: string;
  link?: string;
  created_at: string;
  streaming_platform?: string;
  streaming_platforms?: string[] | null;
  watch_links?: Record<string, string> | null;
  tmdb_id?: number;
  release_date?: string;
  seasons?: Season[];
  /** False until loadShowEpisodes has filled in the full episode rows. */
  episodesLoaded?: boolean;
  /**
   * False until loadItemDescription has fetched `overview`. Distinguishes
   * "not fetched yet" from "genuinely has no description", which matters
   * because the sync uses a missing description as a signal.
   */
  descriptionLoaded?: boolean;
  /**
   * YouTube key of the title's trailer, picked from TMDB's videos by the
   * sync. Loaded with the description, since only the detail view shows it.
   */
  trailer_key?: string;
  /**
   * Directors (films), creators (shows) and the top three billed actors,
   * from TMDB credits. Loaded with the description, since only the detail
   * view shows them.
   */
  directors?: string[];
  creators?: string[];
  top_cast?: string[];
  // TMDB returns the US spelling ('Canceled'); 'Cancelled' is kept for any
  // pre-existing stored rows using the British spelling.
  series_status?:
    'Returning Series' | 'In Production' | 'Ended' | 'Canceled' | 'Cancelled';
  /** OMDb scores, filled by the nightly sync; each absent when unknown. */
  imdb_id?: string;
  imdb_rating?: number;
  imdb_votes?: number;
  tmdb_rating?: number;
  tmdb_votes?: number;
  rt_score?: number;
  metascore?: number;
  /** Wikidata's page paths for the score links (`m/<slug>`, `movie/<slug>`); absent when unknown. */
  rt_id?: string;
  metacritic_id?: string;
  /** Films only: the TMDB collection (film series) it belongs to. */
  collection_id?: number;
  collection_name?: string;
  /** Custom franchise name stored directly in Supabase (movies + tv_shows). */
  franchise?: string | null;
  /** Extra custom groups; a title can appear in several Library Franchises. */
  additional_franchises?: string[];
  /**
   * When the owner last added, watched or re-filed this title, stamped by a
   * database trigger (never by the sync). Null for a title untouched since
   * the column was added; Discover then falls back to row-id order.
   */
  last_activity_at?: string | null;
}

export type { FavouriteCategory } from './favourite-category';

export interface FavouriteItem {
  id: string;
  title: string;
  poster?: string;
  media_type: 'movie' | 'tv';
  tmdb_id?: number;
  created_at: string;
  /**
   * The bucket the grid groups by, *resolved* rather than stored: derived
   * from the TMDB facts below, and only falling back to the row's stored
   * `category` string when a row predates the facts columns. Nothing writes
   * this field directly.
   */
  category: FavouriteCategory;
  /** The stored TMDB facts the bucket is derived from. Null until synced. */
  facts: TmdbFacts;
}

/** What an add flow supplies. `category` is resolved, so it is not in here. */
export interface NewFavourite {
  title: string;
  poster?: string;
  media_type: 'movie' | 'tv';
  tmdb_id?: number;
  /**
   * The TMDB facts, when the add flow has them -- the favourites search does,
   * because `search/tv` and `search/movie` already return them. The
   * watchlist-to-favourites move does not, and relies on `category` below
   * until the facts sync reaches the row.
   */
  facts?: TmdbFacts;
  /**
   * Fallback bucket written to the legacy `category` column. Read only when
   * the facts are too thin to derive from, so it is a starting guess rather
   * than a decision.
   */
  category?: FavouriteCategory;
}

export interface AddWatchlistOptions {
  quiet?: boolean;
  skipRefresh?: boolean;
  /** When an item added as watched was watched; absent means now. */
  watchedWhen?: WatchedWhen;
  /** Pre-fetched TMDB seasons so TV adds do not refetch `tv/{id}`. */
  seasons?: TMDBSeasonSummary[];
}

interface WatchlistContextType {
  watchlist: WatchlistItem[];
  favourites: FavouriteItem[];
  loading: boolean;
  syncing: boolean;
  /**
   * Percent done while syncing favourite facts. Null while a library sync
   * runs server-side, which reports nothing until it finishes.
   */
  syncProgress: number | null;
  /** Short step label for sharded server syncs (e.g. "1/3"). */
  syncStep: string | null;
  /** When the server's cooldown on a full sync ends; null when none is known. */
  syncAvailableAt: number | null;
  lastSyncTime: string | null;
  lastAutoSyncTime: string | null;
  nextAutoSyncTime: string;
  syncLog: SyncLogEntry[];
  autoSyncEnabled: boolean;
  syncWatchlist: () => Promise<void>;
  syncSingleItem: (ref: TitleRef) => Promise<void>;
  cancelSync: () => void;
  /** Resolves true once the title is in the library. `quiet` drops the
   *  success toast and `skipRefresh` the library re-read, for a batch (the
   *  import) that refreshes once at the end. */
  addWatchlistItem: (
    item: Omit<WatchlistItem, 'id' | 'created_at'>,
    options?: AddWatchlistOptions,
  ) => Promise<boolean>;
  isAddPending: (item: {
    tmdb_id?: number;
    title: string;
    category: string;
  }) => boolean;
  removeWatchlistItem: (ref: TitleRef) => Promise<void>;
  /** `when` says when it was watched (see set_watched); absent means now. */
  setMovieWatched: (item: WatchlistItem, watched: boolean, when?: WatchedWhen) => Promise<void>;
  setLibraryState: (item: WatchlistItem, state: LibraryState) => Promise<void>;
  setFranchise: (item: WatchlistItem, franchise: string | null) => Promise<void>;
  editAdditionalFranchise: (item: WatchlistItem, name: string, add: boolean) => Promise<void>;
  setSeriesStatus: (item: WatchlistItem, status: NonNullable<WatchlistItem['series_status']>) => Promise<void>;
  setPersonalRating: (item: WatchlistItem, rating: number | null, seasonNumber?: number, episodeNumber?: number) => Promise<void>;
  /**
   * Whether the owner's scores are in. `ready` too when there are none to
   * wait for (a visitor). Rating controls show only when ready, so a failed
   * read is never mistaken for "nothing rated".
   */
  ratingsStatus: 'loading' | 'ready' | 'failed';
  addFavourite: (item: NewFavourite) => Promise<void>;
  /** Fills in missing TMDB facts on existing favourites. Admin-only. */
  syncFavouriteFacts: () => Promise<void>;
  removeFavourite: (id: string) => Promise<void>;
  toggleEpisodeWatched: (
    showId: string,
    seasonNumber: number,
    episodeNumber: number,
  ) => Promise<void>;
  /** `when` applies only when marking watched; unmarking clears the date. */
  toggleSeasonWatched: (
    showId: string,
    seasonNumber: number,
    when?: WatchedWhen,
  ) => Promise<void>;
  /** Corrects when already-watched rows were watched; null = unknown. One
   *  update for all the ids; rejects (no toast) if any row was not changed,
   *  so the caller can keep its form open and say so. */
  setWatchedDates: (kind: 'episode' | 'movie', ids: number[], watchedAt: string | null) => Promise<void>;
  isEpisodeWatched: (
    showId: string,
    seasonNumber: number,
    episodeNumber: number,
  ) => boolean;
  isSeasonWatched: (showId: string, season: Season) => boolean;
  getAutoStatus: (item: WatchlistItem) => string;
  loadShowEpisodes: (showId: string) => Promise<void>;
  loadItemDescription: (item: WatchlistItem) => Promise<void>;
  fetchData: () => Promise<void>;
  /** Owner-only active streaming services; null for signed-out visitors. */
  subscribedPlatforms: ReadonlySet<string> | null;
  toggleSubscription: (platform: TrackedPlatform) => Promise<void>;
}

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
      const library = queryClient.fetchQuery(
        force ? { ...watchlistLibraryQuery, staleTime: 0 } : watchlistLibraryQuery,
      );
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

  const addItemKey = (item: {
    tmdb_id?: number;
    title: string;
    category: string;
  }) => `${item.category}:${item.tmdb_id ?? item.title.toLowerCase()}`;

  const addWatchlistItem = async (
    item: Omit<WatchlistItem, 'id' | 'created_at'>,
    options: AddWatchlistOptions = {},
  ): Promise<boolean> => {
    const exists = watchlist.find(
      (i) =>
        (item.tmdb_id && i.tmdb_id === item.tmdb_id && i.category === item.category) ||
        (i.title.toLowerCase() === item.title.toLowerCase() &&
          i.category === item.category),
    );
    if (exists) {
      if (!options.quiet) {
        toast({
          title: 'Already in Watchlist',
          description: `"${item.title}" is already in your ${item.category} list.`,
        });
      }
      return true;
    }

    const key = addItemKey(item);
    if (pendingAddKeys.has(key)) return false; // already in flight -- ignore double-click
    setPendingAddKeys((prev) => new Set(prev).add(key));

    // "Seen it" watched now: the insert trigger stamps watched_at. Any other
    // "when" inserts the rows unwatched and lets set_watched flip and date
    // them, the path Mark as watched takes in the Library -- the trigger
    // stamps now() on a watched insert with no date, so "unknown" could not
    // survive an insert.
    const laterWhen = item.watched === true && options.watchedWhen && options.watchedWhen.mode !== 'now'
      ? options.watchedWhen
      : undefined;
    // The rows are in by then, so nothing here may throw: the outer catch
    // would say "Failed to add" about a title that is there.
    const markAddedWatched = async (
      kind: 'episode' | 'movie',
      ids: number[],
      releaseDates: ReadonlyMap<number, string> = new Map(),
    ): Promise<boolean> => {
      if (!laterWhen || ids.length === 0) return true;
      try {
        // A picked day before something aired cannot be right (a series
        // that ran for years): those rows take their own air date instead.
        const pickedDay = laterWhen.mode === 'at' ? laterWhen.date : null;
        const airedLater = (id: number) => {
          const released = releaseDates.get(id)?.slice(0, 10);
          return pickedDay !== null && !!released && released > pickedDay;
        };
        const onWhen = ids.filter((id) => !airedLater(id));
        const onRelease = ids.filter(airedLater);
        const results = await Promise.all([
          onWhen.length > 0 ? supabase.rpc('set_watched', setWatchedArgs(kind, onWhen, true, laterWhen)) : null,
          onRelease.length > 0 ? supabase.rpc('set_watched', setWatchedArgs(kind, onRelease, true, { mode: 'release' })) : null,
        ]);
        const failed = results.find((r) => r?.error);
        if (failed?.error) throw failed.error;
        return true;
      } catch (error) {
        console.error(`Failed to mark "${item.title}" as watched:`, error);
        toast({
          title: 'Added, but not marked watched',
          description: `"${item.title}" is in your library. Mark it as watched from there.`,
          variant: 'destructive',
        });
        return false;
      }
    };

    try {
      if (item.category === 'Movies') {
        try {
          const payload = {
            title: item.title,
            platform: item.streaming_platform || 'Online',
            platforms: item.streaming_platforms ?? null,
            watch_links: item.watch_links ?? {},
            genre: item.genres?.join(', ') || null,
            poster: item.image_url || null,
            backdrop: item.backdrop_url || null,
            overview: item.description || null,
            tmdb_id: item.tmdb_id || null,
            release_date: item.release_date || null,
            announced: item.announced ?? false,
            cinema_facts: item.cinema_facts ?? null,
            runtime: item.runtime || null,
            release_year: item.year || null,
            trailer_key: item.trailer_key || null,
            directors: item.directors ?? null,
            top_cast: item.top_cast ?? null,
            imdb_id: item.imdb_id ?? null,
            tmdb_rating: item.tmdb_rating ?? null,
            tmdb_votes: item.tmdb_votes ?? null,
            collection_id: item.collection_id ?? null,
            collection_name: item.collection_name ?? null,
            // "Seen it" from discovery: straight to Finished.
            watched: item.watched === true && !laterWhen,
          };
          const firstInsert = await supabase.from('movies').insert({
            ...payload,
            genre_ids: item.genre_ids ?? null,
            original_language: item.original_language ?? null,
            origin_country: item.origin_country ?? null,
          }).select('id, watched, watched_at').single();
          const { data: inserted, error } = firstInsert.error && missingCategoryColumns(firstInsert.error.message)
            ? await supabase.from('movies').insert(payload).select('id, watched, watched_at').single()
            : firstInsert;
          if (error) throw error;
          const marked = await markAddedWatched(
            'movie',
            [inserted.id],
            item.release_date ? new Map([[inserted.id, item.release_date]]) : undefined,
          );
          if (!options.skipRefresh) {
            let watched = inserted.watched;
            let watchedAt = inserted.watched_at;
            if (laterWhen && marked) {
              const { data: updatedRow } = await supabase
                .from('movies')
                .select('watched, watched_at')
                .eq('id', inserted.id)
                .maybeSingle();
              if (updatedRow) {
                watched = updatedRow.watched;
                watchedAt = updatedRow.watched_at;
              }
            }
            const newMovie: WatchlistItem = {
              id: inserted.id.toString(),
              watched,
              watched_at: watchedAt,
              library_state: 'active',
              last_activity_at: new Date().toISOString(),
              title: item.title,
              category: 'Movies',
              description: item.description || undefined,
              descriptionLoaded: Boolean(item.description),
              year: item.year || undefined,
              runtime: item.runtime || undefined,
              genres: item.genres ?? [],
              genre_ids: item.genre_ids ?? null,
              original_language: item.original_language ?? null,
              origin_country: item.origin_country ?? null,
              image_url: item.image_url || undefined,
              backdrop_url: item.backdrop_url || undefined,
              link: item.tmdb_id ? `https://www.themoviedb.org/movie/${item.tmdb_id}` : undefined,
              tmdb_id: item.tmdb_id || undefined,
              release_date: item.release_date || undefined,
              announced: item.announced,
              cinema_facts: item.cinema_facts,
              created_at: item.release_date ? new Date(item.release_date).toISOString() : new Date().toISOString(),
              streaming_platform: payload.platform,
              streaming_platforms: payload.platforms,
              watch_links: payload.watch_links,
              trailer_key: item.trailer_key || undefined,
              directors: item.directors ?? undefined,
              top_cast: item.top_cast ?? undefined,
              imdb_id: item.imdb_id ?? undefined,
              tmdb_rating: item.tmdb_rating ?? undefined,
              tmdb_votes: item.tmdb_votes ?? undefined,
              collection_id: item.collection_id ?? undefined,
              collection_name: item.collection_name ?? undefined,
            };
            setWatchlist((prev) => [...prev, newMovie]);
            if (item.collection_id) {
              void queryClient.invalidateQueries({ queryKey: ['watchlist', 'library-collections'] });
            }
            if (watched) {
              void invalidateWatchDerived(queryClient);
            }
          }
          if (!options.quiet && marked) {
            toast({ title: 'Success', description: item.watched ? 'Film added as watched' : 'Movie added to watchlist' });
          }
          return true;
        } catch (error) {
          toast({
            title: 'Error',
            description: `Failed to add ${item.title}`,
            variant: 'destructive',
          });
          throw error;
        }
      } else if (item.category === 'TV Shows') {
        try {
          const payload = {
              title: item.title,
              platform: item.streaming_platform || 'Online',
              platforms: item.streaming_platforms ?? null,
              watch_links: item.watch_links ?? {},
              genre: item.genres?.join(', ') || null,
              poster: item.image_url || null,
              backdrop: item.backdrop_url || null,
              overview: item.description || null,
              tmdb_id: item.tmdb_id || null,
              release_date: item.release_date || null,
            announced: item.announced ?? false,
            cinema_facts: item.cinema_facts ?? null,
              status: item.series_status || 'Returning Series',
              tmdb_status: item.series_status ?? null,
              trailer_key: item.trailer_key || null,
              creators: item.creators ?? null,
              top_cast: item.top_cast ?? null,
              imdb_id: item.imdb_id ?? null,
              tmdb_rating: item.tmdb_rating ?? null,
              tmdb_votes: item.tmdb_votes ?? null,
          };
          const firstInsert = await supabase.from('tv_shows').insert({
            ...payload,
            genre_ids: item.genre_ids ?? null,
            original_language: item.original_language ?? null,
            origin_country: item.origin_country ?? null,
          }).select().single();
          const { data: show, error: showError } = firstInsert.error && missingCategoryColumns(firstInsert.error.message)
            ? await supabase.from('tv_shows').insert(payload).select().single()
            : firstInsert;

          if (showError) throw showError;

          let failedSeasonCount = 0;
          let detailsFailed = false;
          const airedEpisodeIds: number[] = [];
          const airedReleaseDates = new Map<number, string>();
          const insertedSeasons: Season[] = [];

          const now = new Date();
          const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
          if (item.tmdb_id) {
            // The show row exists by now, so this must not reach the outer
            // catch: that says "Failed to add" about a row that is there,
            // never refetches it, and lets a retry insert it twice.
            const rawSeasons = options.seasons !== undefined
              ? options.seasons
              : (await fetchTMDBProxy<TMDBDetails>(
                `tv/${item.tmdb_id}`,
              ).catch((error) => {
                console.error(`Failed to load "${item.title}" from TMDB:`, error);
                detailsFailed = true;
                return {} as TMDBDetails;
              })).seasons || [];
            const validSeasons = rawSeasons.filter(
              // Skip Season 0 and seasons with no episodes
              (s) => s.season_number !== 0 && s.episode_count !== 0,
            );

            // When TMDB merges multiple seasons into a single long Season 1
            // (common for anime), check TMDB's episode groups for a Seasons split.
            let groupedSeasons: NormalizedGroupSeason[] | null = null;
            if (shouldProbeEpisodeGroups(rawSeasons)) {
              try {
                const egList = await fetchTMDBProxy<{ results?: TmdbEpisodeGroupSummary[] }>(
                  `tv/${item.tmdb_id}/episode_groups`,
                );
                const picked = pickSeasonEpisodeGroup(egList?.results, validSeasons[0]?.episode_count ?? 0);
                if (picked) {
                  const detail = await fetchTMDBProxy<TmdbEpisodeGroupDetail>(
                    `tv/episode_group/${picked.id}`,
                  );
                  groupedSeasons = normalizeEpisodeGroup(detail);
                  if (groupedSeasons) {
                    await supabase
                      .from('tv_shows')
                      .update({ tmdb_episode_group_id: picked.id })
                      .eq('id', show.id);
                  }
                }
              } catch (egError) {
                console.warn(`Episode groups lookup failed while adding "${item.title}":`, egError);
              }
            }

            const insertSeasonWithEpisodes = async (
              seasonNumber: number,
              releaseDate: string | null,
              trailerKey: string | null,
              trailerChecked: boolean,
              validEpisodes: {
                episode_number: number;
                name?: string;
                title?: string;
                runtime?: number | null;
                air_date?: string | null;
                release_date?: string | null;
                vote_average?: number | null;
                vote_count?: number | null;
              }[],
            ): Promise<boolean> => {
              const seasonPayload = {
                tv_show_id: show.id,
                season_number: seasonNumber,
                release_date: releaseDate,
                trailer_key: trailerKey,
                ...(trailerChecked ? { trailer_checked_at: new Date().toISOString() } : {}),
              };
              const firstSeasonInsert = await supabase
                .from('tv_show_seasons')
                .insert({
                  ...seasonPayload,
                  episodes_checked_at: new Date().toISOString(),
                })
                .select()
                .single();
              const { data: season, error: sErr } =
                firstSeasonInsert.error && /episodes_checked_at/i.test(firstSeasonInsert.error.message)
                  ? await supabase
                      .from('tv_show_seasons')
                      .insert(seasonPayload)
                      .select()
                      .single()
                  : firstSeasonInsert;
              if (sErr) return false;

              if (validEpisodes.length > 0) {
                const baseEps = validEpisodes.map((v) => {
                  const airDate = v.release_date ?? v.air_date ?? null;
                  return {
                    season_id: season.id,
                    episode_number: v.episode_number,
                    title: v.title ?? v.name ?? `Episode ${v.episode_number}`,
                    runtime: v.runtime || null,
                    release_date: airDate,
                    // "Seen it": every episode aired so far is watched; the
                    // season trigger follows from the episodes.
                    watched: !laterWhen && item.watched === true && !!airDate && airDate <= todayIso,
                  };
                });
                const eps = validEpisodes.map((v, idx) => ({
                  ...baseEps[idx],
                  ...pickTmdbEpisodeScores(v),
                }));
                const firstEpInsert = await supabase
                  .from('tv_show_episodes')
                  .insert(eps)
                  .select('id, episode_number, title, release_date, runtime, watched, imdb_id, imdb_rating, tmdb_rating, tmdb_votes');
                const { data: insertedEps, error: episodeError } =
                  firstEpInsert.error && EPISODE_SCORES_PATTERN.test(firstEpInsert.error.message)
                    ? await supabase
                        .from('tv_show_episodes')
                        .insert(baseEps)
                        .select('id, episode_number, title, release_date, runtime, watched')
                    : firstEpInsert;
                if (episodeError) throw episodeError;
                type InsertedEpisodeRow = {
                  id: number;
                  episode_number: number;
                  title: string | null;
                  release_date: string | null;
                  runtime: number | null;
                  watched: boolean | null;
                  imdb_id?: string | null;
                  imdb_rating?: number | null;
                  tmdb_rating?: number | null;
                  tmdb_votes?: number | null;
                };
                const insertedRows: InsertedEpisodeRow[] = insertedEps ?? [];
                const mappedEpisodes: Episode[] = insertedRows
                  .sort((a, b) => (a.episode_number || 0) - (b.episode_number || 0))
                  .map((ep) => {
                    if (ep.release_date && ep.release_date <= todayIso) {
                      airedEpisodeIds.push(ep.id);
                      airedReleaseDates.set(ep.id, ep.release_date);
                    }
                    return {
                      id: ep.id,
                      episode_number: ep.episode_number,
                      title: ep.title || `Episode ${ep.episode_number}`,
                      release_date: ep.release_date || undefined,
                      runtime: ep.runtime || undefined,
                      watched: ep.watched ?? undefined,
                      imdb_id: ep.imdb_id ?? undefined,
                      imdb_rating: ep.imdb_rating ?? undefined,
                      tmdb_rating: ep.tmdb_rating ?? undefined,
                      tmdb_votes: ep.tmdb_votes ?? undefined,
                    };
                  });
                insertedSeasons.push({
                  id: season.id,
                  season_number: season.season_number,
                  release_date: season.release_date || undefined,
                  trailer_key: season.trailer_key || undefined,
                  watched: mappedEpisodes.length > 0 && mappedEpisodes.every((ep) => ep.watched),
                  episodes: mappedEpisodes,
                });
              } else {
                // No valid episodes, remove the season
                await supabase.from('tv_show_seasons')
                  .delete()
                  .eq('id', season.id);
              }
              return true;
            };

            for (const batch of inChunks<NormalizedGroupSeason | TMDBSeasonSummary>(groupedSeasons ?? validSeasons, 4)) {
              const results = await Promise.all(batch.map(async (s) => {
                try {
                  if ('episodes' in s) {
                    return await insertSeasonWithEpisodes(s.season_number, s.release_date, null, false, s.episodes);
                  }
                  const sDetails = await fetchTMDBProxy<TMDBSeasonDetails>(
                    `tv/${item.tmdb_id}/season/${s.season_number}`,
                    { append_to_response: 'videos', ...TRAILER_VIDEO_PARAMS },
                  );
                  return await insertSeasonWithEpisodes(
                    s.season_number,
                    s.air_date || null,
                    pickTrailerKey(sDetails.videos?.results, s.season_number),
                    true,
                    (sDetails.episodes || []).filter(hasAirDate),
                  );
                } catch (seasonError) {
                  console.error(`Failed to sync season ${s.season_number} while adding "${item.title}":`, seasonError);
                  return false;
                }
              }));
              failedSeasonCount += results.filter((ok) => !ok).length;
            }
          }

          const marked = await markAddedWatched('episode', airedEpisodeIds, airedReleaseDates);
          if (!options.skipRefresh) {
            const airedIdSet = new Set(airedEpisodeIds);
            const finalSeasons = insertedSeasons
              .sort((a, b) => a.season_number - b.season_number)
              .map((season) => {
                if (!laterWhen || !marked || airedIdSet.size === 0) return season;
                const episodes = season.episodes.map((ep) =>
                  ep.id && airedIdSet.has(ep.id) ? { ...ep, watched: true } : ep,
                );
                return {
                  ...season,
                  episodes,
                  watched: episodes.length > 0 && episodes.every((ep) => ep.watched),
                };
              });
            const showIdStr = show.id.toString();
            loadedShowsRef.current.add(showIdStr);
            const watchedAt = marked && item.watched && airedEpisodeIds.length > 0
              ? (laterWhen?.mode === 'at'
                ? localNoonIso(laterWhen.date)
                : laterWhen?.mode === 'unknown'
                  ? null
                  : new Date().toISOString())
              : null;
            const newShow: WatchlistItem = {
              id: showIdStr,
              library_state: 'active',
              last_activity_at: new Date().toISOString(),
              watched_at: watchedAt,
              title: item.title,
              category: 'TV Shows',
              status: show.status || 'Plan to Watch',
              description: item.description || undefined,
              descriptionLoaded: Boolean(item.description),
              year: item.year || releaseYear(show.release_date),
              genres: item.genres ?? [],
              genre_ids: item.genre_ids ?? null,
              original_language: item.original_language ?? null,
              origin_country: item.origin_country ?? null,
              image_url: item.image_url || undefined,
              backdrop_url: item.backdrop_url || undefined,
              link: item.tmdb_id ? `https://www.themoviedb.org/tv/${item.tmdb_id}` : undefined,
              tmdb_id: item.tmdb_id || undefined,
              release_date: item.release_date || undefined,
              announced: item.announced,
              cinema_facts: item.cinema_facts,
              created_at: item.release_date ? new Date(item.release_date).toISOString() : new Date().toISOString(),
              streaming_platform: payload.platform,
              streaming_platforms: payload.platforms,
              watch_links: payload.watch_links,
              series_status: (show.status as WatchlistItem['series_status']) || undefined,
              trailer_key: item.trailer_key || undefined,
              creators: item.creators ?? undefined,
              top_cast: item.top_cast ?? undefined,
              imdb_id: item.imdb_id ?? undefined,
              tmdb_rating: item.tmdb_rating ?? undefined,
              tmdb_votes: item.tmdb_votes ?? undefined,
              episodesLoaded: true,
              seasons: finalSeasons,
            };
            setWatchlist((prev) => [...prev, newShow]);
            if (marked && item.watched && airedEpisodeIds.length > 0) {
              void invalidateWatchDerived(queryClient);
            }
          }
          // A failed mark has its own toast; a failed season still needs one.
          if (!marked && !detailsFailed && failedSeasonCount === 0) return true;
          if (options.quiet && !detailsFailed && failedSeasonCount === 0) return true;
          toast({
            title: 'Success',
            description:
              detailsFailed
                ? 'TV Show added (its seasons failed to load -- resync it to retry)'
                : failedSeasonCount > 0
                  ? `TV Show added (${failedSeasonCount} season${failedSeasonCount > 1 ? 's' : ''} failed to load -- resync it to retry)`
                  : 'TV Show added',
          });
          return true;
        } catch (error) {
          toast({
            title: 'Error',
            description: `Failed to add ${item.title}`,
            variant: 'destructive',
          });
          throw error;
        }
      }
      return false;
    } finally {
      setPendingAddKeys((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  };

  const isAddPending = (item: {
    tmdb_id?: number;
    title: string;
    category: string;
  }) => pendingAddKeys.has(addItemKey(item));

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

  const removeWatchlistItem = async (ref: TitleRef) => {
    const itemToRemove = watchlist.find((item) => isSameTitle(item, ref));
    if (!itemToRemove) return;
    const prevSchedule = queryClient.getQueryData(scheduleQuery.queryKey);
    // Optimistically remove from both library and schedule caches; Postgres
    // ON DELETE CASCADE clears tv_show_seasons, tv_show_episodes,
    // weekly_schedule, and watchlist_ratings in one atomic DELETE.
    setWatchlist((prev) => prev.filter((item) => !isSameTitle(item, ref)));
    queryClient.setQueryData(scheduleQuery.queryKey, (prev) =>
      prev ? prev.filter((entry) => !isScheduleFor(entry, ref)) : prev,
    );
    try {
      const table = itemToRemove.category === 'TV Shows' ? 'tv_shows' : 'movies';
      const { data, error } = await supabase.from(table).delete().eq('id', Number(ref.id)).select('id').single();
      if (error || !data) throw error ?? new Error('Library deletion failed');
      void invalidateWatchDerived(queryClient);
      void queryClient.invalidateQueries({ queryKey: watchlistRatingsQuery.queryKey });
      if (itemToRemove.category === 'Movies') {
        void queryClient.invalidateQueries({ queryKey: ['watchlist', 'library-collections'] });
      }
      toast({ title: 'Success', description: 'Item removed' });
    } catch (error) {
      setWatchlist((prev) => (prev.some((item) => isSameTitle(item, ref)) ? prev : [...prev, itemToRemove]));
      const removed = prevSchedule?.filter((entry) => isScheduleFor(entry, ref));
      if (removed?.length) {
        queryClient.setQueryData(scheduleQuery.queryKey, (rows) =>
          rows && !rows.some((entry) => isScheduleFor(entry, ref)) ? [...rows, ...removed] : rows,
        );
      }
      console.error('Error removing item:', error);
      toast({
        title: 'Error',
        description: 'Failed to remove item',
        variant: 'destructive',
      });
    }
  };

  const addFavourite = async (item: NewFavourite) => {
    const exists = favourites.find(
      (f) =>
        (item.tmdb_id &&
          f.tmdb_id === item.tmdb_id &&
          f.media_type === item.media_type) ||
        ((!item.tmdb_id || !f.tmdb_id) && f.media_type === item.media_type && f.title.toLowerCase() === item.title.toLowerCase()),
    );
    if (exists) {
      toast({
        title: 'Already in Favourites',
        description: `"${item.title}" is already in your favourites.`,
      });
      return;
    }

    try {
      // A heart from a card or a detail has no TMDB facts to hand, and the
      // favourite's section is derived from them -- without this it files
      // under Others until the next facts refresh. A failed lookup keeps that
      // fallback rather than blocking the favourite.
      let facts: TmdbFacts = item.facts ?? {};
      const needsDetails =
        !facts.original_language ||
        facts.origin_country == null ||
        facts.genre_ids == null;
      if (needsDetails && item.tmdb_id) {
        const details = await fetchTMDBProxy<TMDBDetails>(`${item.media_type}/${item.tmdb_id}`).catch(() => null);
        if (details) {
          facts = {
            original_language: facts.original_language || details.original_language || null,
            origin_country:
              facts.origin_country ??
              (details.origin_country?.length
                ? details.origin_country
                : details.production_countries?.map((country) => country.iso_3166_1) ?? []),
            genre_ids:
              facts.genre_ids ??
              (details.genres?.map((genre) => genre.id).filter((id): id is number => typeof id === 'number') ?? []),
          };
        }
      }
      const { data: insertedFav, error } = await supabase
        .from('favourites')
        .insert({
          title: item.title,
          poster: item.poster || null,
          media_type: item.media_type,
          tmdb_id: item.tmdb_id || null,
          original_language: facts.original_language ?? null,
          origin_country: facts.origin_country ?? null,
          genre_ids: facts.genre_ids ?? null,
          // The fallback string, read back only for a row whose facts stay
          // thin. Resolved rather than left null so it always holds a real
          // bucket -- a null here would fall through to a different last
          // resort than the add dialog just advertised.
          category: item.category ?? resolveFavouriteCategory(facts),
        })
        .select('id, title, poster, media_type, tmdb_id, created_at, category, original_language, origin_country, genre_ids')
        .single();
      if (error || !insertedFav) throw error ?? new Error('Failed to add favourite');
      const insertedFacts: TmdbFacts = {
        original_language: insertedFav.original_language ?? null,
        origin_country: insertedFav.origin_country ?? null,
        genre_ids: insertedFav.genre_ids ?? null,
      };
      const newFav: FavouriteItem = {
        id: insertedFav.id.toString(),
        title: insertedFav.title,
        poster: insertedFav.poster || undefined,
        media_type: insertedFav.media_type as 'movie' | 'tv',
        tmdb_id: insertedFav.tmdb_id || undefined,
        created_at: insertedFav.created_at || new Date().toISOString(),
        category: resolveFavouriteCategory(insertedFacts, insertedFav.category),
        facts: insertedFacts,
      };
      setFavourites((prev) => [...prev, newFav]);
      // The About page's favourite cards read titles on their own key.
      void queryClient.invalidateQueries({ queryKey: ['favourites'] });
      toast({ title: 'Success', description: 'Added to favourites' });
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to add favourite',
        variant: 'destructive',
      });
      throw error;
    }
  };

  const removeFavourite = async (id: string) => {
    try {
      const { error } = await supabase.from('favourites')
        .delete()
        .eq('id', parseInt(id));
      if (error) throw error;
      setFavourites((prev) => prev.filter((f) => f.id !== id));
      void queryClient.invalidateQueries({ queryKey: ['favourites'] });
      toast({ title: 'Success', description: 'Removed from favourites' });
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to remove favourite',
        variant: 'destructive',
      });
    }
  };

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
  ) => {
    if (!isAdmin) return;
    const episodeKey = `${showId}-s${seasonNumber}-e${episodeNumber}`;
    const isCurrentlyWatched = watchedEpisodes.has(episodeKey);
    const nextWatched = !isCurrentlyWatched;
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
    } catch (error) {
      restoreShow();
      console.error(error);
      toast({ title: 'Error', description: 'Failed to update watched progress', variant: 'destructive' });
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
    const episodes = season?.episodes ?? [];
    const allWatched = episodes.every((ep) =>
      watchedEpisodes.has(`${showId}-s${seasonNumber}-e${ep.episode_number}`),
    );
    const nextWatched = !allWatched;
    const restoreShow = () => {
      if (!show) return;
      setWatchlist((prev) => prev.map((row) => isShowWithId(row, showId) ? show : row));
    };

    try {
      const changed = episodes.filter((ep) => isEpisodeWatched(showId, seasonNumber, ep.episode_number) !== nextWatched);
      const ids = changed.map((ep) => {
        if (!ep.id) throw new Error('Missing episode id');
        return ep.id;
      });
      if (!ids.length) return;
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
    if (kind === 'movie') {
      const changed = new Set(ids.map(String));
      setWatchlist((prev) => prev.map((item) =>
        item.category === 'Movies' && changed.has(item.id) ? { ...item, watched_at: watchedAt, ...touchedNow() } : item));
    } else {
      const changed = new Set(ids);
      setWatchlist((prev) => prev.map((item) =>
        item.category === 'TV Shows' && item.seasons?.some((season) => season.episodes.some((ep) => ep.id != null && changed.has(ep.id)))
          ? { ...item, ...touchedNow() }
          : item));
    }
  };

  /**
   * Runs the sync in the watchlist-cron-sync edge function -- the same code
   * the nightly job runs -- for the whole library or for one title.
   *
   * It used to run here, in the browser, through tmdb-proxy. That proxy
   * allows 60 requests a minute per IP and a library sync makes well over a
   * thousand, so a manual sync failed most titles by construction. The
   * function calls TMDB directly and enforces its own cooldown, which is
   * what actually stops a repeated press from spending the calls again.
   */
  const runServerSync = async (target?: WatchlistItem) => {
    if (syncing) return; // Prevent concurrent syncs
    setSyncing(true);
    setSyncProgress(null);
    setSyncStep(null);
    try {
      let data: ServerSyncResult | null = null;
      if (target) {
        const res = await supabase.functions.invoke<ServerSyncResult>(
          'watchlist-cron-sync',
          { body: { category: target.category, id: target.id } },
        );
        if (res.error) {
          const detail = await readFunctionError(res.error);
          toast({
            title: detail.status === 429 ? 'Sync not run' : 'Error',
            description: detail.error ?? 'Sync failed',
            variant: 'destructive',
          });
          return;
        }
        data = res.data;
      } else {
        // Mirror pg_cron's 3-shard split so a manual full sync stays well
        // under the Edge Function CPU time limit.
        const MANUAL_SYNC_SHARDS = 3;
        const agg: ServerSyncResult = {
          itemsSynced: 0,
          itemsTotal: 0,
          durationMs: 0,
          failedTitles: [],
          changes: [],
          truncated: false,
        };
        for (let shard = 0; shard < MANUAL_SYNC_SHARDS; shard++) {
          setSyncStep(`${shard + 1}/${MANUAL_SYNC_SHARDS}`);
          const res = await supabase.functions.invoke<ServerSyncResult>(
            'watchlist-cron-sync',
            { body: { shard, shards: MANUAL_SYNC_SHARDS } },
          );
          if (res.error) {
            const detail = await readFunctionError(res.error);
            if (shard === 0) startSyncCooldown(detail.retry_after);
            toast({
              title: detail.status === 429 ? 'Sync not run' : 'Error',
              description: detail.error ?? `Sync failed on part ${shard + 1}/${MANUAL_SYNC_SHARDS}`,
              variant: 'destructive',
            });
            if (shard > 0) await Promise.all([fetchData(), fetchSyncLog()]);
            return;
          }
          if (shard === 0) startSyncCooldown(res.data?.retry_after);
          agg.itemsSynced = (agg.itemsSynced ?? 0) + (res.data?.itemsSynced ?? 0);
          agg.itemsTotal = (agg.itemsTotal ?? 0) + (res.data?.itemsTotal ?? 0);
          agg.durationMs = (agg.durationMs ?? 0) + (res.data?.durationMs ?? 0);
          if (res.data?.failedTitles?.length) agg.failedTitles!.push(...res.data.failedTitles);
          if (res.data?.changes?.length) agg.changes!.push(...res.data.changes);
          if (res.data?.truncated) agg.truncated = true;
        }
        data = agg;
      }

      if (target) {
        const targetId = Number(target.id);
        const refreshOne = async () => {
          if (target.category === 'Movies') {
            const { data: movie } = await supabase
              .from('movies')
              .select('id, title, platform, platforms, watch_links, genre, genre_ids, original_language, origin_country, release_year, poster, release_date, tmdb_id, runtime, watched, watched_at, library_state, collection_id, collection_name, announced, cinema_facts, overview, trailer_key, directors, top_cast, imdb_id, imdb_rating, imdb_votes, rt_score, metascore, tmdb_rating, tmdb_votes, rt_id, metacritic_id')
              .eq('id', targetId)
              .maybeSingle();
            if (!movie) return;
            loadedDescriptionsRef.current.add(titleKey(target));
            setWatchlist((prev) =>
              prev.map((row) =>
                row.category === 'Movies' && row.id === target.id
                  ? {
                      ...row,
                      watched: movie.watched,
                      watched_at: movie.watched_at,
                      library_state: movie.library_state as LibraryState,
                      title: movie.title,
                      streaming_platform: movie.platform,
                      streaming_platforms: movie.platforms ?? null,
                      watch_links: (movie.watch_links && typeof movie.watch_links === 'object' ? movie.watch_links : {}) as Record<string, string>,
                      genres: movie.genre ? movie.genre.split(',').map((g: string) => g.trim()) : [],
                      genre_ids: movie.genre_ids ?? null,
                      original_language: movie.original_language ?? null,
                      origin_country: movie.origin_country ?? null,
                      year: movie.release_year || undefined,
                      runtime: movie.runtime || undefined,
                      image_url: movie.poster || undefined,
                      release_date: movie.release_date || undefined,
                      announced: movie.announced,
                      cinema_facts: mapTitleDetailRow(movie).cinema_facts,
                      description: movie.overview || '',
                      descriptionLoaded: true,
                      trailer_key: movie.trailer_key || undefined,
                      directors: movie.directors ?? undefined,
                      top_cast: movie.top_cast ?? undefined,
                      collection_id: movie.collection_id ?? undefined,
                      collection_name: movie.collection_name ?? undefined,
                      imdb_id: movie.imdb_id ?? undefined,
                      imdb_rating: movie.imdb_rating ?? undefined,
                      imdb_votes: movie.imdb_votes ?? undefined,
                      tmdb_rating: movie.tmdb_rating ?? undefined,
                      tmdb_votes: movie.tmdb_votes ?? undefined,
                      rt_score: movie.rt_score ?? undefined,
                      rt_id: movie.rt_id ?? undefined,
                      metacritic_id: movie.metacritic_id ?? undefined,
                      metascore: movie.metascore ?? undefined,
                    }
                  : row,
              ),
            );
          } else {
            const baseShowColumns = `id, title, platform, platforms, watch_links, genre, genre_ids, original_language, origin_country, status, poster, release_date, tmdb_id, library_state,
              announced, cinema_facts, overview, trailer_key, creators, top_cast, imdb_id, imdb_rating, imdb_votes, rt_score, metascore, tmdb_rating, tmdb_votes, rt_id, metacritic_id`;
            const [showResult, { data: lastWatched }] = await Promise.all([
              (async () => {
                const withEpScores = await supabase
                  .from('tv_shows')
                  .select(`${baseShowColumns},
                    tv_show_seasons (id, season_number, release_date, watched, trailer_key,
                      tv_show_episodes (id, episode_number, title, watched, runtime, release_date, imdb_id, imdb_rating, tmdb_rating, tmdb_votes))`)
                  .eq('id', targetId)
                  .maybeSingle();
                if (!withEpScores.error || !EPISODE_SCORES_PATTERN.test(withEpScores.error.message)) {
                  return withEpScores;
                }
                return supabase
                  .from('tv_shows')
                  .select(`${baseShowColumns},
                    tv_show_seasons (id, season_number, release_date, watched, trailer_key,
                      tv_show_episodes (id, episode_number, title, watched, runtime, release_date))`)
                  .eq('id', targetId)
                  .maybeSingle();
              })(),
              supabase
                .from('watchlist_show_last_watched')
                .select('last_watched_at')
                .eq('tv_show_id', targetId)
                .maybeSingle(),
            ]);
            const show = showResult.data;
            if (!show) return;
            type RefreshedEpisodeRow = {
              id: number;
              episode_number: number;
              title: string | null;
              watched: boolean | null;
              runtime: number | null;
              release_date: string | null;
              imdb_id?: string | null;
              imdb_rating?: number | null;
              tmdb_rating?: number | null;
              tmdb_votes?: number | null;
            };
            loadedDescriptionsRef.current.add(titleKey(target));
            loadedShowsRef.current.add(target.id);
            const refreshedSeasons: Season[] = (show.tv_show_seasons || [])
              .sort((a, b) => a.season_number - b.season_number)
              .map((season) => ({
                id: season.id,
                season_number: season.season_number,
                release_date: season.release_date || undefined,
                watched: season.watched,
                trailer_key: season.trailer_key || undefined,
                episodes: ((season.tv_show_episodes || []) as RefreshedEpisodeRow[])
                  .sort((a, b) => (a.episode_number || 0) - (b.episode_number || 0))
                  .map((ep) => ({
                    id: ep.id,
                    episode_number: ep.episode_number,
                    title: ep.title || `Episode ${ep.episode_number}`,
                    release_date: ep.release_date || undefined,
                    runtime: ep.runtime || undefined,
                    watched: ep.watched,
                    imdb_id: ep.imdb_id ?? undefined,
                    imdb_rating: ep.imdb_rating ?? undefined,
                    tmdb_rating: ep.tmdb_rating ?? undefined,
                    tmdb_votes: ep.tmdb_votes ?? undefined,
                  })),
              }));
            setWatchlist((prev) =>
              prev.map((row) =>
                row.category === 'TV Shows' && row.id === target.id
                  ? {
                      ...row,
                      library_state: show.library_state as LibraryState,
                      watched_at: lastWatched?.last_watched_at ?? null,
                      title: show.title,
                      status: show.status || 'Plan to Watch',
                      series_status: show.status as WatchlistItem['series_status'],
                      streaming_platform: show.platform,
                      streaming_platforms: show.platforms ?? null,
                      watch_links: (show.watch_links && typeof show.watch_links === 'object' ? show.watch_links : {}) as Record<string, string>,
                      genres: show.genre ? show.genre.split(',').map((g: string) => g.trim()) : [],
                      genre_ids: show.genre_ids ?? null,
                      original_language: show.original_language ?? null,
                      origin_country: show.origin_country ?? null,
                      year: releaseYear(show.release_date),
                      image_url: show.poster || undefined,
                      release_date: show.release_date || undefined,
                      announced: show.announced,
                      cinema_facts: mapTitleDetailRow(show).cinema_facts,
                      description: show.overview || '',
                      descriptionLoaded: true,
                      trailer_key: show.trailer_key || undefined,
                      creators: show.creators ?? undefined,
                      top_cast: show.top_cast ?? undefined,
                      imdb_id: show.imdb_id ?? undefined,
                      imdb_rating: show.imdb_rating ?? undefined,
                      imdb_votes: show.imdb_votes ?? undefined,
                      tmdb_rating: show.tmdb_rating ?? undefined,
                      tmdb_votes: show.tmdb_votes ?? undefined,
                      rt_score: show.rt_score ?? undefined,
                      rt_id: show.rt_id ?? undefined,
                      metacritic_id: show.metacritic_id ?? undefined,
                      metascore: show.metascore ?? undefined,
                      episodesLoaded: true,
                      seasons: refreshedSeasons,
                    }
                  : row,
              ),
            );
          }
        };
        await Promise.all([refreshOne(), fetchSyncLog()]);
        // The kept details hold this title's old synopsis and scores.
        void queryClient.invalidateQueries({ queryKey: titleDetailsQuery.queryKey, refetchType: 'none' });
      } else {
        await Promise.all([fetchData(), fetchSyncLog()]);
      }
      setNextAutoSyncTime(getNextAutoSync().toISOString());

      const itemsSynced = data?.itemsSynced ?? 0;
      const failedTitles = data?.failedTitles ?? [];
      const changes = data?.changes ?? [];
      const truncated = data?.truncated === true;
      const descriptionParts = [
        target && itemsSynced > 0
          ? `"${target.title}" resynced`
          : truncated
            ? `Stopped at the time limit after ${itemsSynced} of ${data?.itemsTotal ?? '?'} items -- run again for the rest`
            : `${itemsSynced} items synchronized`,
      ];
      if (changes.length > 0) {
        const preview = changes.slice(0, 3).join('; ');
        descriptionParts.push(
          changes.length > 3 ? `${preview}; +${changes.length - 3} more` : preview,
        );
      }
      if (failedTitles.length > 0) {
        const preview = failedTitles.slice(0, 3).join(', ');
        descriptionParts.push(
          `${failedTitles.length} failed: ${preview}${failedTitles.length > 3 ? ', ...' : ''}`,
        );
      }

      toast({
        title: truncated ? 'Sync Incomplete' : 'Sync Complete',
        description: descriptionParts.join(' — '),
        variant: failedTitles.length > 0 || truncated ? 'destructive' : undefined,
      });
    } finally {
      setSyncing(false);
      setSyncProgress(0);
      setSyncStep(null);
    }
  };

  const syncWatchlist = () => runServerSync();

  const syncSingleItem = async (ref: TitleRef) => {
    const item = watchlist.find((i) => isSameTitle(i, ref));
    if (!item || !item.tmdb_id) return;
    await runServerSync(item);
  };

  /**
   * Fills in the TMDB facts on favourites that have none, so their category
   * bucket can be derived rather than read from the string the old add-flow
   * froze into `category`.
   *
   * Capped per run because tmdb-proxy rate-limits to 60 requests a minute
   * and this loop would otherwise burn through that in seconds.
   *
   * "Has none" means all three columns are *null*, not empty -- which is why
   * the update below writes `[]` rather than null for an array TMDB had
   * nothing for. Without that distinction there is no value the sync can
   * write to mark such a row finished, so it would be re-fetched on every
   * run forever and, since `stale` keeps the query's order, permanently
   * occupy the head of the batch and starve every row behind it.
   */
  const syncFavouriteFacts = async () => {
    const withTmdbId = favourites.filter((f) => f.tmdb_id);
    const stale = withTmdbId.filter(
      (f) =>
        f.facts.original_language == null ||
        f.facts.origin_country == null ||
        f.facts.genre_ids == null,
    );

    if (stale.length === 0) {
      const unsyncable = favourites.length - withTmdbId.length;
      toast({
        title: 'Already up to date',
        description:
          unsyncable > 0
            ? `${unsyncable} has no TMDB id and cannot be synced.`
            : 'Every favourite carries its TMDB facts.',
      });
      return;
    }

    const batch = stale.slice(0, FAVOURITE_FACTS_BATCH);
    syncCancelRef.current = false;
    setSyncing(true);
    setSyncProgress(0);
    let synced = 0;
    let failed = 0;
    let attempted = 0;

    const CONCURRENCY = 5;
    const updatedFacts = new Map<string, TmdbFacts>();

    try {
      for (let i = 0; i < batch.length; i += CONCURRENCY) {
        if (syncCancelRef.current) break;
        const slice = batch.slice(i, i + CONCURRENCY);
        await Promise.all(
          slice.map(async (fav) => {
            attempted++;
            try {
              const details = await fetchTMDBProxy<TMDBDetails>(
                `${fav.media_type}/${fav.tmdb_id}`,
              ).catch((error) => {
                // TMDB no longer has this id. Empty facts retire the row; thrown,
                // it would stay stale and head every batch after this one.
                if (
                  error instanceof FunctionsHttpError &&
                  (error.context as Response).status === 404
                ) {
                  return {} as TMDBDetails;
                }
                throw error;
              });
              // The detail endpoints expand genres to objects; the derivation
              // wants ids, and TMDB never returns both shapes at once.
              const genreIds =
                details.genres
                  ?.map((g) => g.id)
                  .filter((id): id is number => typeof id === 'number') ?? [];
              const facts: TmdbFacts = {
                original_language: details.original_language ?? '',
                // Empty rather than null: see the note above on what marks a
                // row finished.
                origin_country: details.origin_country?.length ? details.origin_country : details.production_countries?.map((country) => country.iso_3166_1) ?? [],
                genre_ids: genreIds,
              };

              const { error } = await supabase
                .from('favourites')
                .update(facts)
                .eq('id', Number(fav.id));
              if (error) throw error;
              updatedFacts.set(fav.id, facts);
              synced++;
            } catch (error) {
              console.error(`Favourite facts sync failed for ${fav.title}:`, error);
              failed++;
            }
            setSyncProgress(Math.round((attempted / batch.length) * 100));
          }),
        );
      }

      if (updatedFacts.size > 0) {
        setFavourites((prev) =>
          prev.map((fav) => {
            const facts = updatedFacts.get(fav.id);
            if (!facts) return fav;
            return {
              ...fav,
              facts,
              category: resolveFavouriteCategory(facts, fav.category),
            };
          }),
        );
        void queryClient.invalidateQueries({ queryKey: ['favourites'] });
      }

      // Counts what is still stale, not what this batch left over: a failed
      // row is still stale, and reporting only `stale - batch` understates
      // the remainder by exactly the failures.
      const remaining = stale.length - synced;
      const cancelled = syncCancelRef.current;
      toast({
        title: cancelled
          ? 'Sync cancelled'
          : failed > 0
            ? 'Synced with errors'
            : 'Favourites synced',
        description: [
          `${synced} updated`,
          failed > 0 ? `${failed} failed` : null,
          remaining > 0 ? `${remaining} left -- run again` : null,
        ]
          .filter(Boolean)
          .join(', '),
        variant: failed > 0 ? 'destructive' : undefined,
      });
    } finally {
      setSyncing(false);
      setTimeout(() => setSyncProgress(0), 1000);
    }
  };

  // Stops a favourite-facts sync between titles (see syncCancelRef above).
  const cancelSync = () => {
    syncCancelRef.current = true;
  };

  // There is deliberately no client-side auto-sync here any more.
  //
  // It used to fire whenever an admin opened the page and no successful sync
  // had happened since the most recent local 6 AM, logging as sync_type
  // 'daily'. Once the pg_cron job became reliable that only produced
  // duplicate syncs at arbitrary times -- 21:34, 06:06, 09:37 -- which is
  // what made the sync history look erratic. The cron
  // (watchlist-cron-sync, logged as 'auto') is the scheduled path; the
  // Sync Updates button is the manual one.

  const stableSyncWatchlist = useStableCallback(syncWatchlist);
  const stableSyncSingleItem = useStableCallback(syncSingleItem);
  const stableSyncFavouriteFacts = useStableCallback(syncFavouriteFacts);
  const stableCancelSync = useStableCallback(cancelSync);
  const stableAddWatchlistItem = useStableCallback(addWatchlistItem);
  const stableIsAddPending = useStableCallback(isAddPending);
  const stableSetMovieWatched = useStableCallback(setMovieWatched);
  const stableSetLibraryState = useStableCallback(setLibraryState);
  const stableSetFranchise = useStableCallback(setFranchise);
  const stableEditAdditionalFranchise = useStableCallback(editAdditionalFranchise);
  const stableSetSeriesStatus = useStableCallback(setSeriesStatus);
  const stableSetPersonalRating = useStableCallback(setPersonalRating);
  const stableRemoveWatchlistItem = useStableCallback(removeWatchlistItem);
  const stableAddFavourite = useStableCallback(addFavourite);
  const stableRemoveFavourite = useStableCallback(removeFavourite);
  const stableToggleEpisodeWatched = useStableCallback(toggleEpisodeWatched);
  const stableToggleSeasonWatched = useStableCallback(toggleSeasonWatched);
  const stableIsEpisodeWatched = useStableCallback(isEpisodeWatched);
  const stableIsSeasonWatched = useStableCallback(isSeasonWatched);
  const stableSetWatchedDates = useStableCallback(setWatchedDates);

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
