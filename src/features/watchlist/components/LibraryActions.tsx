import { useMemo, useRef, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CalendarDays, Timer } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/contexts/AuthContext';
import { useWatchlist, type WatchlistItem } from '../useWatchlist';
import { isFollowedState, nextRelease, visibleLibraryFor, type LibraryState } from '../library-state';
import { describeWatchedAt, todayLocal } from '../watched-when';
import { newestFirst, rewatchChoices, type Rewatch } from '../rewatch';
import { deleteRewatch, logRewatch, rewatchesQuery, useOnline } from '../rewatch-query';
import { filmUniversesFromMembers, recognisedFranchise, tvFranchisesFromLinks, type UniverseLibraryFilm } from '../franchise';
import { useTMDB } from '../useTMDB';
import { pinnedTitleQuery, pinTitle } from '../useWatchlistNews';
import { tvSeedIdsOf } from '../wikidata-cache-query';
import { WatchedWhenMenu } from './WatchedWhenMenu';
import { FranchisePicker } from './FranchisePicker';
import { RewatchDates, WatchedAgainMenu } from './Rewatches';
import { TitleLists } from './TitleLists';
import { TitleNote } from './TitleNote';

interface LibraryActionsProps {
  item: WatchlistItem;
  onSchedule?: () => void;
  onRemoveFromSchedule?: () => void;
  isScheduled?: boolean;
}

