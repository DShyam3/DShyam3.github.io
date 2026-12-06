import { useEffect, useId, useRef, useState, type ReactNode, type Ref, type RefObject } from 'react';
import { Check, ChevronDown, EyeOff, Loader2, Plus, Search, X } from 'lucide-react';
import { Button, type ButtonProps } from '@/components/ui/button';
import { HoldButton } from '@/components/ui/hold-button';
import { InfoTip } from '@/components/ui/info-tip';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { CardGrid } from '@/components/shared/CardGrid';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { useAuth } from '@/contexts/AuthContext';
import { useWorkspaceInspector } from '@/contexts/WorkspaceInspectorContext';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { cn } from '@/lib/utils';
import { useWatchlist } from '../useWatchlist';
import { useTMDB } from '../useTMDB';
import type { TMDBResult } from '../useTMDB';
import { newItemFromDetails } from '../new-item';
import { findExistingTitle } from '../existing-title';
import { discoveryDate, discoveryKey, keepHeldInPlace, type DiscoveryItem, type DiscoveryMedia, type HeldTile } from '../discovery';
import { SKIP_DAYS } from '../discovery-answers';
import { useDiscovery, type DiscoveryFranchiseGroup } from '../useDiscovery';
import { discoveryAddPayload } from '../discovery-add';
import type { OrderEntryView } from '../franchise';
import type { LibraryType } from '../library-state';
import type { WatchedWhen } from '../watched-when';
import { todayLocal } from '../watched-when';
import { useKeepFocusInList } from '../keep-focus';
import { EntryList } from './franchise/EntryList';
import { EntryPreviewDialog, TmdbPreviewBody } from './franchise/EntryPreviewDialog';
import { DiscoverAnswersDialog } from './DiscoverAnswersDialog';
import { FranchiseCard } from './franchise/FranchiseCard';
import { useAddToLibrary } from './franchise/useAddToLibrary';
import { PersonalRating } from './PersonalRating';
import { RateWatchedEntry } from './RateWatchedEntry';
import { PosterCard } from './PosterCard';
import { TmdbSearchDialog } from './TmdbSearchDialog';
import { WatchedWhenMenu } from './WatchedWhenMenu';
import { previewSlug, useTitleInAddress } from '../useTitleInAddress';
import { WatchlistDetailDialog } from './WatchlistDetailDialog';

type Detail = NonNullable<Awaited<ReturnType<ReturnType<typeof useTMDB>['getMovieDetails']>>>;

const titleOf = (item: DiscoveryItem) => item.title || item.name || 'Untitled';
const mediaLabel = (item: DiscoveryItem) => (item.media === 'movie' ? 'Film' : 'Series');

/** "2014 · Film" for the back catalogue, "Thu 27 Nov · Film" (with year if another year) for what is coming. */
function metaLine(item: DiscoveryItem): string {
  const date = discoveryDate(item);
  if (!date) return mediaLabel(item);
  if (item.kind === 'upcoming') {
    const parsed = new Date(`${date.slice(0, 10)}T12:00:00`);
    const includeYear = parsed.getFullYear() !== new Date().getFullYear();
    const when = parsed.toLocaleDateString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      ...(includeYear && { year: 'numeric' }),
    });
    return `${when} · ${mediaLabel(item)}`;
  }
  return `${date.slice(0, 4)} · ${mediaLabel(item)}`;
}

/**
 * Add, or add as already seen. Details come from TMDB first, the same way the
 * library's own add search builds a row.
 */
function useAddSuggestion(item: DiscoveryItem) {
  const { addWatchlistItem } = useWatchlist();
  const { getMovieDetails } = useTMDB();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [detail, setDetail] = useState<Detail | null>(null);
  const fetchDetail = async () => {
    const data = detail ?? await getMovieDetails(item.id, item.media);
    if (!data) throw new Error('Unavailable');
    setDetail(data);
    return data;
  };
  const run = async <T,>(action: () => Promise<T>, failure: string): Promise<T | undefined> => {
    setPending(true); setError('');
    try { return await action(); } catch { setError(failure); return undefined; } finally { setPending(false); }
  };
  /**
   * The title as the library stores it once it is there (added, or already
   * there under that title); null if the add failed or the same add is
   * already in flight.
   */
  const add = async (watched: boolean, watchedWhen?: WatchedWhen): Promise<string | null> => (await run(async () => {
    const data = await fetchDetail();
    const payload = discoveryAddPayload(item, data, watched);
    // The library refresh removes this suggestion once the save succeeds.
    return (await addWatchlistItem(payload, { watchedWhen, seasons: data.seasons })) ? payload.title : null;
  }, 'Could not add this title. Please try again.')) ?? null;
  const loadDetail = () => run(async () => { await fetchDetail(); }, 'Could not load details. Try again.');
  return { pending, error, detail, add, loadDetail };
}

function SuggestionActions({ item, onDismiss, onSeen, onNotSeen, actions, layout }: {
  item: DiscoveryItem;
  onDismiss: () => void;
  onSeen: (when: WatchedWhen) => void;
  /** Only under HAVE YOU ALREADY WATCHED?, which asks whether you have seen it. */
  onNotSeen?: () => void;
  actions: ReturnType<typeof useAddSuggestion>;
  layout: 'tile' | 'row';
}) {
  const { isAdmin } = useAuth();
  const title = titleOf(item);
  // Only a released title can already have been seen; recommendations can
  // be dated in the future too.
  const date = discoveryDate(item).slice(0, 10);
  const released = item.kind !== 'upcoming' && (!date || date <= new Date().toLocaleDateString('en-CA'));
  // Seen it asks when, as Mark as watched does: a title seen years ago must
  // not land in the Diary as watched today.
  const seenIt = (children: ReactNode, style: { size: ButtonProps['size']; className: string; label?: string }) => (
    <WatchedWhenMenu
      releaseDate={date || undefined}
      releaseText={item.media === 'tv' ? 'On each episode\'s air date' : undefined}
      disabled={actions.pending}
      onPick={onSeen}
      variant="outline"
      {...style}
    >
      {children}
    </WatchedWhenMenu>
  );
  if (layout === 'row') {
    return (
      <div className="flex flex-wrap gap-2">
        {isAdmin && <Button onClick={() => { void actions.add(false); }} disabled={actions.pending}><Plus className="h-4 w-4" />Add to watchlist</Button>}
        {isAdmin && released && seenIt(<><Check className="h-4 w-4" />Seen it</>, { size: 'default', className: 'min-h-11 text-sm' })}
        {onNotSeen && <Button variant="outline" onClick={onNotSeen} disabled={actions.pending}><EyeOff className="h-4 w-4" />Haven’t seen it</Button>}
        <Button variant="ghost" onClick={onDismiss} disabled={actions.pending}><X className="h-4 w-4" />Not interested</Button>
      </div>
    );
  }
  // Under the card's text, never over the artwork (DESIGN_SYSTEM.md); aligned
  // footer bar matching Library's schedule action row, with 44px touch targets.
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-1 border-t px-2 py-2">
      {isAdmin && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="outline" size="icon" className="h-11 w-11" onClick={() => { void actions.add(false); }} disabled={actions.pending} aria-label={`Add ${title} to watchlist`}>
              <Plus className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Add to watchlist</TooltipContent>
        </Tooltip>
      )}
      {isAdmin && released && seenIt(<Check className="h-4 w-4" />, { size: 'icon', className: 'h-11 w-11', label: `Add ${title} as already watched` })}
      {onNotSeen && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon" className="h-11 w-11 text-muted-foreground" onClick={onNotSeen} disabled={actions.pending} aria-label={`Haven’t seen it — ${title}`}>
              <EyeOff className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Haven’t seen it</TooltipContent>
        </Tooltip>
      )}
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="icon" className="h-11 w-11 text-muted-foreground" onClick={onDismiss} disabled={actions.pending} aria-label={`Not interested in ${title}`}>
            <X className="h-4 w-4" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Not interested</TooltipContent>
      </Tooltip>
    </div>
  );
}

