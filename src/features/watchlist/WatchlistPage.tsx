import { Navigate, useNavigationType, useSearchParams } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { CountLabel } from '@/components/shared/CountLabel';
import { useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef } from 'react';
import { useWatchlist, WatchlistItem } from '@/features/watchlist/useWatchlist';
import { useSchedule } from '@/features/watchlist/useSchedule';
import { useTMDB, type TMDBResult } from '@/features/watchlist/useTMDB';
import { newItemFromDetails } from '@/features/watchlist/new-item';
import { findExistingTitle } from '@/features/watchlist/existing-title';
import { LibrarySubNav, WatchlistNav } from '@/features/watchlist/components/WatchlistNav';
import { LibraryFiltersPopover } from '@/features/watchlist/components/LibraryFiltersPopover';
import { ServicesPopover } from '@/features/watchlist/components/ServicesPopover';
import type { LibraryCategory } from '@/features/watchlist/library-categories';
import { useAuth } from '@/contexts/AuthContext';
import { titleKey, type TitleRef } from './title-ref';
import { buildDisplaySyncLog, formatSyncPart, type DisplaySyncLogEntry } from '@/features/watchlist/sync-logic';
import { SyncDetailDialog } from '@/features/watchlist/components/SyncDetailDialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  AlertTriangle,
  Bell,
  Bookmark,
  CalendarClock,
  CheckCircle,
  Eye,
  EyeOff,
  History,
  Library,
  Loader2,
  PauseCircle,
  RefreshCcw,
  Search,
  Timer,
  X,
  XCircle,
} from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { formatRelativeTime } from '@/lib/format-date';
import { CooldownCountdown } from '@/components/shared/CooldownCountdown';
import { SyncHistoryIcon } from '@/components/shared/SyncHistoryIcon';
import { WatchlistCard } from '@/features/watchlist/components/WatchlistCard';
import { CardGrid } from '@/components/shared/CardGrid';
import { useDockedDetailOpen } from '@/contexts/WorkspaceInspectorContext';
import { TmdbSearchDialog } from '@/features/watchlist/components/TmdbSearchDialog';
import { SegmentedControl } from '@/features/watchlist/components/SegmentedControl';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  LIBRARY_TYPE_OPTIONS,
  MORE_SHELVES,
  libraryShelf,
  type LibraryType,
} from '@/features/watchlist/library-state';
import {
  ALL_GENRES,
  ALL_PLATFORMS,
  MAIN_SHELVES,
  SHELF_HINTS,
  SHELF_SORTS,
  SHELVES,
  SORT_LABELS,
  buildSortKeys,
  computeAutoCategoryCounts,
  computeFinishTimes,
  computeGenreCounts,
  computePlatformCounts,
  computeShelfCounts,
  computeStatusCounts,
  favouritePayloadFor,
  filterAndSortWatchlist,
  findFavouriteFor,
  formatItemTimeLeft,
  formatNextAutoSync,
  formatSyncTimestamp,
  libraryViewFromParams,
  readLibraryPlace,
  readStoredType,
  selectCategoryItems,
  syncEntryFailureBadge,
  syncEntryTypeLabel,
  withLibraryView,
  writeLibraryPlace,
  writeStoredType,
  type LibraryPlace,
  type LibrarySort,
  type LibraryView,
  type Shelf,
} from '@/features/watchlist/watchlist-shelves';

export {
  ALL_GENRES,
  ALL_PLATFORMS,
  MAIN_SHELVES,
  SHELF_HINTS,
  SHELF_SORTS,
  SHELVES,
  SORT_LABELS,
  readStoredType,
  type LibrarySort,
  type Shelf,
};

