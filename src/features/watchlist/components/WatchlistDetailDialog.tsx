import { useState, useEffect, useId, useRef, useMemo, useCallback, type MouseEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Trash2, Calendar, RefreshCcw, Heart, Star } from '@/components/ui/icons';
import { cn } from '@/lib/utils';
import { useWatchlist, type WatchlistItem, type Season } from '@/features/watchlist/useWatchlist';
import { MORE_SHELVES, libraryShelf } from '@/features/watchlist/library-state';
import { libraryHref } from '@/features/watchlist/watchlist-shelves';
import { franchiseKeyOf } from '@/features/watchlist/franchise';
import { SeasonEpisodeList } from './SeasonEpisodeList';
import { TrailerButton } from './TrailerButton';
import { LibraryActions } from './LibraryActions';
import { PersonalRating } from './PersonalRating';
import { useAuth } from '@/contexts/AuthContext';
import { CreditsList, CreditsPlaceholder, DetailSynopsis, TitleFactsStrip } from './WatchlistDetailParts';
import { formatVoteCount } from '@/features/watchlist/detail-facts';
import { ImdbLogo, MetacriticLogo, RottenTomatoesLogo, TmdbLogo } from './ScoreLogos';
import {
  currentSeasonNumber,
  displayTitle,
  formatRuntime,
  isUpcomingStatus,
} from '@/features/watchlist/watchlist-utils';
import { detailTrailer } from '@/features/watchlist/trailer';
import { ratingLinks } from '@/features/watchlist/rating-links';
import { JoinShowDialog } from './JoinShowDialog';
import { seasonSource } from '../../../../supabase/functions/_shared/series-parts';
import { countdownRelease, libraryStatus, nextSeasonToWatch, releaseDay } from '@/features/watchlist/library-state';
import { PlatformBadge, PlatformLogo } from './PlatformLogo';
import { providerWatchUrl } from '@/features/watchlist/provider-links';
import { resolveWatchAvailability } from '@/features/watchlist/subscriptions';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { useWorkspaceInspector } from '@/contexts/WorkspaceInspectorContext';
import type { WatchedWhen } from '@/features/watchlist/watched-when';
import { isNotFound, useTMDB } from '../useTMDB';
import { useSchedule } from '../useSchedule';
import { titleSlug, useTitleInAddress } from '../useTitleInAddress';

// A bare hero control: no chip behind it, so the logos read at full colour on
// the backdrop. The `before:` box stretches the tap target to 44px on touch.
const HERO_ACTION =
  "relative inline-flex h-6 cursor-pointer items-center gap-1 rounded text-white transition-opacity [@media(hover:hover)_and_(pointer:fine)]:hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-default disabled:opacity-60 [@media(pointer:coarse)]:before:absolute [@media(pointer:coarse)]:before:-inset-y-3 [@media(pointer:coarse)]:before:inset-x-0 [@media(pointer:coarse)]:before:content-['']";
const HERO_SCORE = `${HERO_ACTION} font-mono text-sm font-semibold tabular-nums`;
const HERO_LINK = 'underline decoration-white/40 underline-offset-4';

interface WatchlistDetailDialogProps {
  fromAddress?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus?: (event: Event) => void;
  item: WatchlistItem;
  status?: string;
  onDelete?: () => void;
  onSchedule?: () => void;
  onRemoveFromSchedule?: () => void;
  isScheduled?: boolean;
  toggleEpisodeWatched?: (
    showId: string,
    seasonNumber: number,
    episodeNumber: number,
  ) => void | Promise<unknown>;
  toggleSeasonWatched?: (showId: string, seasonNumber: number, when?: WatchedWhen) => void | Promise<void>;
  isEpisodeWatched: (
    showId: string,
    seasonNumber: number,
    episodeNumber: number,
  ) => boolean;
  isSeasonWatched: (showId: string, season: Season) => boolean;
  onResync?: () => void;
  syncing?: boolean;
}