function SuggestionTile({ item, onDismiss, onNotSeen, onHold, onRelease }: {
  item: DiscoveryItem;
  onDismiss: () => void;
  onNotSeen?: () => void;
  /** Keeps the tile in its place once its title joins the library, until `onRelease`. */
  onHold: () => void;
  onRelease: () => void;
}) {
  const { getPosterUrl } = useTMDB();
  const { watchlist, setPersonalRating, ratingsStatus } = useWatchlist();
  const actions = useAddSuggestion(item);
  const [open, setOpen] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  // Logged with Seen it: the tile offers the rating in place of its actions,
  // and goes once rated or skipped. `title` is the library's, for finding
  // the row the way the add matched it.
  const [logged, setLogged] = useState<{ title: string; focus: boolean } | null>(null);
  const posterRef = useRef<HTMLButtonElement>(null);
  const title = titleOf(item);
  const poster = item.poster_path && !imageFailed ? getPosterUrl(item.poster_path) : null;
  const openDetail = () => { setOpen(true); if (!actions.detail) void actions.loadDetail(); };
  const category = item.media === 'movie' ? 'Movies' : 'TV Shows';
  const libraryItem = logged
    ? watchlist.find((row) => row.category === category && (row.tmdb_id === item.id || row.title.toLowerCase() === logged.title.toLowerCase()))
    : undefined;
  // Only once the scores are in: until then an unrated title may only look
  // unrated, and a save onto a failed read would leave every other title
  // looking unrated too.
  const offer = !!logged && ratingsStatus === 'ready' && !!libraryItem && libraryItem.personal_rating == null;
  const prompt = item.media === 'movie' ? 'Watched — rate it?' : 'Seen it — rate the show?';
  const letGo = () => { setLogged(null); onRelease(); };
  // Nothing to offer for good: the scores failed to load, or the title
  // already has one (a library row found by its title).
  useEffect(() => {
    if (logged && (ratingsStatus === 'failed' || libraryItem?.personal_rating != null)) letGo();
  });
  const seen = async (when: WatchedWhen) => {
    // The Seen it menu's item, drawn outside the tile, holds focus until the save lands.
    const picked = document.activeElement;
    onHold();
    setOpen(false);
    const stored = await actions.add(true, when);
    if (stored === null) { onRelease(); return; }
    // Rate takes focus only from a control this tile is about to take away,
    // never from somewhere the owner has moved on to.
    const active = document.activeElement;
    setLogged({
      title: stored,
      focus: !active || active === document.body || active === picked || !!posterRef.current?.closest('article')?.contains(active),
    });
  };
  return (
    <>
      <PosterCard
        title={title}
        poster={poster}
        onOpen={openDetail}
        cardRef={posterRef}
        subtitle={metaLine(item)}
        meta={
          <>
            {/* A wildcard is labelled like a franchise release: it is not a seed's suggestion. */}
            {offer ? (
              <span className="truncate text-xs font-medium text-primary">{prompt}</span>
            ) : item.kind === 'recommendation' && !item.wildcard ? (
              <span className="truncate text-xs text-muted-foreground" title={item.reason}>
                {item.shortReason ?? item.reason}
              </span>
            ) : item.shortReason ? (
              <span className="truncate text-xs font-medium text-primary" title={item.reason}>
                {item.shortReason}
              </span>
            ) : <span />}
            {actions.pending ? (
              <span role="status" className="truncate text-xs text-muted-foreground">Adding…</span>
            ) : actions.error && !open ? (
              <span role="alert" className="truncate text-xs text-destructive">{actions.error}</span>
            ) : null}
          </>
        }
        footer={logged ? (
          // One row, the height of the actions it replaces; the prompt is in the meta line.
          <div className="flex shrink-0 items-center gap-1 border-t px-2 py-2">
            {offer && libraryItem ? (
              <PersonalRating
                label={`Your rating of ${title}`}
                value={libraryItem.personal_rating}
                onChange={async (rating) => { await setPersonalRating(libraryItem, rating); letGo(); }}
                prompt={prompt}
                showLabel={false}
                onSkip={letGo}
                autoFocus={logged.focus}
              />
            ) : (
              <>
                <span role="status" className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                  {ratingsStatus === 'loading' ? 'Loading your ratings…' : 'Saving…'}
                </span>
                <Button type="button" variant="ghost" size="sm" className="min-h-11 text-xs" onClick={letGo} aria-label={`Skip rating ${title}`}>
                  Skip
                </Button>
              </>
            )}
          </div>
        ) : (
          <SuggestionActions item={item} onDismiss={onDismiss} onSeen={(when) => { void seen(when); }} onNotSeen={onNotSeen} actions={actions} layout="tile" />
        )}
      />
      {open && (
        <SuggestionInspector
          item={item}
          title={title}
          poster={poster}
          actions={actions}
          logged={Boolean(logged)}
          onClose={() => setOpen(false)}
          onPosterError={() => setImageFailed(true)}
          onDismiss={() => { setOpen(false); onDismiss(); }}
          onSeen={(when) => { void seen(when); }}
          onNotSeen={onNotSeen && (() => { setOpen(false); onNotSeen(); })}
        />
      )}
    </>
  );
}

