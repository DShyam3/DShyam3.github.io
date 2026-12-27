import { useMemo, useState } from 'react';
import { PersonalRating } from './PersonalRating';
import { Button } from '@/components/ui/button';
import { CheckCircle2, Circle, Eye, EyeOff, Star } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatMonthYear, formatShortDate } from '@/lib/format-date';
import type { Season } from '@/features/watchlist/useWatchlist';
import { currentSeasonNumber, hasEpisodeAired, seasonToggle } from '@/features/watchlist/watchlist-utils';
import type { WatchedWhen } from '@/features/watchlist/watched-when';
import { WatchedWhenMenu } from './WatchedWhenMenu';
import { averageScore } from '../rating-summary';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import {
  buildEpisodeMatrix,
  defaultRatingSource,
  type RatingSource,
} from '../rating-heatmap';
import { EpisodeRatingHeatmap } from './RatingHeatmap';

interface SeasonEpisodeListProps {
  seasons: Season[];
  onRate?: (rating: number | null, seasonNumber: number, episodeNumber?: number) => Promise<void>;
  showId: string;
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
  selectedSeason: number | undefined;
  onSelectSeason: (seasonNumber: number) => void;
}

const SPOILER_GUARD_KEY = 'watchlist-spoiler-guard-v1';

function readSpoilerGuard(): boolean {
  try {
    return localStorage.getItem(SPOILER_GUARD_KEY) === '1';
  } catch {
    return false;
  }
}