function formatTotalDuration(minutes: number): string {
  if (minutes <= 0) return '';
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  const base = hours > 0
    ? `${hours.toLocaleString('en-GB')}h${mins > 0 ? ` ${mins}m` : ''}`
    : `${mins}m`;
  if (minutes < 24 * 60) return base;
  const approxDays = Math.round((minutes / (24 * 60)) * 10) / 10;
  const daysLabel = Number.isInteger(approxDays) ? `${approxDays}d` : `${approxDays.toFixed(1)}d`;
  return `${base} (~${daysLabel})`;
}

function formatShortReleaseDate(raw?: string | null): string | null {
  if (!raw) return null;
  const parsed = new Date(`${raw.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatShowYearRange(startYear: number | undefined, regularSeasons: readonly Season[]): string | null {
  const years: number[] = [];
  if (typeof startYear === 'number' && Number.isFinite(startYear)) years.push(startYear);
  for (const season of regularSeasons) {
    if (season.release_date) {
      const y = Number(season.release_date.slice(0, 4));
      if (Number.isInteger(y) && y >= 1900) years.push(y);
    }
    for (const ep of season.episodes) {
      if (ep.release_date) {
        const y = Number(ep.release_date.slice(0, 4));
        if (Number.isInteger(y) && y >= 1900) years.push(y);
      }
    }
  }
  if (years.length === 0) return null;
  const minYear = Math.min(...years);
  const maxYear = Math.max(...years);
  return maxYear > minYear ? `${minYear}–${maxYear}` : String(minYear);
}

export function WatchlistDetailDialog({
  fromAddress = false,
  open,
  onOpenChange,
  onCloseAutoFocus,
  item,
  status,
  onDelete,
  onSchedule,
  onRemoveFromSchedule,
  isScheduled,
  toggleEpisodeWatched,
  toggleSeasonWatched,
  isEpisodeWatched,
  isSeasonWatched,
  onResync,
  syncing,
}: WatchlistDetailDialogProps) {
  const instanceId = useId();
  useTitleInAddress(titleSlug(item), instanceId, open && !fromAddress, () => onOpenChange(false));
  const { claimDockedDetail, updateDockedDetail, releaseDockedDetail } = useWorkspaceInspector();
  const wasOpenRef = useRef(false);
  const [seasonPick, setSeasonPick] = useState<{ itemId: string; season: number } | null>(null);
  const [rateOpenId, setRateOpenId] = useState<string | null>(null);
  const [skippedPromptId, setSkippedPromptId] = useState<string | null>(null);
  const [favSaving, setFavSaving] = useState(false);

  const pickedSeason = seasonPick?.itemId === item.id ? seasonPick.season : null;
  const pickSeason = useCallback(
    (season: number) => setSeasonPick({ itemId: item.id, season }),
    [item.id],
  );
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const {
    loadShowEpisodes,
    loadItemDescription,
    setPersonalRating,
    ratingsStatus,
    favourites,
    addFavourite,
    removeFavourite,
    removeWatchlistItem,
    subscribedPlatforms,
    toggleSeasonWatched: contextToggleSeasonWatched,
  } = useWatchlist();
  const { removeFromScheduleByWatchlistId } = useSchedule();
  const removeFromScheduleRef = useRef(removeFromScheduleByWatchlistId);
  useEffect(() => {
    removeFromScheduleRef.current = removeFromScheduleByWatchlistId;
  }, [removeFromScheduleByWatchlistId]);
  const { getMovieDetails, getSeasonDetails } = useTMDB();
  const { isAdmin } = useAuth();

  // Several entry points (Today, Franchises, Discover, Schedule) open this
  // dialog without threading toggleSeasonWatched; fall back to context for admins.
  const resolvedToggleSeasonWatched =
    toggleSeasonWatched ?? (isAdmin ? contextToggleSeasonWatched : undefined);

  const handleDelete = useMemo(() => {
    if (onDelete) return onDelete;
    if (!isAdmin) return undefined;
    return async () => {
      await removeWatchlistItem(item);
      await removeFromScheduleRef.current(item);
      onOpenChange(false);
    };
  }, [onDelete, isAdmin, removeWatchlistItem, item, onOpenChange]);

  const shelf = libraryShelf(item);
  const mediaType = item.category === 'TV Shows' ? 'tv' : 'movie';
  const favourite = favourites.find(
    (candidate) =>
      candidate.media_type === mediaType &&
      (item.tmdb_id ? candidate.tmdb_id === item.tmdb_id : candidate.title === item.title),
  );

  const handleToggleFavourite = useCallback(async () => {
    if (favSaving) return;
    setFavSaving(true);
    try {
      if (favourite) {
        await removeFavourite(favourite.id);
      } else {
        const hasFacts =
          item.genre_ids !== undefined ||
          item.original_language !== undefined ||
          item.origin_country !== undefined;
        await addFavourite({
          title: item.title,
          poster: item.image_url,
          media_type: mediaType,
          tmdb_id: item.tmdb_id,
          facts: hasFacts
            ? {
                genre_ids: item.genre_ids ?? null,
                original_language: item.original_language ?? null,
                origin_country: item.origin_country ?? null,
              }
            : undefined,
        });
      }
    } finally {
      setFavSaving(false);
    }
  }, [addFavourite, favSaving, favourite, item, mediaType, removeFavourite]);

  useEffect(() => {
    if (open && item.category === 'TV Shows' && !item.episodesLoaded) {
      void loadShowEpisodes(item.id);
    }
  }, [open, item.category, item.episodesLoaded, item.id, loadShowEpisodes]);

  useEffect(() => {
    if (open && !item.descriptionLoaded) {
      void loadItemDescription(item);
    }
  }, [open, item, loadItemDescription]);

  useEffect(() => {
    if (!open) {
      setSeasonPick(null);
      setRateOpenId(null);
    }
  }, [open]);

  const isTVShow = item.category === 'TV Shows';
  // Only for what the library lacks: the backdrop and TMDB score are stored,
  // so most titles open with no TMDB request at all.
  const { data: tmdbDetail, error: tmdbError } = useQuery({
    queryKey: ['watchlist', 'detail-dialog-tmdb', isTVShow ? 'tv' : 'movie', item.tmdb_id],
    enabled: open && !!item.tmdb_id && item.descriptionLoaded === true && (!item.cinema_facts || !item.backdrop_url || item.tmdb_rating == null),
    staleTime: 30 * 60 * 1000,
    retry: (failures, error) => failures < 3 && !isNotFound(error),
    queryFn: async () => {
      const details = await getMovieDetails(item.tmdb_id!, isTVShow ? 'tv' : 'movie', { throwOnError: true });
      if (!details) throw new Error('TMDB details unavailable');
      return details;
    },
  });

  const goneFromTmdb = isNotFound(tmdbError);

  const hasSeasons = Boolean(isTVShow && item.seasons && item.seasons.length > 0);
  const regularSeasons = isTVShow ? (item.seasons?.filter((season) => season.season_number > 0) ?? []) : [];
  const regularSeasonCount = regularSeasons.length;
  const regularEpisodeCount = regularSeasons.reduce((sum, season) => sum + season.episodes.length, 0);
  const totalShowRuntimeMinutes = regularSeasons.reduce(
    (sum, season) => sum + season.episodes.reduce((epSum, ep) => epSum + (ep.runtime ?? 0), 0),
    0,
  );

  const seasons = hasSeasons ? item.seasons ?? [] : [];
  const selectedSeason =
    pickedSeason !== null && seasons.some((season) => season.season_number === pickedSeason)
      ? pickedSeason
      : (libraryStatus(item) === 'Between seasons' ? nextSeasonToWatch(item) : null) ??
        currentSeasonNumber(seasons, (season) => isSeasonWatched(item.id, season));
  // A season joined from another TMDB show is looked up there.
  const seasonAt = isTVShow && item.tmdb_id && selectedSeason !== undefined
    ? seasonSource(item.tmdb_id, item.joined_shows ?? [], selectedSeason)
    : null;
  const { data: seasonDetail } = useQuery({
    queryKey: ['watchlist', 'detail-dialog-season', seasonAt?.tmdbId, seasonAt?.seasonNumber],
    enabled: open && seasonAt !== null,
    staleTime: 30 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
    // Episode-group shows (e.g. JJK S2/S3) have seasons TMDB's default
    // `/tv/{id}/season/{n}` endpoint does not list; cache `null` cleanly.
    queryFn: () => getSeasonDetails(seasonAt!.tmdbId, seasonAt!.seasonNumber),
  });
  const trailer = detailTrailer(
    item,
    seasons.find((season) => season.season_number === selectedSeason),
  );

  const upcomingReleaseDate = useMemo(() => {
    const next = countdownRelease(item);
    return next ? releaseDay(next) : null;
  }, [item]);

  const itemKey = `${item.category}:${item.id}`;
  const isMovie = !isTVShow;
  const unrated = item.personal_rating == null;
  const ratingPrompt =
    skippedPromptId === itemKey || !unrated
      ? undefined
      : isMovie && item.watched
        ? 'Watched — rate it?'
        : isTVShow && libraryStatus(item) === 'Completed'
          ? 'Finished — rate the show?'
          : undefined;
  const showRatingPicker = isAdmin && ratingsStatus === 'ready' && (rateOpenId === itemKey || Boolean(ratingPrompt));

  const facts = item.cinema_facts ?? tmdbDetail?.cinema_facts;
  const backdropUrl = item.backdrop_url ?? tmdbDetail?.backdrop ?? undefined;
  // Keep the series-level poster in the hero so it always matches the show's
  // series-level backdrop (TMDB has no per-season backdrops).
  const activePoster = item.image_url;
  const activeDescription = (isTVShow && seasonDetail?.overview) ? seasonDetail.overview : item.description;
  const activeCast = (isTVShow && seasonDetail?.top_cast && seasonDetail.top_cast.length > 0)
    ? seasonDetail.top_cast
    : item.top_cast;
  const tmdbRating = item.tmdb_rating ?? tmdbDetail?.tmdb_rating ?? undefined;
  const totalRuntimeLabel = isTVShow
    ? formatTotalDuration(totalShowRuntimeMinutes)
    : item.runtime
      ? formatRuntime(item.runtime)
      : '';
  const releaseLabel = !isTVShow
    ? formatShortReleaseDate(item.release_date) ?? (item.year ? String(item.year) : null)
    : formatShowYearRange(item.year, regularSeasons);

  const availability = useMemo(
    () => resolveWatchAvailability(item, subscribedPlatforms),
    [item, subscribedPlatforms],
  );
  const heroPlatform =
    availability.mode === 'subscribed' || availability.mode === 'default'
      ? availability.platform
      : 'Online';

  const hasCredits = Boolean((isTVShow ? item.creators : item.directors)?.length || activeCast?.length);
  // Until the title's details load, both columns hold their place.
  const detailsPending = !item.descriptionLoaded;
  const showSynopsis = detailsPending || Boolean(activeDescription);
  const showCredits = detailsPending || hasCredits;

  useEffect(() => {
    if (!open) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        releaseDockedDetail(instanceId);
      }
      return;
    }

    // After the link has moved the address, so closing takes no Back step of its own.
    const leave = (event: MouseEvent) => {
      // Opened in a tab of its own, so this one stays.
      if (!event.metaKey && !event.ctrlKey && !event.shiftKey) queueMicrotask(() => onOpenChange(false));
    };
    // The set-aside shelves are the owner's: nothing there for a visitor.
    const shelfOpens = isAdmin || !(MORE_SHELVES as readonly string[]).includes(shelf);
    const statusAndShelf = (
      <>
        {status ? (
          <span className="inline-flex items-center gap-1 font-medium text-white/85">
            <span>{status}</span>
            {isUpcomingStatus(status) && upcomingReleaseDate ? (
              <span className="inline-flex items-center gap-1 font-mono text-[10px] opacity-85">
                · <Calendar className="h-2.5 w-2.5" aria-hidden="true" />
                {upcomingReleaseDate.toLocaleDateString('en-GB', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })}
              </span>
            ) : null}
          </span>
        ) : null}
        {shelf.toLowerCase() !== status?.toLowerCase() ? (
          <span className="text-white/70">
            {shelf}
          </span>
        ) : null}
      </>
    );

    const dock = wasOpenRef.current ? updateDockedDetail : claimDockedDetail;
    const scoreLinks = ratingLinks(item);
    wasOpenRef.current = true;
    dock(instanceId, {
      id: `watchlist-${item.category}-${item.id}-${instanceId}`,
      eyebrow: isTVShow ? 'TV Series Inspector' : 'Movie Inspector',
      title: item.title,
      onClose: () => {
        onOpenChange(false);
        onCloseAutoFocus?.(new Event('close'));
      },
      onReplaced: () => onOpenChange(false),
      stableSize: true,
      node: (
        <div className="space-y-4">
          {/* 2B Atmospheric Hero Banner (`dark` ensures dark-ink wordmarks like Paramount+/Disney+/Apple TV+ invert cleanly even in light mode) */}
          <div className="dark relative -mx-4 -mt-4 overflow-hidden bg-background px-4 pb-4 pt-4 text-white">
            {backdropUrl ? (
              <img
                src={backdropUrl}
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 h-full w-full object-cover object-[50%_20%] opacity-55"
              />
            ) : (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-card"
              />
            )}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-black/70 to-black/50"
            />

            <div className="relative flex items-end gap-4">
              {activePoster ? (
                <div className="relative h-[126px] w-[84px] shrink-0 overflow-hidden rounded-lg border border-white/20 bg-black/40 shadow-md">
                  <img
                    src={activePoster}
                    alt={item.title}
                    className="h-full w-full object-cover"
                  />
                  <TrailerButton
                    variant="poster-overlay"
                    trailerKey={trailer.key}
                    title={trailer.title}
                    label={trailer.label}
                  />
                </div>
              ) : null}

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[10px] text-white/80">
                  {(() => {
                    const heroLinkClass =
                      "relative inline-flex items-center gap-1 rounded drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 [@media(hover:hover)_and_(pointer:fine)]:hover:opacity-80 [@media(pointer:coarse)]:before:content-[''] [@media(pointer:coarse)]:before:absolute [@media(pointer:coarse)]:before:-inset-y-3 [@media(pointer:coarse)]:before:-inset-x-2";
                    if (availability.mode === 'online-unsubscribed') {
                      const fallbackUrl = providerWatchUrl(availability.fallbackPlatform, item.title, item.watch_links);
                      return (
                        <span className="inline-flex items-center gap-2 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                          <PlatformBadge platform="Online" />
                          {fallbackUrl ? (
                            <a
                              href={fallbackUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={`Watch online · Also on ${availability.fallbackPlatform} (open search)`}
                              aria-label={`Open on ${availability.fallbackPlatform}`}
                              className={heroLinkClass}
                            >
                              <PlatformLogo platform={availability.fallbackPlatform} size={13} maxWidth={64} muted />
                              <span aria-hidden="true" className="text-[10px] text-white/60">↗</span>
                            </a>
                          ) : (
                            <PlatformLogo platform={availability.fallbackPlatform} size={13} maxWidth={64} muted />
                          )}
                        </span>
                      );
                    }
                    if (availability.mode === 'subscribed' || (availability.mode === 'default' && availability.platform && availability.platform !== 'Online')) {
                      const primary = availability.mode === 'subscribed' ? availability.platform : availability.platform!;
                      const primaryUrl = providerWatchUrl(primary, item.title, item.watch_links);
                      const extras = availability.mode === 'subscribed' ? availability.otherSubscribed : [];
                      return (
                        <span className="inline-flex items-center gap-2">
                          {primaryUrl ? (
                            <a
                              href={primaryUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={`Open on ${primary}`}
                              aria-label={`Open on ${primary}`}
                              className={heroLinkClass}
                            >
                              <PlatformBadge platform={primary} size={15} />
                              <span aria-hidden="true" className="text-[10px] text-white/70">↗</span>
                            </a>
                          ) : (
                            <span className="inline-flex items-center drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                              <PlatformBadge platform={primary} size={15} />
                            </span>
                          )}
                          {extras.map((extra) => {
                            const extraUrl = providerWatchUrl(extra, item.title, item.watch_links);
                            if (!extraUrl) return null;
                            return (
                              <a
                                key={extra}
                                href={extraUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={`Open on ${extra}`}
                                aria-label={`Open on ${extra}`}
                                className={heroLinkClass}
                              >
                                <PlatformLogo platform={extra} size={13} maxWidth={60} />
                                <span aria-hidden="true" className="text-[10px] text-white/70">↗</span>
                              </a>
                            );
                          })}
                        </span>
                      );
                    }
                    return heroPlatform ? (
                      <span className="inline-flex items-center drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                        <PlatformBadge platform={heroPlatform} size={15} />
                      </span>
                    ) : null;
                  })()}
                  {releaseLabel ? <span>{heroPlatform ? '· ' : ''}{releaseLabel}</span> : null}
                  {facts?.certification ? (
                    <span className="rounded border border-white/30 px-1 text-[10px] font-semibold text-white/90">
                      {facts.certification}
                    </span>
                  ) : null}
                  {regularSeasonCount > 0 ? (
                    <span>
                      · {regularSeasonCount} season{regularSeasonCount === 1 ? '' : 's'}
                      {regularEpisodeCount > 0 ? ` · ${regularEpisodeCount} eps` : ''}
                    </span>
                  ) : null}
                  {totalRuntimeLabel ? <span className="normal-case">· {totalRuntimeLabel}</span> : null}
                </div>

                <h2 className="font-serif text-base font-semibold leading-tight text-white">
                  {displayTitle(item.title, item.year)}
                </h2>

                {item.genres && item.genres.length > 0 ? (
                  <p className="flex flex-wrap gap-x-3 text-[11px] text-white/75">
                    {item.genres.map((genre) => shelfOpens ? (
                      <Link
                        key={genre}
                        to={libraryHref(shelf, genre)}
                        onClick={leave}
                        className={cn(HERO_LINK, 'inline-flex items-center rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11')}
                      >
                        {genre}
                      </Link>
                    ) : <span key={genre}>{genre}</span>)}
                  </p>
                ) : null}
                {facts?.tagline ? (
                  <p className="truncate text-[11px] italic text-white/70" title={facts.tagline}>
                    “{facts.tagline}”
                  </p>
                ) : null}

                {/* Unified Score + Personal Rating + Favourite Row */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1 text-xs [text-shadow:0_1px_2px_rgb(0_0_0/0.6)]">
                  {item.imdb_rating != null && item.imdb_rating > 0 ? (
                    <a
                      href={scoreLinks.imdb}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`IMDb ${item.imdb_rating.toFixed(1)}, on IMDb (opens in a new tab)`}
                      className={HERO_SCORE}
                    >
                      <ImdbLogo className="h-5 w-10" />
                      <span>{item.imdb_rating.toFixed(1)}</span>
                      {formatVoteCount(item.imdb_votes) ? (
                        <span className="font-mono text-[10px] font-normal text-white/65">
                          ({formatVoteCount(item.imdb_votes)})
                        </span>
                      ) : null}
                    </a>
                  ) : null}
                  {item.rt_score != null && item.rt_score > 0 ? (
                    <a
                      href={scoreLinks.rt}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`RT ${Math.round(item.rt_score)}%, on Rotten Tomatoes (opens in a new tab)`}
                      className={HERO_SCORE}
                    >
                      <RottenTomatoesLogo score={item.rt_score} className="h-5 w-5" />
                      {Math.round(item.rt_score)}%
                    </a>
                  ) : null}
                  {item.metascore != null && item.metascore > 0 ? (
                    <a
                      href={scoreLinks.metacritic}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`MC ${Math.round(item.metascore)}, on Metacritic (opens in a new tab)`}
                      className={HERO_SCORE}
                    >
                      <MetacriticLogo className="h-5 w-5" />
                      {Math.round(item.metascore)}
                    </a>
                  ) : null}
                  {tmdbRating != null && tmdbRating > 0 ? (
                    <a
                      href={scoreLinks.tmdb}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`TMDB ${tmdbRating.toFixed(1)}, on TMDB (opens in a new tab)`}
                      className={HERO_SCORE}
                    >
                      <TmdbLogo className="h-5 w-11" />
                      <span>{tmdbRating.toFixed(1)}</span>
                      {formatVoteCount(item.tmdb_votes ?? tmdbDetail?.tmdb_votes) ? (
                        <span className="font-mono text-[10px] font-normal text-white/65">
                          ({formatVoteCount(item.tmdb_votes ?? tmdbDetail?.tmdb_votes)})
                        </span>
                      ) : null}
                    </a>
                  ) : null}

                  {isAdmin ? (
                    <>
                      <button
                        type="button"
                        aria-expanded={showRatingPicker}
                        onClick={() => setRateOpenId((prev) => (prev === itemKey ? null : itemKey))}
                        className={cn(HERO_ACTION, 'font-medium')}
                      >
                        <Star
                          className={cn('h-4 w-4', item.personal_rating != null && 'fill-current text-brass')}
                          aria-hidden="true"
                        />
                        <span className="font-mono tabular-nums">
                          {item.personal_rating != null ? item.personal_rating : 'Rate'}
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-pressed={Boolean(favourite)}
                        aria-label={favourite ? 'Remove from favourites' : 'Add to favourites'}
                        disabled={favSaving}
                        onClick={() => void handleToggleFavourite()}
                        className={cn(HERO_ACTION, 'w-6 justify-center [@media(pointer:coarse)]:before:-inset-x-3')}
                      >
                        <Heart className={cn('h-4 w-4', favourite && 'fill-current text-destructive')} aria-hidden="true" />
                      </button>
                    </>
                  ) : item.personal_rating != null ? (
                    <span className="inline-flex items-center gap-1 font-mono font-semibold tabular-nums text-white">
                      ★ {item.personal_rating}
                    </span>
                  ) : null}

                  {shelfOpens ? (
                    <Link to={libraryHref(shelf)} onClick={leave} className={cn(HERO_ACTION, HERO_LINK, 'h-auto min-h-6 flex-wrap gap-x-4')}>
                      {statusAndShelf}
                    </Link>
                  ) : statusAndShelf}
                </div>
              </div>
            </div>
          </div>

          {/* Inline Personal Rating Picker (opens on Rate click or completion prompt) */}
          {showRatingPicker ? (
            <div className="rounded-lg border border-border/60 bg-secondary/35 p-3">
              <PersonalRating
                label="Your overall rating"
                value={item.personal_rating}
                onChange={(rating) => setPersonalRating(item, rating)}
                prompt={ratingPrompt}
                onSkip={ratingPrompt ? () => setSkippedPromptId(itemKey) : undefined}
              />
            </div>
          ) : null}

          {/* Editorial Split-Column Synopsis & Credits (stacks cleanly on mobile) */}
          {(showSynopsis || showCredits) ? (
            <div
              className={cn(
                'grid grid-cols-1 gap-4 text-xs',
                showSynopsis && showCredits && 'sm:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] sm:items-start',
              )}
            >
              {showSynopsis ? (
                <DetailSynopsis key={`${itemKey}:${selectedSeason ?? 'title'}`} text={activeDescription} loading={detailsPending} />
              ) : null}
              {hasCredits ? (
                <CreditsList
                  layout="column"
                  kind={isTVShow ? 'tv' : 'movie'}
                  leads={isTVShow ? item.creators : item.directors}
                  cast={activeCast}
                  className={cn(
                    showSynopsis && 'border-t border-border/60 pt-4 sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0',
                  )}
                />
              ) : detailsPending ? (
                <CreditsPlaceholder
                  className={cn(showSynopsis && 'border-t border-border/60 pt-4 sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0')}
                />
              ) : null}
            </div>
          ) : null}

          {/* Single-row Controls Strip */}
          <LibraryActions
            key={itemKey}
            item={item}
            onSchedule={onSchedule}
            onRemoveFromSchedule={onRemoveFromSchedule}
            isScheduled={isScheduled}
          />

          {/* Compact Cinema & TV Facts (Origin, Studio/Network, Box Office, Writers, Rent/Buy, Full Cast) */}
          <TitleFactsStrip
            kind={isTVShow ? 'tv' : 'movie'}
            originalLanguage={item.original_language}
            originCountry={item.origin_country}
            collectionName={item.collection_name ?? item.franchise}
            franchiseKey={franchiseKeyOf(item)}
            onLeave={leave}
            cinemaDate={facts?.uk_cinema_date}
            digitalDate={facts?.uk_digital_date}
            studios={facts?.studios}
            budget={facts?.budget}
            revenue={facts?.revenue}
            writers={facts?.writers}
            composers={facts?.composers}
            rentProviders={facts?.rent_providers}
            buyProviders={facts?.buy_providers}
            extendedCast={facts?.extended_cast}
          />

          {/* Always-Open Rating Map + Active Season Episodes + Horizontal Best -> Worst Bar */}
          {hasSeasons && item.seasons ? (
            <div role="region" aria-label="Episodes">
              <SeasonEpisodeList
                onRate={
                  isAdmin && ratingsStatus === 'ready'
                    ? (rating, seasonNumber, episodeNumber) =>
                        setPersonalRating(item, rating, seasonNumber, episodeNumber)
                    : undefined
                }
                showId={item.id}
                seasons={item.seasons}
                selectedSeason={selectedSeason}
                onSelectSeason={pickSeason}
                toggleEpisodeWatched={toggleEpisodeWatched}
                toggleSeasonWatched={resolvedToggleSeasonWatched}
                isEpisodeWatched={isEpisodeWatched}
                isSeasonWatched={isSeasonWatched}
              />
            </div>
          ) : null}

          {isAdmin && goneFromTmdb ? (
            <p className="text-sm text-muted-foreground">
              No longer on TMDB, so it will not update. Search for it to add it again.
            </p>
          ) : null}

          {/* Quiet 1-line Utility Footer */}
          {(onResync || handleDelete) ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-4 text-xs">
              {onResync ? (
                <button
                  type="button"
                  onClick={onResync}
                  disabled={syncing}
                  aria-label="Resync title"
                  title="Resync this title's data from TMDB"
                  className="inline-flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-muted-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-secondary [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <RefreshCcw className={cn('h-3.5 w-3.5', syncing && 'animate-spin')} aria-hidden="true" />
                  <span>{syncing ? 'Resyncing…' : 'Resync from TMDB'}</span>
                </button>
              ) : <span />}

              {isAdmin && hasSeasons && item.tmdb_id ? <JoinShowDialog key={itemKey} item={item} /> : null}

              {handleDelete ? (
                <button
                  type="button"
                  onClick={() =>
                    askDelete({
                      name: item.title,
                      title: isTVShow ? 'Remove show from library' : 'Remove movie from library',
                      confirmLabel: isTVShow ? 'Remove show' : 'Remove movie',
                      description: (
                        <>
                          Remove{' '}
                          <span className="font-medium text-foreground">&ldquo;{item.title}&rdquo;</span>{' '}
                          from your library? This action cannot be undone.
                        </>
                      ),
                      onConfirm: handleDelete,
                    })
                  }
                  className="inline-flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-destructive transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isTVShow ? 'Remove show' : 'Remove movie'}</span>
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ),
    });
  }, [
    open,
    isAdmin,
    goneFromTmdb,
    setPersonalRating,
    ratingsStatus,
    instanceId,
    isTVShow,
    hasSeasons,
    regularSeasonCount,
    regularEpisodeCount,
    totalRuntimeLabel,
    releaseLabel,
    backdropUrl,
    activePoster,
    activeDescription,
    activeCast,
    tmdbRating,
    tmdbDetail,
    facts,
    hasCredits,
    detailsPending,
    showSynopsis,
    showCredits,
    availability,
    heroPlatform,
    item,
    itemKey,
    status,
    shelf,
    favourite,
    favSaving,
    handleToggleFavourite,
    showRatingPicker,
    ratingPrompt,
    upcomingReleaseDate,
    trailer.key,
    trailer.title,
    trailer.label,
    selectedSeason,
    pickSeason,
    toggleEpisodeWatched,
    resolvedToggleSeasonWatched,
    isEpisodeWatched,
    isSeasonWatched,
    onSchedule,
    onRemoveFromSchedule,
    isScheduled,
    onResync,
    syncing,
    handleDelete,
    askDelete,
    onOpenChange,
    onCloseAutoFocus,
    claimDockedDetail,
    updateDockedDetail,
    releaseDockedDetail,
  ]);

  useEffect(() => {
    return () => {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        releaseDockedDetail(instanceId);
      }
    };
  }, [instanceId, releaseDockedDetail]);

  return deleteDialog;
}