/** Mounted only while a suggestion tile is open so closed tiles don't subscribe to the inspector context. */
function SuggestionInspector({
  item,
  title,
  poster,
  actions,
  logged,
  onClose,
  onPosterError,
  onDismiss,
  onSeen,
  onNotSeen,
}: {
  item: DiscoveryItem;
  title: string;
  poster: string | null;
  actions: ReturnType<typeof useAddSuggestion>;
  logged: boolean;
  onClose: () => void;
  onPosterError: () => void;
  onDismiss: () => void;
  onSeen: (when: WatchedWhen) => void;
  onNotSeen?: () => void;
}) {
  const instanceId = useId();
  const { claimDockedDetail, updateDockedDetail, releaseDockedDetail } = useWorkspaceInspector();
  useTitleInAddress(previewSlug(item.media, item.id), instanceId, true, onClose);
  const claimedRef = useRef(false);
  const isTVShow = item.media === 'tv';

  useEffect(() => {
    const dock = claimedRef.current ? updateDockedDetail : claimDockedDetail;
    claimedRef.current = true;
    const reason =
      item.kind === 'recommendation'
        ? { text: item.reason, emphasize: false }
        : item.kind === 'upcoming' && item.shortReason
          ? { text: item.reason, emphasize: true }
          : null;
    dock(instanceId, {
      id: `discover-${item.media}-${item.id}-${instanceId}`,
      eyebrow: isTVShow ? 'TV Series Inspector' : 'Movie Inspector',
      title,
      onClose,
      onReplaced: onClose,
      node: (
        <TmdbPreviewBody
          title={title}
          mediaType={item.media}
          tmdbId={item.id}
          poster={actions.detail?.poster || poster}
          metaText={metaLine(item)}
          detail={actions.detail}
          fallbackOverview={item.overview}
          loading={actions.pending}
          reason={reason}
          errorMessage={actions.error || null}
          onPosterError={onPosterError}
          actions={
            !logged ? (
              <SuggestionActions
                item={item}
                onDismiss={onDismiss}
                onSeen={onSeen}
                onNotSeen={onNotSeen}
                actions={actions}
                layout="row"
              />
            ) : null
          }
        />
      ),
    });
  }, [
    instanceId,
    item,
    isTVShow,
    title,
    poster,
    actions,
    logged,
    onClose,
    onPosterError,
    onDismiss,
    onSeen,
    onNotSeen,
    claimDockedDetail,
    updateDockedDetail,
  ]);

  useEffect(() => {
    return () => {
      claimedRef.current = false;
      releaseDockedDetail(instanceId);
    };
  }, [instanceId, releaseDockedDetail]);

  return null;
}

const tileKey = (item: DiscoveryItem) => discoveryKey(item.media, item.id);

/**
 * A grid of suggestion tiles, with `heading` above it while it has any. It
 * stays mounted when `items` empties, so a tile still offering its rating
 * outlives the last of the others.
 */
function TileGrid({ items, type = 'all', onDismiss, onNotSeen, heading, footer, className, fallbackRef }: {
  items: DiscoveryItem[];
  /** The tab: a held tile of the other media waits out of sight. */
  type?: LibraryType;
  onDismiss: (item: DiscoveryItem) => void;
  onNotSeen?: (media: DiscoveryMedia, id: number) => void;
  heading?: ReactNode;
  /** Below the grid, given the tiles shown less any still being logged with Seen it. */
  footer?: (answerable: DiscoveryItem[]) => ReactNode;
  className?: string;
  /** Takes focus when the last tile leaves under it. */
  fallbackRef?: RefObject<HTMLElement | null>;
}) {
  // A tile logged with Seen it leaves `items` as its title joins the library;
  // it is held where it was while it offers the rating.
  const [held, setHeld] = useState<HeldTile<DiscoveryItem>[]>([]);
  const gridRef = useRef<HTMLDivElement>(null);
  // A held tile of the other media is let go on a tab change: hidden, its
  // tile would unmount and forget it was asking. Filtered here too for the
  // render before that lands.
  useEffect(() => {
    const ofType = (entry: HeldTile<DiscoveryItem>) => type === 'all' || entry.item.media === type;
    setHeld((current) => (current.every(ofType) ? current : current.filter(ofType)));
  }, [type]);
  const shown = keepHeldInPlace(items, held.filter((entry) => type === 'all' || entry.item.media === type), tileKey);
  const placeOf = (list: readonly DiscoveryItem[], key: string) => Math.max(0, list.findIndex((candidate) => tileKey(candidate) === key));
  const hold = (item: DiscoveryItem) => {
    const key = tileKey(item);
    const after = shown.slice(0, placeOf(shown, key)).map(tileKey);
    setHeld((current) => (current.some((entry) => tileKey(entry.item) === key) ? current : [...current, { item, after }]));
  };
  // A tile still in `items` (its save failed) stays on release, and keeps its focus.
  const release = (item: DiscoveryItem) => {
    const key = tileKey(item);
    setHeld((current) => (current.some((entry) => tileKey(entry.item) === key) ? current.filter((entry) => tileKey(entry.item) !== key) : current));
  };
  // A tile that leaves (answered, added, or released after Seen it) hands
  // focus to the tile now in its place. A held tile is no longer in `items`:
  // focus waits for the render it leaves in.
  const listed = new Set(items.map(tileKey));
  const onFocus = useKeepFocusInList(
    shown.map(tileKey),
    () => [...(gridRef.current?.querySelectorAll<HTMLElement>('article') ?? [])],
    { fallback: fallbackRef, leaving: (key) => !listed.has(key) },
  );
  if (shown.length === 0) return null;
  return (
    <div ref={gridRef} className={className} onFocus={onFocus}>
      {heading}
      <CardGrid>
        {shown.map((item) => (
          <SuggestionTile
            key={tileKey(item)}
            item={item}
            onDismiss={() => onDismiss(item)}
            onNotSeen={onNotSeen && (() => onNotSeen(item.media, item.id))}
            onHold={() => hold(item)}
            onRelease={() => release(item)}
          />
        ))}
      </CardGrid>
      {footer?.(shown.filter((item) => !held.some((entry) => tileKey(entry.item) === tileKey(item))))}
    </div>
  );
}