const Watchlist = () => {
  const { isAdmin, isAuthLoading } = useAuth();
  const {
    watchlist,
    favourites,
    addWatchlistItem,
    removeWatchlistItem,
    addFavourite,
    removeFavourite,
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
    syncWatchlist,
    syncSingleItem,
    cancelSync,
    toggleEpisodeWatched,
    toggleSeasonWatched,
    isEpisodeWatched,
    isSeasonWatched,
    getAutoStatus,
    subscribedPlatforms,
    toggleSubscription,
  } = useWatchlist();
  const {
    addToSchedule,
    removeFromScheduleByWatchlistId,
    isInSchedule,
  } = useSchedule();

  // removeWatchlistItem relies on Postgres ON DELETE CASCADE and prunes
  // scheduleQuery directly, so callers no longer need a second schedule DELETE.

  const [open, setOpen] = useState(false);
  const [servicesOpen, setServicesOpen] = useState(false);
  const [viewParams, setViewParams] = useSearchParams();
  // ?category=favourites and ?category=finished redirect to their own tabs
  // below; the view is not written to the address while one is pending.
  const category = viewParams.get('category');
  const redirect = viewParams.get('view') === 'schedule' ? '/watchlist'
    : category === 'favourites' ? '/watchlist/favourites'
      : category === 'finished' || category === 'watched' ? '/watchlist/finished'
        : null;
  // The view starts from the address (libraryViewFromParams), so Back from a
  // title, another tab or a reload returns to this exact shelf.
  const [initialView] = useState(() => libraryViewFromParams(viewParams, readStoredType()));
  const [selectedCategory, setSelectedCategory] = useState<Shelf>(initialView.shelf);
  const [libraryType, setLibraryTypeState] = useState<LibraryType>(initialView.type);
  const setLibraryType = (type: LibraryType) => {
    setLibraryTypeState(type);
    writeStoredType(type);
  };
  const [searchQuery, setSearchQuery] = useState(initialView.query);
  const [searchAllShelves, setSearchAllShelves] = useState(initialView.searchAllShelves);
  // A search looks across every shelf by default, so a finished title is
  // still found from Watching; picking a shelf narrows the search without
  // clearing what was typed.
  const searching = searchQuery.trim() !== '';
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectedPlatform, setSelectedPlatform] = useState<string | null>(initialView.platform);
  const [selectedGenre, setSelectedGenre] = useState<string | null>(initialView.genre);
  const [selectedAutoCategory, setSelectedAutoCategory] = useState<LibraryCategory | null>(initialView.autoCategory);
  const [selectedStatus, setSelectedStatus] = useState<string | null>(initialView.status);
  // A visitor's link to one of the owner's own shelves opens Watching, so
  // the shelf, its count and its hint never show, and it resets filters and
  // search as the shelf picker does. Only once auth has settled: isAdmin is
  // false while it loads, and the owner's own link must hold.
  if (!isAuthLoading && !isAdmin && (MORE_SHELVES as readonly string[]).includes(selectedCategory)) {
    setSelectedCategory('Watching');
    setSelectedPlatform(null); setSelectedGenre(null); setSelectedAutoCategory(null); setSelectedStatus(null); setSearchQuery('');
  }
  // Visitors never order by a rating they cannot see.
  const sortOptions = searching
    ? []
    : SHELF_SORTS[selectedCategory].filter((option) => option !== 'rating' || isAdmin);
  const [chosenSort, setSortOrder] = useState<LibrarySort>(initialView.sort);
  // A choice the shelf no longer offers -- Your rating after signing out --
  // falls back to the shelf's default rather than a blank picker.
  const sortOrder = sortOptions.includes(chosenSort) ? chosenSort : sortOptions[0] ?? 'alphabetical';
  const sortable = sortOptions.length > 1;
  const byTimeLeft = sortable && sortOrder === 'finish';

  const view: LibraryView = {
    shelf: selectedCategory,
    type: libraryType,
    query: searchQuery,
    searchAllShelves,
    platform: selectedPlatform,
    genre: selectedGenre,
    autoCategory: selectedAutoCategory,
    status: selectedStatus,
    sort: chosenSort,
  };
  // The view in the address, replaced rather than pushed: a filter change
  // adds no Back step. An open title's parameter and its entry's history
  // state are kept.
  // Typing reaches the address once it pauses (Safari refuses more than 100
  // replaceState calls in 30 seconds); clearing the box reaches it at once.
  const [addressQuery, setAddressQuery] = useState(searchQuery);
  if (!searchQuery && addressQuery) setAddressQuery('');
  useEffect(() => {
    if (addressQuery === searchQuery) return;
    const timer = window.setTimeout(() => setAddressQuery(searchQuery), 300);
    return () => window.clearTimeout(timer);
  }, [searchQuery, addressQuery]);
  const viewSearch = withLibraryView(viewParams, { ...view, query: addressQuery }).toString();
  useEffect(() => {
    if (redirect || viewSearch === viewParams.toString()) return;
    setViewParams(new URLSearchParams(viewSearch), { replace: true, state: window.history.state?.usr });
  }, [redirect, viewSearch, viewParams, setViewParams]);

  // Where the list was scrolled to, kept for this tab: coming Back to the
  // same view (from another tab, or a reload) opens at the same cards.
  const placeView = withLibraryView(new URLSearchParams(), view).toString();
  const navigationType = useNavigationType();
  const [savedPlace] = useState(() => (navigationType === 'POP' ? readLibraryPlace(placeView) : null));
  const [visibleCount, setVisibleCount] = useState(savedPlace?.count ?? 48);
  // A new view starts again from its first cards.
  const [countedView, setCountedView] = useState(placeView);
  if (countedView !== placeView) {
    setCountedView(placeView);
    setVisibleCount(48);
  }
  const resultsScrollRef = useRef<HTMLDivElement>(null);
  const placeRef = useRef<LibraryPlace>({ view: placeView, top: savedPlace?.top ?? 0, count: visibleCount });
  placeRef.current.view = placeView;
  placeRef.current.count = visibleCount;
  // More cards drawn moves no scrollbar, but a reload must draw them again.
  useEffect(() => writeLibraryPlace(placeRef.current), [visibleCount]);
  useEffect(() => {
    const main = resultsScrollRef.current;
    if (!main) return;
    let timer: number | undefined;
    const save = () => {
      timer = undefined;
      writeLibraryPlace(placeRef.current);
    };
    const onScroll = () => {
      placeRef.current.top = main.scrollTop;
      timer ??= window.setTimeout(save, 200);
    };
    main.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      main.removeEventListener('scroll', onScroll);
      window.clearTimeout(timer);
      save();
    };
  }, []);
  const restoredRef = useRef(false);
  useLayoutEffect(() => {
    if (restoredRef.current || !savedPlace || loading) return;
    restoredRef.current = true;
    const main = resultsScrollRef.current;
    if (main) main.scrollTop = savedPlace.top;
  }, [savedPlace, loading]);

  const [title, setTitle] = useState('');
  // Keyed `${media_type}-${id}`: a film and a series can share a TMDB id.
  const [addedItems, setAddedItems] = useState<Set<string>>(new Set());
  // Covers the whole click-to-completion span, including the getMovieDetails
  // fetch that happens before addWatchlistItem is even called -- without
  // this, a second click during that window (or the multi-second TV season
  // fetch) could kick off a duplicate add.
  const [pendingResultIds, setPendingResultIds] = useState<Set<string>>(
    new Set(),
  );
  const [showSyncLog, setShowSyncLog] = useState(false);
  const [selectedSyncEntry, setSelectedSyncEntry] = useState<DisplaySyncLogEntry | null>(null);
  const displaySyncLog = useMemo(() => buildDisplaySyncLog(syncLog), [syncLog]);
  const syncBadgeLabel = syncing
    ? syncStep ?? (syncProgress === null ? 'Syncing…' : `${syncProgress}%`)
    : 'Sync';
  const showSyncCompact = syncing && (syncStep !== null || syncProgress !== null);
  const observerTarget = useRef<HTMLDivElement>(null);

  const {
    results: searchResults,
    search: tmdbSearch,
    searchMulti: tmdbSearchMulti,
    clearSearch: clearTmdbSearch,
    getPosterUrl,
    getMovieDetails,
    loading: searchLoading,
  } = useTMDB();

  const existingFor = useCallback(
    (result: TMDBResult) => findExistingTitle(watchlist, result),
    [watchlist],
  );

  const handleAddWatchlistItem = useCallback(
    async (result: TMDBResult) => {
      // pendingResultIds covers the whole click-to-completion span, including
      // the getMovieDetails fetch before addWatchlistItem is even called.
      const resultKey = `${result.media_type}-${result.id}`;
      if (pendingResultIds.has(resultKey) || findExistingTitle(watchlist, result)) return;
      setPendingResultIds((prev) => new Set(prev).add(resultKey));
      try {
        const details = await getMovieDetails(result.id, result.media_type);
        if (!details) return;
        // The result's own type: with All selected the search spans both.
        await addWatchlistItem(
          newItemFromDetails(details, result.media_type === 'tv' ? 'TV Shows' : 'Movies'),
          { seasons: details.seasons },
        );
        setAddedItems((prev) => new Set(prev).add(resultKey));
      } catch {
        // addWatchlistItem has already shown the failure.
      } finally {
        setPendingResultIds((prev) => {
          const next = new Set(prev);
          next.delete(resultKey);
          return next;
        });
      }
    },
    [addWatchlistItem, getMovieDetails, pendingResultIds, watchlist],
  );

  /**
   * One way to favourite, the same as the detail view's heart: a toggle. The
   * favourite's shelf section is derived from TMDB facts
   * (resolveFavouriteCategory), so nothing is asked.
   */
  const favouriteFor = useCallback(
    (item: WatchlistItem) => findFavouriteFor(favourites, item),
    [favourites],
  );
  const toggleFavourite = useCallback(
    (item: WatchlistItem) => {
      const existing = favouriteFor(item);
      if (existing) {
        void removeFavourite(existing.id);
        return;
      }
      void addFavourite(favouritePayloadFor(item)).catch(() => {
        // addFavourite has already shown the failure.
      });
    },
    [addFavourite, favouriteFor, removeFavourite],
  );

  // Reset form when dialog closes
  useEffect(() => {
    if (!open) {
      setTitle('');
      setAddedItems(new Set());
    }
  }, [open]);

  // The add search follows the type filter; with All it searches films and
  // series together.
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      if (title.length >= 2) {
        const yearMatch = title.match(/\((\d{4})\)\s*$/);
        const year = yearMatch ? parseInt(yearMatch[1]) : undefined;
        const cleanTitle = title.replace(/\s*\(\d{4}\)\s*$/, '').trim();
        if (libraryType === 'all') tmdbSearchMulti(cleanTitle);
        else tmdbSearch(cleanTitle, libraryType === 'tv' ? 'TV Shows' : 'Movies', year);
      }
    }, 500);

    return () => clearTimeout(timer);
  }, [open, title, libraryType, tmdbSearch, tmdbSearchMulti]);

  // One classification per title, rebuilt when the library changes.
  const shelfByItem = useMemo(
    () => new Map(watchlist.map((item) => [titleKey(item), libraryShelf(item)])),
    [watchlist],
  );

  // While a title's detail is open, titles keep the shelf they were on, so
  // marking one watched there does not pull its card off the grid and close
  // the detail (and its "rate it?" prompt) mid-use. The counts stay live;
  // the grid catches up when the detail closes.
  const detailOpen = useDockedDetailOpen();
  const [heldShelves, setHeldShelves] = useState(shelfByItem);
  if (!detailOpen && heldShelves !== shelfByItem) setHeldShelves(shelfByItem);
  const gridShelfOf = useCallback(
    (item: WatchlistItem) => (detailOpen ? heldShelves.get(titleKey(item)) : undefined) ?? shelfByItem.get(titleKey(item)),
    [detailOpen, heldShelves, shelfByItem],
  );

  const categoryItems = useMemo(
    () =>
      selectCategoryItems({
        watchlist,
        libraryType,
        searching,
        searchAllShelves,
        shelfByItem,
        gridShelfOf,
        selectedCategory,
        isAdmin,
      }),
    [watchlist, libraryType, searching, searchAllShelves, shelfByItem, gridShelfOf, selectedCategory, isAdmin],
  );

  const platformCounts = useMemo(
    () => computePlatformCounts(categoryItems, subscribedPlatforms),
    [categoryItems, subscribedPlatforms],
  );
  const genreCounts = useMemo(() => computeGenreCounts(categoryItems), [categoryItems]);
  const autoCategoryCounts = useMemo(() => computeAutoCategoryCounts(categoryItems), [categoryItems]);
  const statusCounts = useMemo(() => computeStatusCounts(categoryItems), [categoryItems]);

  // Time left per show, built only while a time order is picked.
  const finishTimes = useMemo(
    () => computeFinishTimes(categoryItems, byTimeLeft, isEpisodeWatched),
    [categoryItems, byTimeLeft, isEpisodeWatched],
  );

  // Recently watched and Your rating sort on a title's own date and score;
  // keyed here so the hold below can freeze them too.
  const sortKeys = useMemo(
    () => buildSortKeys(categoryItems, sortable, sortOrder),
    [categoryItems, sortable, sortOrder],
  );

  // The order is held while a title's detail is open. Marking episodes
  // watched, undoing a watch or scoring a title there would otherwise
  // re-rank the grid under it, and a card pushed past the rendered page
  // unmounts and closes its own detail. The labels stay live; the order
  // catches up when the detail closes, or at once if the sort or category
  // changes.
  const rankKey = `${selectedCategory}|${libraryType}|${sortOrder}|${byTimeLeft}`;
  const [ranking, setRanking] = useState({ key: rankKey, times: finishTimes, keys: sortKeys });
  if ((ranking.times !== finishTimes || ranking.keys !== sortKeys) && (!detailOpen || ranking.key !== rankKey)) {
    setRanking({ key: rankKey, times: finishTimes, keys: sortKeys });
  }
  const rankTimes = ranking.times;
  const heldKeys = ranking.keys;

  const filteredWatchlist = useMemo(
    () =>
      filterAndSortWatchlist({
        items: categoryItems,
        selectedPlatform,
        subscribedPlatforms,
        selectedGenre,
        selectedAutoCategory,
        selectedStatus,
        searchQuery,
        searching,
        sortable,
        sortOrder,
        byTimeLeft,
        finishTimes,
        rankTimes,
        heldKeys,
      }),
    [
      categoryItems,
      selectedPlatform,
      subscribedPlatforms,
      selectedGenre,
      selectedAutoCategory,
      selectedStatus,
      searchQuery,
      searching,
      sortable,
      sortOrder,
      byTimeLeft,
      finishTimes,
      rankTimes,
      heldKeys,
    ],
  );

  const SHELF_ICON: Record<Shelf, typeof Eye> = {
    Watching: Eye,
    'To watch': Bookmark,
    Upcoming: Bell,
    'Up to date': CalendarClock,
    Finished: CheckCircle,
    'Stopped watching': PauseCircle,
    Hidden: EyeOff,
  };
  const getCategoryIcon = (shelf: Shelf) => {
    const Icon = SHELF_ICON[shelf];
    return <Icon className="h-4 w-4" />;
  };

  const categoryCounts = useMemo(
    () => computeShelfCounts(watchlist, shelfByItem, libraryType, searchQuery),
    [watchlist, shelfByItem, libraryType, searchQuery],
  );

  const totalSearchMatches = useMemo(() => {
    if (!searching) return 0;
    const visibleShelves = isAdmin ? SHELVES : MAIN_SHELVES;
    return visibleShelves.reduce((sum, shelf) => sum + categoryCounts[shelf], 0);
  }, [searching, isAdmin, categoryCounts]);

  // Setup intersection observer for infinite scroll
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setVisibleCount((prev) =>
            Math.min(prev + 48, filteredWatchlist.length),
          );
        }
      },
      { root: resultsScrollRef.current, rootMargin: '120px' },
    );

    const currentTarget = observerTarget.current;
    if (currentTarget) {
      observer.observe(currentTarget);
    }

    return () => {
      if (currentTarget) {
        observer.unobserve(currentTarget);
      }
    };
  }, [filteredWatchlist.length, visibleCount]);

  // Reset the card-contained scroller to the top when switching shelf/search/sort.
  const lastView = useRef(placeView);
  useLayoutEffect(() => {
    if (lastView.current !== placeView) resultsScrollRef.current?.scrollTo({ top: 0 });
    lastView.current = placeView;
  }, [placeView]);

  const visibleWatchlist = useMemo(() => {
    return filteredWatchlist.slice(0, visibleCount);
  }, [filteredWatchlist, visibleCount]);

  // While a time order is picked, each card says what it is ranked by.
  const timeLeftLabel = (item: WatchlistItem) => formatItemTimeLeft(item, byTimeLeft, finishTimes);

  const renderCard = (item: WatchlistItem) => (
    <WatchlistCard
      key={titleKey(item)}
      item={item}
      timeLeft={timeLeftLabel(item)}
      onRemove={isAdmin ? removeWatchlistItem : undefined}
      toggleEpisodeWatched={isAdmin ? toggleEpisodeWatched : undefined}
      toggleSeasonWatched={isAdmin ? toggleSeasonWatched : undefined}
      isEpisodeWatched={isEpisodeWatched}
      isSeasonWatched={isSeasonWatched}
      getAutoStatus={getAutoStatus}
      addToSchedule={isAdmin ? addToSchedule : undefined}
      removeFromSchedule={isAdmin ? removeFromScheduleByWatchlistId : undefined}
      isInSchedule={isInSchedule}
      isFavourite={!!favouriteFor(item)}
      onToggleFavourite={isAdmin ? toggleFavourite : undefined}
      onResync={isAdmin ? syncSingleItem : undefined}
      syncing={syncing}
    />
  );

  const toolbar = (
    <div className="watchlist-toolbar watchlist-library-toolbar space-y-2 py-2">
      {/* Wraps rather than overflowing: past the viewport edge it widens the
          whole page on a phone. ml-auto keeps the actions right if they drop. */}
      <div className="flex min-w-0 flex-wrap items-center justify-start gap-x-3 gap-y-2">
        <WatchlistNav current="library" />
        <LibrarySubNav current="active" />
        <div className="ml-auto flex items-center gap-1">
        {isAdmin && (
          <TmdbSearchDialog
            open={open}
            onOpenChange={setOpen}
            triggerLabel="Add"
            title="Add to Watchlist"
            description="Search and add items to your watchlist."
            searchLabel={libraryType === 'movie' ? 'Search films' : libraryType === 'tv' ? 'Search series' : 'Search films and series'}
            placeholder={libraryType === 'movie' ? 'Type a film name…' : libraryType === 'tv' ? 'Type a series name…' : 'Type a film or series name…'}
            query={title}
            onQueryChange={(value) => { clearTmdbSearch(); setTitle(value); }}
            results={searchResults}
            loading={searchLoading}
            getPosterUrl={getPosterUrl}
            resultKey={(r) => `${r.media_type}-${r.id}`}
            isDisabled={(r) =>
              addedItems.has(`${r.media_type}-${r.id}`)
              || pendingResultIds.has(`${r.media_type}-${r.id}`)
              || Boolean(existingFor(r))
            }
            onSelect={handleAddWatchlistItem}
            renderStatus={(r) => {
              const key = `${r.media_type}-${r.id}`;
              return pendingResultIds.has(key) ? (
                <span className="flex shrink-0 items-center gap-2 whitespace-nowrap text-xs font-bold text-muted-foreground uppercase tracking-wider">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Adding...
                </span>
              ) : addedItems.has(key) ? (
                <span className="shrink-0 whitespace-nowrap text-xs font-bold text-foreground uppercase tracking-wider">
                  Item Added
                </span>
              ) : existingFor(r) ? (
                <span className="shrink-0 whitespace-nowrap text-xs font-bold text-muted-foreground uppercase tracking-wider">
                  Already in watchlist
                </span>
              ) : null;
            }}
          />
        )}

          {isAdmin && (
            <ServicesPopover
              open={servicesOpen}
              onOpenChange={setServicesOpen}
              subscribedPlatforms={subscribedPlatforms}
              onToggle={toggleSubscription}
            />
          )}

          {isAdmin && (
            <Popover open={showSyncLog} onOpenChange={setShowSyncLog}>
              <PopoverTrigger asChild>
                {/* Below sm the icon stands in for "Sync" and "Syncing…". Once
                    a percentage is known it takes the icon's place instead:
                    beside the icon it would push the actions onto a second
                    line at 375px for as long as the sync runs. */}
                <Button variant="ghost" className="gap-2 px-3 sm:px-4" aria-label={syncing ? (syncStep ? `Syncing part ${syncStep}` : syncProgress === null ? 'Syncing' : `Syncing ${syncProgress}%`) : 'Sync'}>
                  <SyncHistoryIcon spinning={syncing} className={cn('h-4 w-4', showSyncCompact && 'max-sm:hidden')} />
                  <span className={showSyncCompact ? 'tabular-nums' : 'sr-only sm:not-sr-only'}>{syncBadgeLabel}</span>
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" collisionPadding={12} className="flex w-[380px] max-w-[calc(100vw-24px)] flex-col gap-4 overflow-hidden" style={{ maxHeight: 'min(480px, var(--radix-popover-content-available-height))' }} aria-label="Sync history">
          <div className="flex shrink-0 items-center justify-between gap-2">
            <h3 className="text-xs font-semibold flex items-center gap-2 text-muted-foreground">
              <History className="h-3 w-3" />
              <DotMatrixText text="SYNC HISTORY" size="xs" />
            </h3>
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => syncWatchlist()}
                // The server refuses a full sync inside its cooldown whatever
                // the button says; disabling it only tells you before you ask.
                disabled={syncing || syncAvailableAt !== null}
                className="relative overflow-hidden h-11"
              >
                {syncing && syncProgress !== null && (
                  <div
                    className="absolute left-0 top-0 bottom-0 bg-primary/20 transition-[width] duration-300 ease-out"
                    style={{ width: `${syncProgress}%` }}
                  />
                )}
                <span className="relative z-10 flex items-center gap-2">
                  <RefreshCcw
                    className={cn('h-3.5 w-3.5', syncing && 'animate-spin')}
                  />
                  <span className="tabular-nums">
                    {syncing
                      ? syncStep ?? (syncProgress === null ? 'Syncing…' : `${syncProgress}%`)
                      : syncAvailableAt !== null
                        ? <CooldownCountdown until={syncAvailableAt} />
                        : 'Sync now'}
                  </span>
                </span>
              </Button>
              {/* Only favourite facts can be stopped; a library sync runs server-side. */}
              {syncing && syncProgress !== null && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={cancelSync}
                  className="h-11 w-11 px-2 text-muted-foreground hover:text-destructive"
                  aria-label="Stop sync"
                  title="Stop sync"
                >
                  <XCircle className="h-3.5 w-3.5" />
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowSyncLog(false)}
                className="h-11 w-11 p-0" aria-label="Close sync history"
              >
                <X className="h-3 w-3" />
              </Button>
            </div>
          </div>
          {displaySyncLog.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-2">
              No sync history yet
            </p>
          ) : (
            <div
              className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain pr-1"
            >
              {displaySyncLog.map((entry) => {
                const failureCountBadge = syncEntryFailureBadge(entry);
                return (
                  <button
                    type="button"
                    key={entry.id}
                    onClick={() => setSelectedSyncEntry(entry)}
                    title="Click to view sync run details"
                    className={cn(
                      'flex w-full min-h-11 items-center justify-between gap-2 text-left text-xs py-2 px-2 rounded transition-colors',
                      entry.is_missed || entry.status === 'error'
                        ? 'bg-destructive/10 hover:border-destructive/50 border border-destructive/25'
                        : entry.error_message
                          ? 'bg-chart-4/10 hover:border-chart-4/50 border border-chart-4/25'
                          : 'bg-secondary/30 hover:bg-secondary/60',
                    )}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {entry.is_missed || entry.status === 'error' ? (
                        <XCircle className="h-2.5 w-2.5 text-destructive flex-shrink-0" />
                      ) : entry.error_message ? (
                        <AlertTriangle className="h-2.5 w-2.5 text-chart-4 flex-shrink-0" />
                      ) : (
                        <CheckCircle className="h-2.5 w-2.5 text-muted-foreground flex-shrink-0" />
                      )}
                      <span
                        className={cn(
                          'px-1 py-px rounded text-xs font-semibold tracking-wide flex-shrink-0',
                          entry.is_missed || entry.status === 'error'
                            ? 'border border-destructive/40 text-destructive'
                            : entry.error_message
                              ? 'border border-chart-4/40 text-chart-4'
                              : 'bg-secondary text-muted-foreground',
                        )}
                      >
                        {syncEntryTypeLabel(entry)}
                      </span>
                      <span
                        className={cn(
                          'truncate',
                          entry.is_missed
                            ? 'text-destructive font-medium'
                            : 'text-muted-foreground',
                        )}
                      >
                        {entry.is_missed
                          ? 'No execution recorded'
                          : `${entry.items_synced} items · ${(entry.duration_ms / 1000).toFixed(1)}s`}
                        {formatSyncPart(entry) && ` · ${formatSyncPart(entry)}`}
                      </span>
                      {failureCountBadge && !entry.is_missed && (
                        <span className="text-xs px-1 py-px rounded border border-destructive/40 text-destructive font-medium flex-shrink-0">
                          {failureCountBadge}
                        </span>
                      )}
                    </div>
                    <span className="text-muted-foreground text-xs whitespace-nowrap flex-shrink-0">
                      {formatSyncTimestamp(entry.synced_at)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          <div className="shrink-0 text-xs text-muted-foreground border-t border-border/50 pt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
            {lastSyncTime && (
              <span>Last synced: {formatRelativeTime(lastSyncTime)}</span>
            )}
            {autoSyncEnabled && (
              <span className="flex items-center gap-1">
                <Timer className="h-2.5 w-2.5" />
                Next auto-sync: {formatNextAutoSync(nextAutoSyncTime)}
              </span>
            )}
          </div>
              </PopoverContent>
            </Popover>
          )}
        </div>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Select
          value={searching && searchAllShelves ? '__all__' : selectedCategory}
          onValueChange={(value) => {
            if (value === '__all__') {
              setSearchAllShelves(true);
              return;
            }
            const shelf = value as Shelf;
            setSelectedCategory(shelf);
            setSortOrder(SHELF_SORTS[shelf][0] ?? 'alphabetical');
            setSelectedPlatform(null); setSelectedGenre(null); setSelectedAutoCategory(null); setSelectedStatus(null);
            if (searching) {
              setSearchAllShelves(false);
            } else {
              setSearchQuery('');
              setSearchAllShelves(true);
            }
          }}
        >
          {/* A search covers every shelf by default; picking a shelf narrows
              an active search to that shelf instead of clearing it. */}
          <SelectTrigger aria-label="Library shelf" className="h-11 w-[156px] sm:w-[210px] shrink-0 text-sm">
            {/* Always given children: Radix portals the picked item's text in
                otherwise, and switching between the two crashes the tree. */}
            <SelectValue>
              {searching && searchAllShelves
                ? `All shelves (${totalSearchMatches})`
                : <span className="flex items-center gap-2">{getCategoryIcon(selectedCategory)}{selectedCategory} ({categoryCounts[selectedCategory]})</span>}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {searching && (
              <>
                <SelectItem value="__all__">
                  <span className="flex items-center gap-2 font-medium">All shelves ({totalSearchMatches})</span>
                </SelectItem>
                <SelectSeparator />
              </>
            )}
            {MAIN_SHELVES.filter((shelf) => shelf !== 'Finished').map((shelf) => (
              <SelectItem key={shelf} value={shelf}>
                <span className="flex items-center gap-2">{getCategoryIcon(shelf)}{shelf} ({categoryCounts[shelf]})</span>
              </SelectItem>
            ))}
            {isAdmin && <SelectSeparator />}
            {isAdmin && MORE_SHELVES.map((shelf) => (
              <SelectItem key={shelf} value={shelf}>
                <span className="flex items-center gap-2 text-muted-foreground">{getCategoryIcon(shelf)}{shelf} ({categoryCounts[shelf]})</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <SegmentedControl label="Show films, series or both" options={LIBRARY_TYPE_OPTIONS} value={libraryType} onChange={setLibraryType} />
        {/* Compact min-width on phones so search shares a row where space allows. */}
        <div className="relative min-w-[9rem] sm:min-w-[12rem] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Search your whole library"
            placeholder="Search library…"
            value={searchQuery}
            onChange={(event) => {
              const next = event.target.value;
              if (!searching && next.trim()) setSearchAllShelves(true);
              setSearchQuery(next);
            }}
            className={cn('h-11 w-full pl-9', searchQuery && 'pr-10')}
          />
          {searchQuery && (
            <Button
              variant="ghost"
              size="icon"
              className="group/clear absolute right-0 top-0 h-11 w-11 text-muted-foreground hover:bg-transparent focus-visible:ring-0 focus-visible:ring-offset-0"
              aria-label="Clear search"
              onClick={() => { setSearchQuery(''); setSearchAllShelves(true); }}
            >
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors group-hover/clear:bg-secondary group-hover/clear:text-secondary-foreground group-focus-visible/clear:ring-2 group-focus-visible/clear:ring-ring">
                <X className="h-4 w-4" />
              </span>
            </Button>
          )}
        </div>
        <LibraryFiltersPopover
          open={filtersOpen}
          onOpenChange={setFiltersOpen}
          libraryType={libraryType}
          selectedPlatform={selectedPlatform}
          onPlatformChange={setSelectedPlatform}
          selectedAutoCategory={selectedAutoCategory}
          onAutoCategoryChange={setSelectedAutoCategory}
          selectedGenre={selectedGenre}
          onGenreChange={setSelectedGenre}
          selectedStatus={selectedStatus}
          onStatusChange={setSelectedStatus}
          platformCounts={platformCounts}
          subscribedPlatforms={subscribedPlatforms}
          autoCategoryCounts={autoCategoryCounts}
          genreCounts={genreCounts}
          statusCounts={statusCounts}
          onReset={() => {
            setSelectedPlatform(null);
            setSelectedGenre(null);
            setSelectedAutoCategory(null);
            setSelectedStatus(null);
          }}
        />
          {sortable && <Select value={sortOrder} onValueChange={value => setSortOrder(value as LibrarySort)}>
            <SelectTrigger aria-label="Sort library" className="h-11 w-[148px] sm:w-[208px] shrink-0"><SelectValue /></SelectTrigger>
            <SelectContent>
              {sortOptions.map((option) => (
                <SelectItem key={option} value={option}>
                  {option === 'finish' && libraryType === 'movie' ? 'Shortest first' : SORT_LABELS[option]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>}
      </div>
    </div>
  );

  if (redirect) {
    const next = new URLSearchParams(viewParams);
    next.delete('category');
    next.delete('view');
    return <Navigate to={{ pathname: redirect, search: next.toString() }} replace />;
  }

  return (
    <AppShell title="Watchlist" subtitle="What I'm watching" layout="contained" toolbar={toolbar}>
      <div className="flex flex-1 min-h-0 flex-col">
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 py-2 sm:py-3">
          <div className="space-y-1">
            <CountLabel
              count={loading ? undefined : filteredWatchlist.length}
              noun={searching
                ? `${filteredWatchlist.length === 1 ? 'result' : 'results'} ${searchAllShelves ? 'across your library' : `on ${selectedCategory}`}`
                : selectedCategory.toLowerCase()}
            />
            <p className="text-sm text-muted-foreground [@media(max-height:560px)]:hidden">
              {searching ? (searchAllShelves ? 'Searching every shelf.' : `Searching on ${selectedCategory} only.`) : SHELF_HINTS[selectedCategory]}
            </p>
          </div>
        </div>
        <div
          ref={resultsScrollRef}
          tabIndex={0}
          role="region"
          aria-label="Library results"
          className="app-scroll flex-1 min-h-0 overflow-y-auto overscroll-contain -mx-4 px-4 py-4 md:mx-0 md:px-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          {loading ? (
            <CardGrid>
              {[...Array(12)].map((_, i) => (
                <Skeleton key={i} className="h-64 rounded-lg" />
              ))}
            </CardGrid>
          ) : filteredWatchlist.length === 0 ? (
            <p className="text-center py-16 text-muted-foreground">
              {searching ? `Nothing ${searchAllShelves ? 'in your library' : `on ${selectedCategory}`} matches “${searchQuery.trim()}”` : `Nothing on ${selectedCategory} yet`}
            </p>
          ) : searching && searchAllShelves ? (
            <div className="space-y-8">
              {SHELVES.map((shelf) => {
                // The held shelf, as on a single shelf: a title marked watched
                // from its detail stays in its section until the detail closes.
                const onShelf = visibleWatchlist.filter((item) => gridShelfOf(item) === shelf);
                if (onShelf.length === 0) return null;
                return (
                  <section key={shelf} aria-label={`${shelf}: ${onShelf.length}`} className="space-y-4">
                    <h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">{getCategoryIcon(shelf)}{shelf} · {onShelf.length}</h2>
                    <CardGrid>{onShelf.map(renderCard)}</CardGrid>
                  </section>
                );
              })}
            </div>
          ) : (
            <CardGrid>{visibleWatchlist.map(renderCard)}</CardGrid>
          )}
          {visibleCount < filteredWatchlist.length && (
            <div ref={observerTarget} className="flex items-center justify-center py-6">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-11 px-4"
                onClick={() =>
                  setVisibleCount((prev) =>
                    Math.min(prev + 48, filteredWatchlist.length),
                  )
                }
              >
                Show more ({filteredWatchlist.length - visibleCount} remaining)
              </Button>
            </div>
          )}
        </div>

      </div>

      <SyncDetailDialog
        entry={selectedSyncEntry}
        open={Boolean(selectedSyncEntry)}
        onOpenChange={(open) => {
          if (!open) setSelectedSyncEntry(null);
        }}
      />
    </AppShell>
  );
};

export default Watchlist;