export function LibraryActions({
  item,
  onSchedule,
  onRemoveFromSchedule,
  isScheduled,
}: LibraryActionsProps) {
  const { isAdmin } = useAuth();
  const {
    watchlist,
    setMovieWatched,
    setLibraryState,
    setFranchise,
    editAdditionalFranchise,
    setSeriesStatus,
    partShow,
    isEpisodeWatched,
  } = useWatchlist();
  const { getTvSpinoffs, getFilmUniverses } = useTMDB();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  // A title with no `franchise` of its own can still sit on a Franchises
  // card: a show in a Wikidata spin-off group (Gen V in The Boys), a film in
  // a shared universe or a TMDB collection. Same keys and seeds as Franchises
  // and Discover, so the persisted answers are shared rather than asked again.
  // shortcut: third copy of these two queries; hoist them into
  // wikidata-cache-query.ts once the uncommitted edits to the other callers land.
  const isShow = item.category === 'TV Shows';
  const isFilm = item.category === 'Movies';
  const visibleLibrary = useMemo(() => visibleLibraryFor(watchlist, isAdmin), [watchlist, isAdmin]);
  const tvSeedIds = useMemo(() => tvSeedIdsOf(visibleLibrary), [visibleLibrary]);
  const tvSpinoffs = useQuery({
    queryKey: ['watchlist', 'tv-spinoffs', 'v3', tvSeedIds],
    enabled: isAdmin && isShow && tvSeedIds.length > 0,
    staleTime: 24 * 60 * 60 * 1000,
    retry: false,
    placeholderData: keepPreviousData,
    queryFn: () => getTvSpinoffs(tvSeedIds, { throwOnError: true }),
  });
  const tvFranchises = useMemo(
    () => (tvSpinoffs.data ? tvFranchisesFromLinks(tvSpinoffs.data, visibleLibrary) : []),
    [tvSpinoffs.data, visibleLibrary],
  );
  const universeLibrary = useMemo(() => {
    const map = new Map<number, UniverseLibraryFilm>();
    for (const film of visibleLibrary) {
      if (film.category !== 'Movies' || film.tmdb_id == null) continue;
      map.set(film.tmdb_id, { id: film.id, title: film.title, releaseDate: film.release_date?.slice(0, 10) || null, poster: film.image_url ?? null, franchise: film.franchise ?? null });
    }
    return map;
  }, [visibleLibrary]);
  const filmUniverseMembers = useQuery({
    queryKey: ['watchlist', 'film-universes'],
    enabled: isAdmin && isFilm && universeLibrary.size > 0,
    staleTime: 24 * 60 * 60 * 1000,
    retry: false,
    queryFn: () => getFilmUniverses({ throwOnError: true }),
  });
  const filmUniverses = useMemo(
    () => (filmUniverseMembers.data ? filmUniversesFromMembers(filmUniverseMembers.data, universeLibrary) : []),
    [filmUniverseMembers.data, universeLibrary],
  );

  const ownFranchise = item.franchise?.trim() || null;
  // A show's own franchise takes it out of its spin-off group, so this is
  // null then; a film keeps its collection and universe cards beside it.
  const recognised = recognisedFranchise(item, tvFranchises, filmUniverses);
  const currentFranchise = ownFranchise ?? recognised?.name ?? null;
  const lookupFailed = !recognised && (isShow ? tvSpinoffs.isError : filmUniverseMembers.isError);
  const lookingUp = !ownFranchise && !recognised && (isShow ? tvSpinoffs.isFetching : filmUniverseMembers.isFetching);

  const franchiseOptions = Array.from(
    new Set(
      watchlist
        .flatMap((w) => [w.franchise, ...(w.additional_franchises ?? [])].map((name) => name?.trim()))
        .filter((f): f is string => Boolean(f)),
    ),
  ).sort((a, b) => a.localeCompare(b));
  // Main picker only: naming a spin-off group or universe there joins its
  // card (`tvFranchisesFromLinks`, `filmUniversesFromMembers`); as an Other
  // franchise it would not. Collection names are left out: a tag never joins one.
  const groupNames = isShow ? tvFranchises.map((group) => group.name) : filmUniverses.map((universe) => universe.name);
  const mainFranchiseOptions = [...new Set([...franchiseOptions, ...groupNames.map((name) => name.trim())])]
    .sort((a, b) => a.localeCompare(b));

  const client = useQueryClient();
  const online = useOnline();
  const againButton = useRef<HTMLButtonElement>(null);
  const allRewatches = useQuery({ ...rewatchesQuery, enabled: isAdmin && (isFilm || isShow) }).data;
  const rewatches = useMemo(
    () => (isAdmin ? newestFirst((allRewatches ?? []).filter((r) => r.titleId === item.id && r.kind === (isShow ? 'show' : 'movie'))) : []),
    [allRewatches, isAdmin, item.id, isShow],
  );
  const againChoices = isShow
    ? rewatchChoices(item.seasons ?? [], (season, episode) => isEpisodeWatched(item.id, season, episode), todayLocal())
    : undefined;
  const canRewatch = isAdmin && (isShow ? againChoices!.length > 0 : isFilm && Boolean(item.watched));

  const { data: pinned } = useQuery({ ...pinnedTitleQuery, enabled: isAdmin });
  const isPinned = pinned?.media_type === (isShow ? 'tv' : 'movie') && String(pinned.id) === item.id;
  // A pin stays after its day; Today stops showing it then.
  const counting = isPinned && (pinned.release_date ?? '').slice(0, 10) >= todayLocal();
  // Only what Today would count down to: something followed, with a date still to come.
  const canPin = isPinned || (isFollowedState(item.library_state) && !(isFilm && item.watched) && nextRelease(item) !== null);

  if (!isAdmin && !onSchedule) return null;

  const taken = [ownFranchise, recognised?.name, ...(item.additional_franchises ?? [])].filter((name): name is string => Boolean(name));
  const showOtherFranchises = Boolean(currentFranchise) || (item.additional_franchises?.length ?? 0) > 0;
  const from = recognised
    ? { 'spin-offs': 'through Wikidata spin-offs', universe: 'through Wikidata', collection: 'from TMDB' }[recognised.source]
    : '';
  const franchiseNote = recognised
    ? ownFranchise
      ? recognised.name.toLowerCase() === ownFranchise.toLowerCase() ? undefined : `Also in ${recognised.name} ${from}.`
      : recognised.source === 'spin-offs'
        ? `In ${recognised.name} ${from}. Pick another franchise to move it.`
        : `In ${recognised.name} ${from}. A franchise you pick is added alongside it.`
    : lookupFailed && !ownFranchise
      ? `Couldn't check Wikidata ${isShow ? 'spin-off groups' : 'universes'}. Reload to try again.`
      : undefined;

  const save = async (action: () => Promise<void>) => {
    if (saving) return;
    setSaving(true);
    setFailed(false);
    try {
      await action();
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  const reread = () => client.invalidateQueries({ queryKey: rewatchesQuery.queryKey });

  const watchedAgain = async (watchedOn: string, seasonNumber: number | null) => {
    const outcome = await logRewatch({ kind: isShow ? 'show' : 'movie', titleId: item.id, seasonNumber, watchedOn });
    if (outcome === 'already') toast('Already logged');
    await reread();
  };

  const togglePin = async () => {
    await pinTitle(isPinned ? null : { kind: isShow ? 'show' : 'movie', id: item.id });
    await client.invalidateQueries({ queryKey: pinnedTitleQuery.queryKey });
  };

  const removeRewatch = async (rewatch: Rewatch) => {
    await deleteRewatch(rewatch.id);
    await reread();
    againButton.current?.focus();
    toast('Rewatch removed', {
      duration: 10_000,
      action: {
        label: 'Undo',
        onClick: () => void logRewatch(rewatch).then(reread, () => toast.error('Could not put it back')),
      },
    });
  };

  return (
    <section aria-label="Library controls" className="space-y-2 border-y border-border/60 py-4">
      <div className="flex flex-wrap items-center gap-2">
        {onSchedule ? (
          <Button
            type="button"
            variant={isScheduled ? 'secondary' : 'outline'}
            size="sm"
            onClick={isScheduled && onRemoveFromSchedule ? onRemoveFromSchedule : onSchedule}
            className="h-8 gap-2 px-3 text-xs"
          >
            <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
            {isScheduled ? 'Scheduled' : 'Schedule'}
          </Button>
        ) : null}

        {isAdmin && canPin && (
          <Button
            type="button"
            variant={isPinned ? 'secondary' : 'outline'}
            size="sm"
            disabled={saving || !online}
            onClick={() => void save(togglePin)}
            className="h-8 gap-2 px-3 text-xs"
          >
            <Timer className="h-3.5 w-3.5" aria-hidden="true" />
            {counting ? 'Counting down' : isPinned ? 'Unpin countdown' : 'Count down'}
          </Button>
        )}

        {isAdmin && item.category === 'Movies' ? (
          item.watched ? (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={saving}
              onClick={() => void save(() => setMovieWatched(item, false))}
              className="h-8 px-3 text-xs"
            >
              Watched · undo
            </Button>
          ) : (
            <WatchedWhenMenu
              releaseDate={item.release_date}
              disabled={saving}
              className="h-8 px-3 text-xs"
              onPick={(when) => void save(() => setMovieWatched(item, true, when))}
            >
              Mark watched
            </WatchedWhenMenu>
          )
        ) : null}

        {canRewatch && (
          <WatchedAgainMenu
            buttonRef={againButton}
            choices={againChoices}
            disabled={!online}
            onPick={(watchedOn, season) => void save(() => watchedAgain(watchedOn, season))}
          />
        )}

        {isAdmin ? (
          <>
            <Select
              value={item.library_state ?? 'active'}
              onValueChange={(value) => {
                const state = value as LibraryState;
                void save(() => setLibraryState(item, state));
              }}
            >
              <SelectTrigger aria-label="Library visibility" className={COMPACT_TRIGGER}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="start">
                <SelectItem value="active">In library</SelectItem>
                {item.category === 'TV Shows' && <SelectItem value="paused">Paused</SelectItem>}
                <SelectItem value="hidden">Hidden</SelectItem>
                <SelectItem value="stopped">Stopped</SelectItem>
              </SelectContent>
            </Select>

            {item.category === 'TV Shows' && (
              <Select
                value={item.series_status ?? ''}
                onValueChange={(value) =>
                  void save(() => setSeriesStatus(item, value as NonNullable<WatchlistItem['series_status']>))
                }
              >
                <SelectTrigger
                  aria-label="Series status"
                  title="Series status (kept until TMDB reports a different status)"
                  className={COMPACT_TRIGGER}
                >
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent align="start">
                  <SelectItem value="Returning Series">Returning</SelectItem>
                  <SelectItem value="In Production">In production</SelectItem>
                  <SelectItem value="Ended">Ended</SelectItem>
                  <SelectItem value="Canceled">Canceled</SelectItem>
                  {item.series_status === 'Cancelled' && <SelectItem value="Cancelled">Cancelled</SelectItem>}
                </SelectContent>
              </Select>
            )}

            <div className="inline-flex min-w-0 items-center gap-1">
              <FranchisePicker
                label="Franchise"
                placeholder={lookingUp ? 'Checking…' : 'Franchise'}
                options={mainFranchiseOptions}
                current={currentFranchise}
                note={franchiseNote}
                searchPlaceholder={isFilm && !ownFranchise && recognised ? 'Add a franchise…' : undefined}
                onPick={(name) => {
                  if (name !== currentFranchise) void save(() => setFranchise(item, name));
                }}
                className="h-8 min-w-28 max-w-44 px-3 text-xs"
              />
              {item.franchise ? (
                <button
                  type="button"
                  aria-label={`Clear franchise ${item.franchise}`}
                  disabled={saving}
                  onClick={() => void save(() => setFranchise(item, null))}
                  className="inline-flex h-8 w-7 cursor-pointer items-center justify-center rounded-md text-xs text-muted-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-secondary [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  ×
                </button>
              ) : null}
            </div>
          </>
        ) : null}
      </div>

      {isAdmin && showOtherFranchises && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {(item.additional_franchises ?? []).map((name) => (
            <button
              key={name}
              type="button"
              aria-label={`Remove ${name} from ${item.title}`}
              disabled={saving}
              onClick={() => void save(() => editAdditionalFranchise(item, name, false))}
              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-border/70 px-2 text-xs text-muted-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-secondary [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground"
            >
              <span>{name}</span>
              <span aria-hidden="true">×</span>
            </button>
          ))}
          <FranchisePicker
            label="Add another franchise"
            placeholder="+ Other franchise"
            options={franchiseOptions.filter((name) => !taken.includes(name))}
            taken={taken}
            disabled={(item.additional_franchises?.length ?? 0) >= 20}
            onPick={(name) => void save(() => editAdditionalFranchise(item, name, true))}
            className="h-7 w-auto min-w-32 px-2 text-xs"
          />
        </div>
      )}

      {isAdmin && (item.joined_shows?.length ?? 0) > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {item.joined_shows!.map((show) => (
            <button
              key={show.tmdb_id}
              type="button"
              aria-label={`Separate season ${show.first_season}, ${show.title}, from ${item.title}`}
              disabled={saving}
              onClick={() => void save(() => partShow(item, show.tmdb_id))}
              className="inline-flex min-h-7 max-w-full cursor-pointer items-center gap-1 rounded-md border border-border/70 px-2 text-left text-xs text-muted-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-secondary [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground disabled:opacity-50"
            >
              <span className="min-w-0 [overflow-wrap:anywhere]">S{show.first_season} · {show.title}</span>
              <span aria-hidden="true">×</span>
            </button>
          ))}
        </div>
      )}

      {isAdmin && (isFilm || isShow) && <TitleLists item={item} disabled={!online || saving} save={save} />}

      {isAdmin && (
        <RewatchDates
          first={isFilm && item.watched ? describeWatchedAt(item.watched_at, true) : undefined}
          rewatches={rewatches}
          disabled={!online || saving}
          onRemove={(rewatch) => void save(() => removeRewatch(rewatch))}
        />
      )}
      {isAdmin && (isFilm || isShow) && <TitleNote kind={isShow ? 'show' : 'movie'} titleId={item.id} />}
      {failed && <p role="alert" className="text-xs text-destructive">Could not save this change. Please try again.</p>}
    </section>
  );
}

const COMPACT_TRIGGER = 'h-8 w-auto min-w-24 max-w-full rounded-md border-border bg-background px-3 text-xs text-foreground';