function DiscoveryFranchiseCard({
  group,
  onOpen,
  onAddToLibrary,
  onSeenIt,
  onNotSeen,
  notSeen,
  onDismiss,
  onToggleStopped,
  isAdding,
}: {
  group: DiscoveryFranchiseGroup;
  onOpen: (entry: OrderEntryView) => void;
  onAddToLibrary?: (entry: OrderEntryView) => void;
  onSeenIt?: (entry: OrderEntryView, when: WatchedWhen) => void;
  onNotSeen?: (entry: OrderEntryView) => void;
  notSeen?: ReadonlySet<string>;
  onDismiss: (entry: OrderEntryView) => void;
  onToggleStopped?: (entry: OrderEntryView) => void;
  isAdding: (key: string) => boolean;
}) {
  const [open, setOpen] = useState(false);
  const { view } = group;
  return (
    <FranchiseCard
      name={group.name}
      summary={[
        `${view.watched} of ${view.total} watched`,
        group.missingCount > 0 ? `${group.missingCount} not in library` : null,
        group.hasGap ? 'Gap in series' : null,
      ].filter(Boolean).join(' · ')}
      nextUp={view.nextUp?.title}
      strip={view.entries.map((e) => ({
        key: e.key,
        poster: e.poster,
        mediaType: e.mediaType,
        watched: e.state === 'watched',
      }))}
      open={open}
      onToggle={() => setOpen((v) => !v)}
    >
      <EntryList
        view={view}
        onOpen={onOpen}
        onAddToLibrary={onAddToLibrary}
        onSeenIt={onSeenIt}
        onNotSeen={onNotSeen}
        notSeen={notSeen}
        onDismiss={onDismiss}
        onToggleStopped={onToggleStopped}
        isAdding={isAdding}
      />
    </FranchiseCard>
  );
}

/** A direct lookup for titles that did not surface among Discover's suggestions. */
function DiscoverAddSearch({ type }: { type: LibraryType }) {
  const { watchlist, loading: libraryLoading, addWatchlistItem } = useWatchlist();
  const { results, search, searchMulti, clearSearch, getPosterUrl, getMovieDetails, loading } = useTMDB();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [pending, setPending] = useState<Set<string>>(new Set());

  const existingFor = (result: TMDBResult) => findExistingTitle(watchlist, result);

  const alreadyWatched = (result: TMDBResult) => {
    const existing = existingFor(result);
    if (!existing) return false;
    if (existing.category === 'Movies') return existing.watched === true;
    const aired = (existing.seasons ?? []).filter((season) => season.season_number > 0)
      .flatMap((season) => season.episodes)
      .filter((episode) => !!episode.release_date && episode.release_date.slice(0, 10) <= todayLocal());
    return aired.length > 0 && aired.every((episode) => episode.watched);
  };

  useEffect(() => {
    if (!open) {
      setQuery('');
      clearSearch();
      return;
    }
    if (query.trim().length < 2) return;
    const timer = setTimeout(() => {
      const yearMatch = query.match(/\((\d{4})\)\s*$/);
      const year = yearMatch ? Number(yearMatch[1]) : undefined;
      const title = query.replace(/\s*\(\d{4}\)\s*$/, '').trim();
      if (type === 'all') void searchMulti(title);
      else void search(title, type === 'tv' ? 'TV Shows' : 'Movies', year);
    }, 500);
    return () => clearTimeout(timer);
  }, [open, query, type, search, searchMulti, clearSearch]);

  const add = async (result: TMDBResult, watchedWhen: WatchedWhen) => {
    const key = `${result.media_type}-${result.id}`;
    if (libraryLoading || pending.has(key) || existingFor(result)) return;
    setPending((current) => new Set(current).add(key));
    try {
      const details = await getMovieDetails(result.id, result.media_type);
      if (!details) return;
      await addWatchlistItem(
        { ...newItemFromDetails(details, result.media_type === 'tv' ? 'TV Shows' : 'Movies'), watched: true },
        { seasons: details.seasons, watchedWhen },
      );
    } catch {
      // The watchlist mutation shows its own failure toast.
    } finally {
      setPending((current) => {
        const next = new Set(current);
        next.delete(key);
        return next;
      });
    }
  };

  return (
    <TmdbSearchDialog
      open={open}
      onOpenChange={setOpen}
      triggerLabel="Search watched titles"
      trigger={
        <Button variant="outline" className="h-auto min-h-14 w-full justify-start gap-3 rounded-xl border-border/60 bg-card px-4 py-3 text-left text-muted-foreground hover:text-foreground">
          <Search className="h-5 w-5 shrink-0" />
          <span className="min-w-0 flex-1">Search for a film or series you watched…</span>
          <Plus className="h-4 w-4 shrink-0" />
        </Button>
      }
      title="Log a watched title"
      description="Pick a title and when you watched it."
      searchLabel={type === 'movie' ? 'Search films' : type === 'tv' ? 'Search series' : 'Search films and series'}
      placeholder={type === 'movie' ? 'Type a film name…' : type === 'tv' ? 'Type a series name…' : 'Type a film or series name…'}
      query={query}
      onQueryChange={(value) => { clearSearch(); setQuery(value); }}
      results={results}
      loading={loading}
      getPosterUrl={getPosterUrl}
      resultKey={(result) => `${result.media_type}-${result.id}`}
      isDisabled={(result) => pending.has(`${result.media_type}-${result.id}`) || !!existingFor(result)}
      renderActions={(result) => {
        if (existingFor(result)) return null;
        const key = `${result.media_type}-${result.id}`;
        const releaseDate = result.release_date || result.first_air_date;
        const notOutYet = !!releaseDate && releaseDate.slice(0, 10) > todayLocal();
        return (
          <div className="mt-3">
            <WatchedWhenMenu
              releaseDate={releaseDate || undefined}
              releaseText={result.media_type === 'tv' ? "On each episode's air date" : undefined}
              disabled={libraryLoading || notOutYet || pending.has(key)}
              onPick={(when) => { void add(result, when); }}
              size="default"
              className="min-h-11"
            >
              {libraryLoading ? 'Checking library…' : notOutYet ? 'Not out yet' : 'Seen it · choose when'}
            </WatchedWhenMenu>
          </div>
        );
      }}
      renderStatus={(result) => {
        const key = `${result.media_type}-${result.id}`;
        const existing = existingFor(result);
        return pending.has(key) ? (
          <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />Adding…
          </span>
        ) : existing ? (
          <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{alreadyWatched(result) ? 'Already watched' : 'Already in library'}</span>
        ) : null;
      }}
    />
  );
}