export function SeasonEpisodeList({
  seasons,
  onRate,
  showId,
  toggleEpisodeWatched,
  toggleSeasonWatched,
  isEpisodeWatched,
  isSeasonWatched,
  selectedSeason,
  onSelectSeason,
}: SeasonEpisodeListProps) {
  const [skippedSeasons, setSkippedSeasons] = useState<Set<number>>(new Set());
  const [pickedSource, setPickedSource] = useState<RatingSource | null>(null);
  const [focusedEp, setFocusedEp] = useState<{ seasonNumber: number; episodeNumber: number } | null>(null);
  const [ratingEpKey, setRatingEpKey] = useState<string | null>(null);
  const [spoilerGuard, setSpoilerGuard] = useState<boolean>(readSpoilerGuard);

  const toggleSpoilerGuard = () => {
    setSpoilerGuard((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SPOILER_GUARD_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage errors.
      }
      return next;
    });
  };

  const { askDelete, deleteDialog } = useDeleteConfirm();
  const currentSeason = seasons.find((s) => s.season_number === selectedSeason);
  const hasPlottableSeasons = useMemo(
    () => seasons.some((s) => s.season_number >= 0 && s.episodes.length > 0),
    [seasons],
  );

  const initialSource = useMemo(() => {
    const probe = buildEpisodeMatrix(seasons, 'imdb');
    return defaultRatingSource(probe.sourceCounts);
  }, [seasons]);
  const ratingSource = pickedSource ?? initialSource;

  const seasonRuntimeMinutes = currentSeason
    ? currentSeason.episodes.reduce((sum, ep) => sum + (ep.runtime ?? 0), 0)
    : 0;

  const formatSeasonDate = (dateString?: string) => formatMonthYear(dateString) || 'TBA';

  const formatEpisodeDate = (dateString?: string) => formatShortDate(dateString) || 'TBA';

  const formatRuntime = (minutes?: number) => {
    if (!minutes) return '';
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    if (hours > 0) return `${hours}h ${mins}m`;
    return `${mins}m`;
  };

  const getWatchedCount = (season: Season) =>
    season.episodes.filter((ep) =>
      isEpisodeWatched(showId, season.season_number, ep.episode_number),
    ).length;

  const seasonFullyWatched = currentSeason ? isSeasonWatched(showId, currentSeason) : false;
  // Only aired episodes can be marked, so a season still airing offers the
  // button until the viewer is up to date with it.
  const canMarkSeason = !!currentSeason && seasonToggle(
    currentSeason.episodes,
    (ep) => isEpisodeWatched(showId, currentSeason.season_number, ep.episode_number),
  )?.watched === true;
  const seasonAllAired = !!currentSeason && currentSeason.episodes.every((ep) => hasEpisodeAired(ep));
  const currentWatchedCount = currentSeason ? getWatchedCount(currentSeason) : 0;
  const promptSeason =
    !!currentSeason &&
    seasonFullyWatched &&
    currentSeason.personal_rating == null &&
    !skippedSeasons.has(currentSeason.season_number);
  const averages = currentSeason ? [
    { from: 'IMDb', score: averageScore(currentSeason.episodes.map((ep) => ep.imdb_rating)) },
    { from: 'TMDB', score: averageScore(currentSeason.episodes.map((ep) => ep.tmdb_rating)) },
    // To a visitor, "You" would be somebody else's scores.
    { from: 'You', score: onRate ? averageScore(currentSeason.episodes.map((ep) => ep.personal_rating)) : null },
  ].flatMap(({ from, score }) => score ? [{ from, ...score }] : []) : [];

  const advanceAfterSeason = (completedSeasonNumber: number) => {
    const isWatchedAfter = (season: Season) =>
      season.season_number === completedSeasonNumber || isSeasonWatched(showId, season);
    const nextAfter = seasons.find(
      (season) => season.season_number > completedSeasonNumber && !isWatchedAfter(season),
    );
    const nextSeason =
      nextAfter?.season_number ?? currentSeasonNumber(seasons, isWatchedAfter);
    if (nextSeason !== undefined) {
      onSelectSeason(nextSeason);
    }
  };

  const handleToggleEpisode = (season: Season, episodeNumber: number, currentlyWatched: boolean) => {
    if (!toggleEpisodeWatched) return;
    const completedNumber = season.season_number;
    const watchedCount = getWatchedCount(season);
    const willCompleteSeason = !currentlyWatched && watchedCount + 1 === season.episodes.length;
    const willPromptRating =
      willCompleteSeason &&
      Boolean(onRate) &&
      season.personal_rating == null &&
      !skippedSeasons.has(completedNumber);
    onSelectSeason(completedNumber);
    void Promise.resolve(toggleEpisodeWatched(showId, completedNumber, episodeNumber)).then(() => {
      if (willCompleteSeason && !willPromptRating) {
        advanceAfterSeason(completedNumber);
      }
    });
  };

  const showSeasonRatingStrip =
    Boolean(onRate) &&
    currentSeason != null &&
    (currentWatchedCount > 0 || currentSeason.personal_rating != null);

  const activeSeasonPanel = currentSeason ? (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-mono text-xs font-semibold text-foreground">
            {currentSeason.season_number === 0 ? 'Specials' : `Season ${currentSeason.season_number}`}
          </span>
          <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
            {formatSeasonDate(currentSeason.release_date)}
            {seasonRuntimeMinutes > 0 ? ` · ${formatRuntime(seasonRuntimeMinutes)}` : ''}
          </span>
          {averages.length > 0 && (
            <span className="flex w-full flex-wrap gap-x-3 pt-1 font-mono text-xs tabular-nums text-muted-foreground">
              {averages.map(({ from, average, rated, total }) => (
                <span key={from} className="whitespace-nowrap">
                  {from} <span className="text-foreground">{average.toFixed(1)}</span> avg{rated < total ? ` (${rated}/${total})` : ''}
                </span>
              ))}
            </span>
          )}
        </div>
        {!seasonFullyWatched && currentSeason.episodes.length > 0 ? (
          <button
            type="button"
            aria-pressed={spoilerGuard}
            onClick={toggleSpoilerGuard}
            className={cn(
              'inline-flex min-h-8 items-center gap-1 rounded-full border px-2 text-[11px] font-medium transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              spoilerGuard
                ? 'border-primary/60 bg-primary/10 text-foreground'
                : 'border-border/60 text-muted-foreground hover:text-foreground',
            )}
          >
            {spoilerGuard ? (
              <EyeOff className="h-3 w-3 shrink-0" aria-hidden="true" />
            ) : (
              <Eye className="h-3 w-3 shrink-0" aria-hidden="true" />
            )}
            <span>{spoilerGuard ? 'Spoilers hidden' : 'Hide spoilers'}</span>
          </button>
        ) : null}
      </div>

      {currentSeason.episodes.length === 0 ? (
        <p className="text-xs text-muted-foreground">0 episodes</p>
      ) : (
        <div className="space-y-1">
          {currentSeason.episodes.map((episode) => {
            const watched = isEpisodeWatched(
              showId,
              currentSeason.season_number,
              episode.episode_number,
            );
            const released = hasEpisodeAired(episode);
            const previousEpisodes = currentSeason.episodes.filter(
              (candidate) => candidate.episode_number < episode.episode_number,
            );
            const nextUp =
              released &&
              !watched &&
              previousEpisodes.every((candidate) =>
                isEpisodeWatched(showId, currentSeason.season_number, candidate.episode_number),
              );
            const isSelected =
              focusedEp?.seasonNumber === currentSeason.season_number &&
              focusedEp?.episodeNumber === episode.episode_number;
            const showEpisodeRating =
              Boolean(onRate) && (watched || episode.personal_rating != null);
            const epRateKey = `${currentSeason.season_number}:${episode.episode_number}`;
            const isRatingThisEp = ratingEpKey === epRateKey;

            return (
              <div
                key={episode.episode_number}
                onClick={() => {
                  if (!released || !toggleEpisodeWatched) return;
                  handleToggleEpisode(currentSeason, episode.episode_number, watched);
                }}
                className={cn(
                  'space-y-2 rounded-md px-2 py-2 transition-[background-color,opacity,box-shadow] duration-150 ease-out',
                  toggleEpisodeWatched && released ? 'cursor-pointer' : 'cursor-default',
                  !released && 'cursor-not-allowed opacity-45',
                  released &&
                    toggleEpisodeWatched &&
                    '[@media(hover:hover)_and_(pointer:fine)]:hover:bg-secondary/70',
                  watched && !isSelected && 'bg-secondary/45',
                  isSelected && 'bg-secondary/85 ring-2 ring-foreground ring-offset-1 ring-offset-background',
                  nextUp && !watched && !isSelected && 'border-l-2 border-l-primary bg-primary/10',
                )}
              >
                <div className="flex items-start gap-2 text-xs">
                  <span className="shrink-0 pt-1 font-mono text-[11px] text-muted-foreground">
                    E{episode.episode_number}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div
                      className={cn(
                        'min-w-0 break-words font-medium leading-snug',
                        watched && 'line-through text-muted-foreground',
                        spoilerGuard && !watched && !nextUp && 'italic text-muted-foreground',
                      )}
                    >
                      {spoilerGuard && !watched && !nextUp
                        ? `Episode ${episode.episode_number}`
                        : episode.title || 'Title unavailable'}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 font-mono text-[10px] tabular-nums text-muted-foreground">
                      <span>{formatEpisodeDate(episode.release_date)}</span>
                      {episode.runtime ? <span>· {formatRuntime(episode.runtime)}</span> : null}
                      {watched && episode.watched_at ? (
                        <span>· Watched {formatEpisodeDate(episode.watched_at)}</span>
                      ) : null}
                      {nextUp && (
                        <span className="font-sans text-[10px] font-medium uppercase tracking-wider text-primary">
                          · Next up
                        </span>
                      )}
                      {!released && (
                        <span className="font-sans text-[10px] font-medium uppercase tracking-wider">
                          · Upcoming
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 pt-1">
                    {showEpisodeRating && onRate && (
                      <button
                        type="button"
                        aria-expanded={isRatingThisEp}
                        aria-label={
                          episode.personal_rating != null
                            ? `Episode ${episode.episode_number} rating: ${episode.personal_rating}/10`
                            : `Rate episode ${episode.episode_number}`
                        }
                        onClick={(event) => {
                          event.stopPropagation();
                          setRatingEpKey((prev) => (prev === epRateKey ? null : epRateKey));
                        }}
                        className={cn(
                          'ui-hit-area inline-flex h-5 cursor-pointer items-center gap-1 rounded px-1 font-mono text-[10px] tabular-nums transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          episode.personal_rating != null ? 'text-foreground' : 'text-muted-foreground',
                        )}
                      >
                        <Star
                          className={cn('h-3 w-3', episode.personal_rating != null && 'fill-amber-400 text-amber-400')}
                          aria-hidden="true"
                        />
                        {episode.personal_rating != null ? <span>{episode.personal_rating}</span> : null}
                      </button>
                    )}
                    <span
                      className={cn(
                        'text-xs',
                        watched ? 'text-foreground' : 'text-muted-foreground/60',
                      )}
                      aria-label={watched ? 'Watched' : 'Unwatched'}
                    >
                      {watched ? '✓' : '○'}
                    </span>
                  </div>
                </div>

                {isRatingThisEp && showEpisodeRating && onRate && (
                  <div className="pl-5" onClick={(event) => event.stopPropagation()}>
                    <PersonalRating
                      label={`Episode ${episode.episode_number} rating`}
                      value={episode.personal_rating}
                      onChange={
                        watched
                          ? async (rating) => {
                              await onRate(rating, currentSeason.season_number, episode.episode_number);
                              setRatingEpKey(null);
                            }
                          : undefined
                      }
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {showSeasonRatingStrip && onRate && (
        <div className="space-y-1 border-t border-border/50 pt-4">
          <PersonalRating
            key={currentSeason.season_number}
            label={`Season ${currentSeason.season_number} overall rating`}
            value={currentSeason.personal_rating}
            onChange={
              currentWatchedCount > 0
                ? async (rating) => {
                    const wasPrompting = promptSeason && rating !== null;
                    await onRate(rating, currentSeason.season_number);
                    if (wasPrompting) advanceAfterSeason(currentSeason.season_number);
                  }
                : undefined
            }
            prompt={promptSeason ? `Finished season ${currentSeason.season_number} — rate it?` : undefined}
            onSkip={
              promptSeason
                ? () => {
                    setSkippedSeasons((prev) => new Set(prev).add(currentSeason.season_number));
                    advanceAfterSeason(currentSeason.season_number);
                  }
                : undefined
            }
          />
        </div>
      )}

      {toggleSeasonWatched && canMarkSeason && (
        <WatchedWhenMenu
          releaseDate={currentSeason.release_date}
          onPick={(when) => {
            const completedNumber = currentSeason.season_number;
            const willPromptRating =
              Boolean(onRate) &&
              currentSeason.personal_rating == null &&
              !skippedSeasons.has(completedNumber);
            onSelectSeason(completedNumber);
            void Promise.resolve(toggleSeasonWatched(showId, completedNumber, when)).then(() => {
              if (seasonAllAired && !willPromptRating) {
                advanceAfterSeason(completedNumber);
              }
            });
          }}
          className="min-h-8 h-auto w-full justify-center py-2 whitespace-normal text-center text-xs"
        >
          <Circle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          <span>
            Mark {currentSeason.season_number === 0 ? 'Specials' : `S${currentSeason.season_number}`} {seasonAllAired ? 'complete' : 'watched so far'}
            {currentWatchedCount > 0 ? ` (${currentWatchedCount}/${currentSeason.episodes.length})` : ''}
          </span>
        </WatchedWhenMenu>
      )}

      {toggleSeasonWatched && currentSeason.episodes.length > 0 && seasonFullyWatched && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            const completedNumber = currentSeason.season_number;
            onSelectSeason(completedNumber);
            askDelete({
              title: `Mark ${completedNumber === 0 ? 'Specials' : `season ${completedNumber}`} as not watched?`,
              description: `The dates you watched ${currentSeason.episodes.length === 1 ? 'its episode' : `its ${currentSeason.episodes.length} episodes`} go too.`,
              confirmLabel: 'Not watched',
              onConfirm: () => toggleSeasonWatched(showId, completedNumber),
            });
          }}
          className="min-h-8 h-auto w-full gap-2 py-2 whitespace-normal text-center text-xs text-muted-foreground"
        >
          <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          <span>Season complete</span>
        </Button>
      )}
      {deleteDialog}
    </div>
  ) : null;

  return (
    <div className="space-y-4">
      {hasPlottableSeasons ? (
        <EpisodeRatingHeatmap
          seasons={seasons}
          source={ratingSource}
          onSourceChange={setPickedSource}
          selectedSeason={selectedSeason}
          selectedEpisode={focusedEp}
          spoilerGuard={spoilerGuard}
          isEpisodeWatched={(sNum, eNum) => isEpisodeWatched(showId, sNum, eNum)}
          onOpenSeason={(seasonNumber) => {
            setFocusedEp(null);
            onSelectSeason(seasonNumber);
          }}
          onSelectEpisode={(seasonNumber, episodeNumber) => {
            onSelectSeason(seasonNumber);
            setFocusedEp({ seasonNumber, episodeNumber });
          }}
          sideContent={activeSeasonPanel}
        />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {seasons.map((season) => {
              const label = season.season_number === 0 ? 'Specials' : `S${season.season_number}`;
              return (
                <Button
                  key={season.season_number}
                  variant={selectedSeason === season.season_number ? 'default' : 'outline'}
                  size="sm"
                  aria-pressed={selectedSeason === season.season_number}
                  aria-label={label}
                  onClick={() => {
                    setFocusedEp(null);
                    onSelectSeason(season.season_number);
                  }}
                  className="min-h-9 px-3 text-xs"
                >
                  {label}
                </Button>
              );
            })}
          </div>
          {activeSeasonPanel}
        </div>
      )}
    </div>
  );
}