export type DiscoverSection = 'all' | 'coming_soon' | 'already_watched' | 'might_like';

export const DISCOVER_SECTION_OPTIONS: ReadonlyArray<{ key: DiscoverSection; label: string }> = [
  { key: 'coming_soon', label: 'Upcoming' },
  { key: 'might_like', label: 'For you' },
];

type UpcomingBucket = { key: string; label: string; items: DiscoveryItem[] };

/** Group upcoming titles into calm release horizons: This month, Next month, Later. */
function groupUpcomingByHorizon(items: readonly DiscoveryItem[], now = new Date()): UpcomingBucket[] {
  const thisMonthKey = now.getFullYear() * 12 + now.getMonth();
  const nextMonthKey = thisMonthKey + 1;
  const thisMonth: DiscoveryItem[] = [];
  const nextMonth: DiscoveryItem[] = [];
  const later: DiscoveryItem[] = [];

  for (const item of items) {
    const raw = discoveryDate(item);
    if (!raw || raw.length < 7) {
      later.push(item);
      continue;
    }
    const year = Number(raw.slice(0, 4));
    const month = Number(raw.slice(5, 7)) - 1;
    if (!Number.isFinite(year) || !Number.isFinite(month)) {
      later.push(item);
      continue;
    }
    const ym = year * 12 + month;
    if (ym <= thisMonthKey) thisMonth.push(item);
    else if (ym === nextMonthKey) nextMonth.push(item);
    else later.push(item);
  }

  return [
    { key: 'this-month', label: 'This month', items: thisMonth },
    { key: 'next-month', label: 'Next month', items: nextMonth },
    { key: 'later', label: 'Later', items: later },
  ].filter((bucket) => bucket.items.length > 0);
}

function useDiscoverDisclosure(id: string) {
  const storageKey = `watchlist-${id}-open`;
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(storageKey) !== 'false';
    } catch {
      return true;
    }
  });
  const toggle = () => {
    setOpen(!open);
    try {
      localStorage.setItem(storageKey, String(!open));
    } catch {
      // The choice resets next visit.
    }
  };
  return { open, toggle };
}

/**
 * One Discover part. Its heading opens and closes it, remembered per part on
 * this browser. The body stays mounted while closed, so its grids keep their
 * held tiles and focus targets. Shown alone by the section picker, it stays open.
 */
function DiscoverPart({ id, title, collapsible, open, toggle, info, sectionRef, children }: {
  id: string;
  title: string;
  collapsible: boolean;
  open: boolean;
  toggle: () => void;
  /** An `InfoTip` beside the heading: what the part shows and how it is ordered. */
  info?: ReactNode;
  /** A focus target: the section takes focus when its own controls are gone. */
  sectionRef?: Ref<HTMLElement>;
  children: ReactNode;
}) {
  const label = <DotMatrixText text={title} size="sm" />;
  return (
    <section ref={sectionRef} tabIndex={sectionRef ? -1 : undefined} className="min-w-0" aria-labelledby={id}>
      <div className="flex items-center gap-2">
        <h2 id={id} className="min-w-0">
          {collapsible ? (
            <button
              type="button"
              aria-expanded={open}
              aria-controls={`${id}-body`}
              onClick={toggle}
              className="flex items-center gap-2 rounded-md text-left"
            >
              {label}
              <ChevronDown
                aria-hidden="true"
                className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-out motion-reduce:transition-none', !open && '-rotate-90')}
              />
            </button>
          ) : label}
        </h2>
        {info}
      </div>
      <div id={`${id}-body`} hidden={collapsible && !open} className="space-y-4 pt-1">
        {children}
      </div>
    </section>
  );
}

/** Discover: what is coming that you do not follow, grouped franchises/spin-offs you have started, then "more like this". */
export function DiscoverySection({ type, section = 'all' }: { type: LibraryType; section?: DiscoverSection }) {
  const comingSoonDisclosure = useDiscoverDisclosure('discover-coming-soon');
  const alreadyWatchedDisclosure = useDiscoverDisclosure('discover-already-watched');
  const mightLikeDisclosure = useDiscoverDisclosure('discover-might-like');
  const discovery = useDiscovery(type, {
    upcoming: section === 'coming_soon' || (section === 'all' && comingSoonDisclosure.open),
    likelySeen: section === 'already_watched' || (section === 'all' && alreadyWatchedDisclosure.open),
    recommendations: section === 'might_like' || (section === 'all' && mightLikeDisclosure.open),
  });
  const { isAdmin } = useAuth();
  const { watchlist, getAutoStatus, isEpisodeWatched, isSeasonWatched, toggleEpisodeWatched } = useWatchlist();
  const { addToLibrary, toggleStopped, isAdding } = useAddToLibrary();
  const [selected, setSelected] = useState<{ id: string; category: 'Movies' | 'TV Shows' } | null>(null);
  const [previewEntry, setPreviewEntry] = useState<OrderEntryView | null>(null);
  const [resetFailed, setResetFailed] = useState(false);
  const { askDelete: askReset, deleteDialog: resetDialog } = useDeleteConfirm();
  // Likely seen's last "None of these", for its status line and Undo.
  const [noneMarked, setNoneMarked] = useState<{ items: DiscoveryItem[]; undo: 'idle' | 'pending' | 'failed' } | null>(null);
  const undoRef = useRef<HTMLButtonElement>(null);
  const noneRef = useRef<HTMLButtonElement>(null);
  const alreadyWatchedRef = useRef<HTMLElement>(null);
  const comingSoonRef = useRef<HTMLElement>(null);
  const mightLikeRef = useRef<HTMLElement>(null);
  const franchiseGridRef = useRef<HTMLDivElement>(null);
  const footerRef = useRef<HTMLDivElement>(null);
  // An answer that empties a card's last question removes the card: focus
  // goes to the card now in its place, or the section.
  const onFranchiseFocus = useKeepFocusInList(
    discovery.franchises.map((group) => group.key),
    () => [...(franchiseGridRef.current?.children ?? [])] as HTMLElement[],
    { fallback: alreadyWatchedRef },
  );
  // While None of these's own line says "Finding more…", this one keeps quiet.
  const findingMoreShown = noneMarked !== null && noneMarked.undo !== 'failed' && discovery.likelySeenLoadingMore;
  const alreadyWatchedStatus = discovery.likelySeenLoading || (discovery.likelySeenSearching && !findingMoreShown)
    ? 'Finding titles you may have seen…'
    : !discovery.franchisesLoading && !discovery.franchisesFailed && !discovery.likelySeenSearching
      && discovery.franchises.length === 0 && discovery.likelySeen.length === 0
      ? 'Nothing to ask about here.'
      : '';
  // The grid may empty under the button while the next page loads: focus
  // goes to Undo, which stays put, rather than falling to the page.
  useEffect(() => {
    if (noneMarked?.undo === 'idle') undoRef.current?.focus();
  }, [noneMarked]);
  const noneOfThese = (items: DiscoveryItem[]) => {
    if (items.length === 0) return;
    discovery.noneOfTheseLikelySeen(items);
    setNoneMarked({ items, undo: 'idle' });
  };
  const undoNoneOfThese = async () => {
    if (!noneMarked) return;
    setNoneMarked({ ...noneMarked, undo: 'pending' });
    try {
      await discovery.unmarkNotSeen(noneMarked.items);
      setNoneMarked(null);
      // Undo leaves with its status: focus goes back to the button it undid,
      // once the titles are back, or to the section.
      requestAnimationFrame(() => {
        noneRef.current?.focus();
        // Gone, or hidden because its part was closed meanwhile: the part takes focus.
        if (document.activeElement !== noneRef.current) alreadyWatchedRef.current?.focus();
      });
    } catch {
      setNoneMarked({ ...noneMarked, undo: 'failed' });
    }
  };
  const comingSoon = discovery.upcoming.slice(0, 12);
  const upcomingBuckets = groupUpcomingByHorizon(comingSoon);
  const tasteChips = [
    ...new Set(
      ([['movie'], ['tv']] as const)
        .filter(([media]) => type === 'all' || type === media)
        .flatMap(([media]) => {
          const summary = discovery.taste[media];
          if (!summary) return [];
          return [...summary.genres.slice(0, 3), ...(summary.decade ? [summary.decade] : [])];
        }),
    ),
  ].slice(0, 5);
  // "films lean to Comedy, Action, Adventure · 2010s · English", per tab.
  const tasteLines = ([['movie', 'films'], ['tv', 'series']] as const)
    .filter(([media]) => type === 'all' || type === media)
    .flatMap(([media, label]) => {
      const summary = discovery.taste[media];
      if (!summary) return [];
      const leans = [summary.genres.join(', '), summary.decade, summary.languages.join(', ')].filter(Boolean).join(' · ');
      return [`${label} lean to ${leans}${summary.avoids.length > 0 ? `, away from ${summary.avoids.join(' and ')}` : ''}`];
    });
  const resetAnswers = async () => {
    setResetFailed(false);
    try { await discovery.resetDismissed(); } catch { setResetFailed(true); }
  };
  const answerSummary = [
    discovery.answerCounts.notInterested > 0 && `${discovery.answerCounts.notInterested.toLocaleString('en-GB')} Not interested`,
    discovery.answerCounts.skip > 0 && `${discovery.answerCounts.skip.toLocaleString('en-GB')} skipped`,
    discovery.answerCounts.notSeen > 0 && `${discovery.answerCounts.notSeen.toLocaleString('en-GB')} Haven’t seen it`,
  ].filter(Boolean).join(' · ');

  // One click forgot every answer, and the button sits under the grid where
  // a stray tap lands: ask first.
  const confirmReset = () => askReset({
    title: 'Reset Discover answers?',
    description: `Forgets your ${discovery.dismissedCount.toLocaleString('en-GB')} Discover ${discovery.dismissedCount === 1 ? 'answer' : 'answers'}${answerSummary ? ` (${answerSummary})` : ''} ${discovery.synced ? 'on every device' : 'on this browser'}, so those titles can be suggested again. This can’t be undone.`,
    confirmLabel: 'Reset answers',
    onConfirm: resetAnswers,
    // The button leaves once nothing is left to reset.
    returnFocusTo: () => footerRef.current,
  });

  const openEntry = (entry: OrderEntryView) => {
    if (entry.libraryId) {
      setSelected({ id: entry.libraryId, category: entry.mediaType === 'movie' ? 'Movies' : 'TV Shows' });
    } else {
      setPreviewEntry(entry);
    }
  };
  const selectedItem = selected && watchlist.find((i) => i.category === selected.category && i.id === selected.id);

  return (
    <div className={section === 'all' ? 'ultrawide-discover-grid' : 'flex flex-col gap-8'}>
      {isAdmin && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" style={{ gridColumn: '1 / -1' }}>
          <DiscoverAddSearch type={type} />
          <RateWatchedEntry type={type} />
        </div>
      )}
      {(section === 'all' || section === 'coming_soon') && (
        <DiscoverPart
          id="discover-coming-soon"
          {...comingSoonDisclosure}
          title="UPCOMING"
          collapsible={section === 'all'}
          sectionRef={comingSoonRef}
          info={
            <InfoTip title="Upcoming">
              <p>Future films and series matched to your taste that aren’t in your library yet, with sequels from your franchises first and sooner releases prioritised.</p>
              <p>Dates can change, and a cinema release isn’t streaming.</p>
            </InfoTip>
          }
        >
          {(discovery.upcomingLoading || (comingSoon.length === 0 && discovery.upcomingLoadingMore)) && (
            <p role="status" className="text-sm text-muted-foreground">Finding new releases…</p>
          )}
          {discovery.upcomingFailed && <p role="status" className="text-sm text-muted-foreground">Some new releases couldn’t load.</p>}
          {!discovery.upcomingLoading && !discovery.upcomingLoadingMore && !discovery.upcomingFailed && comingSoon.length === 0 && (
            <p className="text-sm text-muted-foreground">Nothing upcoming right now.</p>
          )}
          {upcomingBuckets.length > 1 ? (
            <div className="space-y-6">
              {upcomingBuckets.map((bucket) => (
                <div key={bucket.key} className="space-y-3">
                  <div className="flex items-center gap-2 border-b border-border/50 pb-2">
                    <h3 className="text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">
                      {bucket.label}
                    </h3>
                    <span className="text-xs tabular-nums text-muted-foreground">({bucket.items.length})</span>
                  </div>
                  <TileGrid items={bucket.items} onDismiss={(item) => discovery.dismiss(item, 'coming_soon')} fallbackRef={comingSoonRef} />
                </div>
              ))}
            </div>
          ) : (
            /* Mounted while empty too (it draws nothing): its last tile's focus goes to the section. */
            <TileGrid items={comingSoon} onDismiss={(item) => discovery.dismiss(item, 'coming_soon')} fallbackRef={comingSoonRef} />
          )}
        </DiscoverPart>
      )}

      {(section === 'all' || section === 'already_watched') && (
        <DiscoverPart
          id="discover-already-watched"
          {...alreadyWatchedDisclosure}
          title="HAVE YOU ALREADY WATCHED?"
          collapsible={section === 'all'}
          sectionRef={alreadyWatchedRef}
          info={
            <InfoTip title="Have you already watched?">
              <p>Collections, shared universes and TV spin-offs you’ve started, in release order. Log what you’ve seen or add the rest.</p>
              <p>Most recently active first: adding, watching or re-dating a title counts, release dates don’t.</p>
              <p>
                <span className="font-medium text-foreground">Likely seen</span>{' '}
                {type === 'tv'
                  ? 'is series recommended across your library, and widely watched ones.'
                  : 'is well-known films by the directors and actors you watch most, titles recommended across your library, and widely watched ones.'}
              </p>
            </InfoTip>
          }
        >
        {discovery.franchisesLoading && (
          <p className="text-sm text-muted-foreground">
            {/* Announced once; the count beside it changes every batch and stays quiet. */}
            <span role="status">Checking your series and collections…</span>
            {discovery.collectionsTotal > 0 && (
              <span className="tabular-nums"> {discovery.collectionsChecked} of {discovery.collectionsTotal} collections</span>
            )}
          </p>
        )}
        {discovery.franchisesFailed && (
          <div role="status" className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
            <p>Some series and collections couldn’t load.</p>
            <Button variant="outline" size="sm" onClick={discovery.retryFranchises}>Retry</Button>
          </div>
        )}
        {discovery.franchises.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 border-b border-border/50 pb-2">
              <h3 className="text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">
                From your franchises &amp; collections
              </h3>
              <span className="text-xs tabular-nums text-muted-foreground">({discovery.franchises.length})</span>
            </div>
            <div ref={franchiseGridRef} onFocus={onFranchiseFocus} className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))] items-start gap-3">
              {discovery.franchises.map((group) => (
                <DiscoveryFranchiseCard
                  key={group.key}
                  group={group}
                  onOpen={openEntry}
                  onAddToLibrary={isAdmin ? (entry) => void addToLibrary(entry) : undefined}
                  onSeenIt={isAdmin ? (entry, when) => void addToLibrary(entry, { watched: true, watchedWhen: when }) : undefined}
                  onNotSeen={isAdmin ? (entry) => discovery.markNotSeen(entry.mediaType, entry.tmdbId) : undefined}
                  notSeen={discovery.notSeen}
                  onDismiss={(entry) => discovery.dismiss({ media: entry.mediaType, id: entry.tmdbId, release_date: entry.releaseDate }, 'franchise')}
                  onToggleStopped={isAdmin ? (entry) => void toggleStopped(entry) : undefined}
                  isAdding={isAdding}
                />
              ))}
            </div>
          </div>
        )}
        {discovery.hasMoreFranchises && (
          <div className="flex justify-center pt-1">
            <Button variant="outline" onClick={discovery.loadMoreFranchises}>
              Show more series &amp; collections
            </Button>
          </div>
        )}
        {/* One live region, always there, so its last word is heard too. */}
        <p role="status" className="pt-2 text-sm text-muted-foreground empty:hidden">{alreadyWatchedStatus}</p>
        <TileGrid
          items={discovery.likelySeen}
          type={type}
          onDismiss={(item) => discovery.dismiss(item, 'likely_seen')}
          onNotSeen={discovery.markNotSeen}
          fallbackRef={alreadyWatchedRef}
          footer={(answerable) => answerable.length > 0 && (
            <div className="flex justify-center">
              <Button ref={noneRef} variant="ghost" onClick={() => noneOfThese(answerable)}>
                <EyeOff className="h-4 w-4" />
                None of these
              </Button>
            </div>
          )}
          className="space-y-3 pt-4"
          heading={
            <div className="flex items-center gap-2 border-b border-border/50 pb-2">
              <h3 className="text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">Likely seen</h3>
              <span className="text-xs tabular-nums text-muted-foreground">({discovery.likelySeen.length})</span>
            </div>
          }
        />
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          <p role="status">
            {noneMarked && (
              <>
                {noneMarked.undo === 'failed'
                  ? 'Couldn’t undo. Try again.'
                  : `Marked ${noneMarked.items.length} not seen.`}
                {noneMarked.undo !== 'failed' && discovery.likelySeenLoadingMore && ' Finding more…'}
                {noneMarked.undo !== 'failed' && !discovery.likelySeenLoadingMore && discovery.likelySeen.length === 0 && discovery.likelySeenExhausted && ' No more titles found for now.'}
              </>
            )}
          </p>
          {noneMarked && (
            <Button
              ref={undoRef}
              variant="ghost"
              disabled={noneMarked.undo === 'pending'}
              onClick={() => { void undoNoneOfThese(); }}
            >
              {noneMarked.undo === 'pending' ? 'Undoing…' : 'Undo'}
            </Button>
          )}
        </div>
        </DiscoverPart>
      )}

      {(section === 'all' || section === 'might_like') && (
        <DiscoverPart
          id="discover-might-like"
          {...mightLikeDisclosure}
          title="FOR YOU"
          collapsible={section === 'all'}
          sectionRef={mightLikeRef}
          info={
            <InfoTip title="For you">
              <p>Missing entries from franchises and spin-offs you’ve started, followed by films and series matched to your taste. Mark anything you’ve already watched with the tick button.</p>
              {tasteLines.length > 0 && <p>In your library, {tasteLines.join('; ')}.</p>}
            </InfoTip>
          }
        >
        {section === 'might_like' && (
          <>
            {discovery.franchisesLoading && (
              <p className="text-sm text-muted-foreground">
                <span role="status">Checking your series and collections…</span>
                {discovery.collectionsTotal > 0 && (
                  <span className="tabular-nums"> {discovery.collectionsChecked} of {discovery.collectionsTotal} collections</span>
                )}
              </p>
            )}
            {discovery.franchisesFailed && (
              <div role="status" className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                <p>Some series and collections couldn’t load.</p>
                <Button variant="outline" size="sm" onClick={discovery.retryFranchises}>Retry</Button>
              </div>
            )}
            {discovery.franchises.length > 0 && (
              <div className="space-y-3 pb-4">
                <div className="flex items-center gap-2 border-b border-border/50 pb-2">
                  <h3 className="text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">
                    From your franchises &amp; collections
                  </h3>
                  <span className="text-xs tabular-nums text-muted-foreground">({discovery.franchises.length})</span>
                </div>
                <div ref={franchiseGridRef} onFocus={onFranchiseFocus} className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))] items-start gap-3">
                  {discovery.franchises.map((group) => (
                    <DiscoveryFranchiseCard
                      key={group.key}
                      group={group}
                      onOpen={openEntry}
                      onAddToLibrary={isAdmin ? (entry) => void addToLibrary(entry) : undefined}
                      onSeenIt={isAdmin ? (entry, when) => void addToLibrary(entry, { watched: true, watchedWhen: when }) : undefined}
                      onNotSeen={isAdmin ? (entry) => discovery.markNotSeen(entry.mediaType, entry.tmdbId) : undefined}
                      notSeen={discovery.notSeen}
                      onDismiss={(entry) => discovery.dismiss({ media: entry.mediaType, id: entry.tmdbId, release_date: entry.releaseDate }, 'franchise')}
                      onToggleStopped={isAdmin ? (entry) => void toggleStopped(entry) : undefined}
                      isAdding={isAdding}
                    />
                  ))}
                </div>
                {discovery.hasMoreFranchises && (
                  <div className="flex justify-center pt-1">
                    <Button variant="outline" onClick={discovery.loadMoreFranchises}>
                      Show more series &amp; collections
                    </Button>
                  </div>
                )}
              </div>
            )}
          </>
        )}
        <div className="space-y-3">
          {section === 'might_like' && discovery.franchises.length > 0 && (
            <div className="flex items-center gap-2 border-b border-border/50 pb-2">
              <h3 className="text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">
                Recommended for you
              </h3>
            </div>
          )}
          {tasteChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pb-1">
              <span className="text-xs text-muted-foreground">Tuned to</span>
              {tasteChips.map((chip) => (
                <span
                  key={chip}
                  className="inline-flex min-h-6 items-center rounded-full border border-border/60 bg-secondary/60 px-3 text-xs text-foreground"
                >
                  {chip}
                </span>
              ))}
            </div>
          )}
        </div>
        {discovery.loading && <p role="status" className="text-sm text-muted-foreground">Finding films and shows for you…</p>}
        {!discovery.loading && discovery.loadingMore && discovery.recommendations.length === 0 && (
          <p role="status" className="text-sm text-muted-foreground">Finding more suggestions…</p>
        )}
        {discovery.failed && (
          <div role="status" className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
            <p>Suggestions couldn’t load.</p>
            <Button variant="outline" onClick={discovery.retry}>Retry</Button>
          </div>
        )}
        {discovery.partlyFailed && <p role="status" className="text-sm text-muted-foreground">A few suggestions couldn’t load.</p>}
        <TileGrid items={discovery.recommendations} type={type} onDismiss={(item) => discovery.dismiss(item, 'you_might_like')} fallbackRef={mightLikeRef} />
        {!discovery.loading && !discovery.loadingMore && discovery.recommendations.length === 0 && !discovery.failed && (
          <p className="text-sm text-muted-foreground">
            {discovery.hasMore
              ? 'Nothing new so far.'
              : 'No more suggestions to show.'}
          </p>
        )}
        {!discovery.loading && (discovery.recommendations.length > 0 || discovery.hasMore) && (
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {discovery.recommendations.length > 0 && (
              <Button
                variant="ghost"
                onClick={() => {
                  discovery.skipMany(discovery.recommendations);
                  mightLikeRef.current?.focus({ preventScroll: true });
                  if (discovery.hasMore && !discovery.loadingMore) discovery.loadMore();
                }}
              >
                <X className="h-4 w-4" />
                Skip these
              </Button>
            )}
            {discovery.hasMore && (
              <Button variant="outline" onClick={discovery.loadMore} disabled={discovery.loadingMore}>
                {discovery.loadingMore ? 'Loading…' : 'Show more suggestions'}
              </Button>
            )}
          </div>
        )}
        </DiscoverPart>
      )}

      <div ref={footerRef} tabIndex={-1} className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1">
          Suggestions from TMDB
          <InfoTip title="Your Discover answers">
            <ul className="list-disc space-y-1 pl-4">
              <li>“Not interested” hides a title everywhere in Discover.</li>
              <li>“Skip these” hides skipped titles across Discover for {SKIP_DAYS} days.</li>
              <li>“Haven’t seen it” stops a title being asked about in Have you already watched?; “None of these” does it for every Likely seen tile.</li>
            </ul>
            {answerSummary && <p>{answerSummary}.</p>}
            <p>{discovery.synced ? 'Saved across your devices.' : 'Remembered on this browser.'}</p>
          </InfoTip>
        </span>
        {discovery.recentAnswers.length > 0 && (
          <DiscoverAnswersDialog
            answers={discovery.recentAnswers}
            onRevert={discovery.revertAnswer}
          />
        )}
        {discovery.dismissedCount > 0 && (
          <HoldButton
            label={`Hold to reset ${discovery.dismissedCount} Discover ${discovery.dismissedCount === 1 ? 'answer' : 'answers'}`}
            doneLabel="Confirming…"
            onConfirm={confirmReset}
          />
        )}
        {resetFailed && <p role="alert" className="text-destructive">Couldn’t reset your answers. Try again.</p>}
      </div>
      {resetDialog}

      {selectedItem && (
        <WatchlistDetailDialog
          open
          onOpenChange={(open) => {
            if (!open) setSelected(null);
          }}
          item={selectedItem}
          status={getAutoStatus(selectedItem)}
          toggleEpisodeWatched={isAdmin ? toggleEpisodeWatched : undefined}
          isEpisodeWatched={isEpisodeWatched}
          isSeasonWatched={isSeasonWatched}
        />
      )}
      {previewEntry && (
        <EntryPreviewDialog
          entry={previewEntry}
          onOpenChange={(open) => {
            if (!open) setPreviewEntry(null);
          }}
          onAddToLibrary={isAdmin ? (entry) => addToLibrary(entry) : undefined}
          onSeenIt={isAdmin ? (entry, when) => addToLibrary(entry, { watched: true, watchedWhen: when }) : undefined}
          onDismiss={(entry) => discovery.dismiss({ media: entry.mediaType, id: entry.tmdbId, release_date: entry.releaseDate }, 'franchise')}
          adding={isAdding(previewEntry.key)}
        />
      )}
    </div>
  );
}
