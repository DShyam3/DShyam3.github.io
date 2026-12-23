import { useMemo, useState, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { InfoTip } from '@/components/ui/info-tip';
import { useMediaQuery } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';
import type { Season } from '../useWatchlist';
import {
  RATING_BANDS,
  buildEpisodeMatrix,
  buildFranchiseRatings,
  defaultRatingSource,
  formatHeatmapScore,
  ratingBand,
  sourceScale,
  type FranchiseRatingInput,
  type RankedEntry,
  type RatingSource,
} from '../rating-heatmap';

const EPISODE_SOURCE_OPTIONS: readonly { key: RatingSource; label: string }[] = [
  { key: 'imdb', label: 'IMDb' },
  { key: 'tmdb', label: 'TMDB' },
  { key: 'mine', label: 'Mine' },
];

const FRANCHISE_SOURCE_OPTIONS: readonly { key: RatingSource; label: string }[] = [
  { key: 'imdb', label: 'IMDb' },
  { key: 'rt', label: 'RT' },
  { key: 'metascore', label: 'MC' },
  { key: 'tmdb', label: 'TMDB' },
  { key: 'mine', label: 'Mine' },
];

function SourceSwitcher({
  options,
  source,
  counts,
  onChange,
}: {
  options: readonly { key: RatingSource; label: string }[];
  source: RatingSource;
  counts: Readonly<Record<RatingSource, number>>;
  onChange: (next: RatingSource) => void;
}) {
  return (
    <div role="tablist" aria-label="Rating source" className="inline-flex flex-wrap rounded-md border border-border/70 bg-muted/40 p-1">
      {options.map((opt) => {
        const active = source === opt.key;
        const empty = counts[opt.key] === 0;
        return (
          <button
            key={opt.key}
            type="button"
            role="tab"
            aria-selected={active}
            disabled={empty}
            onClick={() => onChange(opt.key)}
            className={cn(
              'min-h-8 rounded px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              active
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground',
              empty && 'cursor-not-allowed opacity-40 hover:text-muted-foreground',
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function formatBandThreshold(min: number, source: RatingSource): string {
  if (min === 0) {
    if (source === 'rt') return '< 50%';
    if (source === 'metascore') return '< 50';
    return '< 5.0';
  }
  if (source === 'rt') return `${Math.round(min * 10)}%+`;
  if (source === 'metascore') return `${Math.round(min * 10)}+`;
  return `${min.toFixed(1)}+`;
}

function ScaleInfoTip({ source }: { source: RatingSource }) {
  return (
    <InfoTip title="Rating scale" align="end">
      <ul className="space-y-2 text-xs">
        {RATING_BANDS.map((band) => (
          <li key={band.id} className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-2 text-foreground">
              <span aria-hidden="true" className={cn('h-2.5 w-2.5 shrink-0 rounded-full', band.dotClass)} />
              <span>{band.label}</span>
            </span>
            <span className="font-mono tabular-nums text-muted-foreground">
              {formatBandThreshold(band.min, source)}
            </span>
          </li>
        ))}
      </ul>
    </InfoTip>
  );
}

function RankedHighlights({
  top3,
  bottom3,
  source,
  layout = 'stacked',
  onPick,
}: {
  top3: readonly RankedEntry[];
  bottom3: readonly RankedEntry[];
  source: RatingSource;
  layout?: 'stacked' | 'side-by-side' | 'beside';
  onPick?: (entry: RankedEntry) => void;
}) {
  if (top3.length === 0 && bottom3.length === 0) return null;
  const scale = sourceScale(source);

  const renderList = (heading: string, entries: readonly RankedEntry[]) => (
    <div className="min-w-0 space-y-2">
      <h5 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{heading}</h5>
      <ul className="space-y-1">
        {entries.map((entry) => {
          const band = ratingBand(entry.score, scale);
          const content = (
            <>
              <span className={cn('inline-flex min-w-10 shrink-0 items-center justify-center rounded px-2 py-1 font-mono text-xs font-semibold tabular-nums', band.cellClass)}>
                {formatHeatmapScore(entry.score, source)}
              </span>
              <span className="shrink-0 font-mono text-xs text-muted-foreground">{entry.code}</span>
              <span className="min-w-0 flex-1 truncate text-xs font-medium text-foreground">{entry.title}</span>
            </>
          );
          return (
            <li key={entry.key}>
              {onPick ? (
                <button
                  type="button"
                  onClick={() => onPick(entry)}
                  className="flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-left transition-colors duration-150 ease-out [@media(hover:hover)_and_(pointer:fine)]:hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {content}
                </button>
              ) : (
                <div className="flex min-h-8 items-center gap-2 rounded-md px-2 py-1">{content}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );

  return (
    <div
      className={cn(
        'grid grid-cols-1 gap-4',
        layout === 'side-by-side' && 'border-t border-border/60 pt-4 sm:grid-cols-2',
        layout === 'stacked' && 'border-t border-border/60 pt-4',
        layout === 'beside' && 'border-t border-border/60 pt-4 sm:border-t-0 sm:pt-1',
      )}
    >
      {top3.length > 0 && renderList('Highest Rated', top3)}
      {bottom3.length > 0 && renderList('Lowest Rated', bottom3)}
    </div>
  );
}

function HorizontalBestToWorst({
  top3,
  bottom3,
  source,
  onPick,
}: {
  top3: readonly RankedEntry[];
  bottom3: readonly RankedEntry[];
  source: RatingSource;
  onPick?: (entry: RankedEntry) => void;
}) {
  const entries = [...top3, ...bottom3];
  if (entries.length === 0) return null;
  const scale = sourceScale(source);

  return (
    <div className="space-y-2 border-t border-border/60 pt-4">
      <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
        <span>Best</span>
        {bottom3.length > 0 && <span>Worst</span>}
      </div>
      <div
        className="grid gap-1"
        style={{ gridTemplateColumns: `repeat(${entries.length}, minmax(0, 1fr))` }}
      >
        {entries.map((entry) => {
          const band = ratingBand(entry.score, scale);
          return (
            <button
              key={entry.key}
              type="button"
              onClick={() => onPick?.(entry)}
              title={`${entry.code}: ${entry.title} — ${formatHeatmapScore(entry.score, source)}`}
              aria-label={`${entry.code} ${entry.title}, ${formatHeatmapScore(entry.score, source)}`}
              className={cn(
                'flex !min-w-0 cursor-pointer flex-col items-center justify-center rounded-md px-1 py-2 text-center transition-[transform,box-shadow,filter] duration-150 ease-out [@media(hover:hover)_and_(pointer:fine)]:hover:-translate-y-0.5 [@media(hover:hover)_and_(pointer:fine)]:hover:shadow-md [@media(hover:hover)_and_(pointer:fine)]:hover:brightness-110 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                band.cellClass,
              )}
            >
              <span className="font-mono text-xs font-bold tabular-nums leading-tight">
                {formatHeatmapScore(entry.score, source)}
              </span>
              <span className="font-mono text-[10px] leading-tight opacity-85">
                {entry.code}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Season × Episode rating heatmap with IMDb / TMDB / Mine switch, per-season
 * averages, active-season highlight, watched corner dots, optional side panel
 * (active season episodes docked beside the grid for 1-4 seasons), and a
 * horizontal Best -> Worst colour bar below. On a phone nothing docks beside
 * the grid, so one or two seasons wrap as tiles across the full width instead
 * of leaving a tall, mostly empty column.
 */
export function EpisodeRatingHeatmap({
  seasons,
  source: controlledSource,
  onSourceChange,
  selectedSeason,
  selectedEpisode,
  spoilerGuard = false,
  isEpisodeWatched,
  onOpenSeason,
  onSelectEpisode,
  sideContent,
}: {
  seasons: readonly Season[];
  source?: RatingSource;
  onSourceChange?: (next: RatingSource) => void;
  selectedSeason?: number;
  selectedEpisode?: { seasonNumber: number; episodeNumber: number } | null;
  spoilerGuard?: boolean;
  isEpisodeWatched?: (seasonNumber: number, episodeNumber: number) => boolean;
  onOpenSeason: (seasonNumber: number) => void;
  onSelectEpisode?: (seasonNumber: number, episodeNumber: number) => void;
  sideContent?: ReactNode;
}) {
  const initialSource = useMemo(() => {
    const probe = buildEpisodeMatrix(seasons, 'imdb');
    return defaultRatingSource(probe.sourceCounts);
  }, [seasons]);
  const [uncontrolledSource, setUncontrolledSource] = useState<RatingSource | null>(null);
  const source = controlledSource ?? uncontrolledSource ?? initialSource;
  const setSource = (next: RatingSource) => {
    if (onSourceChange) onSourceChange(next);
    else setUncontrolledSource(next);
  };
  const narrow = useMediaQuery('(max-width: 639px)');
  const matrix = useMemo(() => buildEpisodeMatrix(seasons, source, spoilerGuard
    ? (season, episode, watched) => isEpisodeWatched?.(season, episode) ?? watched
    : undefined), [seasons, source, spoilerGuard, isEpisodeWatched]);

  const seasonProgress = useMemo(() => {
    const progress = new Map<number, { watched: number; total: number }>();
    if (!isEpisodeWatched) return progress;
    for (const season of seasons) {
      if (season.season_number < 0 || season.episodes.length === 0) continue;
      const watched = season.episodes.filter((ep) =>
        isEpisodeWatched(season.season_number, ep.episode_number),
      ).length;
      progress.set(season.season_number, { watched, total: season.episodes.length });
    }
    return progress;
  }, [seasons, isEpisodeWatched]);

  if (matrix.seasons.length === 0) {
    return <p className="text-xs text-muted-foreground">No regular-season episodes to plot yet.</p>;
  }

  const dockSideBeside = Boolean(sideContent) && matrix.seasons.length <= 4;
  const asTiles = narrow && matrix.seasons.length <= 2;
  const episodeNumbers = Array.from({ length: matrix.maxEpisode }, (_, i) => i + 1);

  const renderSeasonButton = (seasonNumber: number) => {
    const isActive = selectedSeason === seasonNumber;
    const prog = seasonProgress.get(seasonNumber);
    const allWatched = prog != null && prog.total > 0 && prog.watched === prog.total;
    const shortLabel = seasonNumber === 0 ? 'SP' : `S${seasonNumber}`;
    const fullName = seasonNumber === 0 ? 'Specials' : `S${seasonNumber}, Season ${seasonNumber}`;
    return (
      <button
        type="button"
        aria-pressed={isActive}
        aria-label={
          allWatched
            ? `${fullName}, watched`
            : prog && prog.watched > 0
              ? `${fullName}, ${prog.watched} of ${prog.total} watched`
              : fullName
        }
        onClick={() => onOpenSeason(seasonNumber)}
        className={cn(
          'inline-flex w-full !min-w-0 cursor-pointer items-center justify-center gap-1 rounded py-1 transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          matrix.seasons.length <= 8 && 'px-1',
          isActive
            ? 'bg-foreground text-background'
            : 'text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-secondary',
        )}
      >
        <span className="truncate">{shortLabel}</span>
        {allWatched && matrix.seasons.length <= 6 && (
          <span className="text-[10px] opacity-85" aria-hidden="true">✓</span>
        )}
      </button>
    );
  };

  const renderCell = (seasonNumber: number, episodeNumber: number) => {
    const cell = matrix.cells.get(`${seasonNumber}:${episodeNumber}`);
    if (!cell) return null;
    const band = ratingBand(cell.score);
    const watched = isEpisodeWatched ? isEpisodeWatched(seasonNumber, episodeNumber) : cell.watched;
    const masked = spoilerGuard && !watched;
    const inActiveSeason = selectedSeason === seasonNumber;
    const isFocused =
      selectedEpisode?.seasonNumber === seasonNumber &&
      selectedEpisode?.episodeNumber === episodeNumber;
    return (
      <button
        key={`c-${seasonNumber}-${episodeNumber}`}
        type="button"
        onClick={() => {
          if (onSelectEpisode) onSelectEpisode(seasonNumber, episodeNumber);
          else onOpenSeason(seasonNumber);
        }}
        title={
          masked
            ? `S${seasonNumber}E${episodeNumber} (spoiler hidden)`
            : `S${seasonNumber}E${episodeNumber}: ${cell.title}${cell.score != null ? ` — ${cell.score.toFixed(1)}` : ' — Unrated'}${watched ? ' (watched)' : ''}`
        }
        aria-label={
          masked
            ? `Season ${seasonNumber} Episode ${episodeNumber}, spoiler hidden`
            : `Season ${seasonNumber} Episode ${episodeNumber}, ${cell.title}, ${cell.score != null ? `${cell.score.toFixed(1)} out of 10` : 'unrated'}${watched ? ', watched' : ''}`
        }
        className={cn(
          'relative flex h-full w-full !min-w-0 cursor-pointer flex-col items-center justify-center rounded-sm font-semibold transition-[transform,box-shadow,filter,opacity] duration-150 ease-out [@media(hover:hover)_and_(pointer:fine)]:hover:scale-[1.06] [@media(hover:hover)_and_(pointer:fine)]:hover:shadow-md [@media(hover:hover)_and_(pointer:fine)]:hover:brightness-110 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          matrix.seasons.length > 8 ? 'text-[10px]' : 'text-xs',
          masked ? 'bg-muted/60 text-muted-foreground' : band.cellClass,
          selectedSeason != null && !inActiveSeason && 'opacity-75',
          isFocused && 'ring-2 ring-foreground ring-offset-1 ring-offset-background',
        )}
      >
        {asTiles && <span className="font-normal leading-tight">E{episodeNumber}</span>}
        <span>{masked ? '•' : cell.score != null ? cell.score.toFixed(1) : '—'}</span>
        {watched && (
          <span
            aria-hidden="true"
            className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-current opacity-80"
          />
        )}
      </button>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SourceSwitcher
          options={EPISODE_SOURCE_OPTIONS}
          source={source}
          counts={matrix.sourceCounts}
          onChange={setSource}
        />
        <div className="inline-flex items-center gap-2">
          <span className="font-mono text-xs tabular-nums text-muted-foreground">
            {matrix.overallAverage != null
              ? `Avg ${matrix.overallAverage.toFixed(1)} · ${matrix.ratedCount}/${matrix.totalCount} rated`
              : `0/${matrix.totalCount} rated`}
          </span>
          <ScaleInfoTip source={source} />
        </div>
      </div>

      <div className={cn(dockSideBeside ? 'grid grid-cols-1 gap-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-stretch' : 'space-y-4')}>
        {asTiles ? (
          <div className="space-y-4 font-mono text-xs tabular-nums">
            {matrix.seasons.map((seasonNumber) => {
              const avg = matrix.seasonAverages.get(seasonNumber) ?? null;
              return (
                <div key={seasonNumber} className="flex items-start gap-2">
                  {/* A lone season needs no picker, unless an empty one is open below. */}
                  {(matrix.seasons.length > 1 || selectedSeason !== seasonNumber) && (
                    <div className="w-11 shrink-0 text-center text-[11px] font-semibold">
                      {renderSeasonButton(seasonNumber)}
                      <span className="block pt-1 text-[10px] font-medium text-muted-foreground">
                        Avg {avg != null ? avg.toFixed(1) : '—'}
                      </span>
                    </div>
                  )}
                  <div
                    role="group"
                    aria-label={`${seasonNumber === 0 ? 'Specials' : `Season ${seasonNumber}`} episode ratings`}
                    className="grid min-w-0 flex-1 auto-rows-[2.75rem] grid-cols-[repeat(auto-fill,minmax(max(2.75rem,18%),1fr))] gap-1"
                  >
                    {episodeNumbers.map((episodeNumber) => renderCell(seasonNumber, episodeNumber))}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          // With many seasons the columns reach their floor on a phone, so the grid scrolls sideways.
          <div className={cn(dockSideBeside ? 'sm:flex sm:flex-col' : '-m-1 overflow-x-auto p-1')}>
            <div
              role="grid"
              aria-label="Episode ratings heatmap"
              className={cn(
                'grid gap-1 text-center font-mono text-xs tabular-nums',
                dockSideBeside ? 'sm:h-full' : 'w-full',
              )}
              style={{
                gridTemplateColumns: dockSideBeside && !narrow
                  ? `1.75rem repeat(${matrix.seasons.length}, 2.4rem)`
                  : `1.75rem repeat(${matrix.seasons.length}, minmax(1.5rem, 1fr))`,
                gridTemplateRows: dockSideBeside
                  ? `auto auto repeat(${matrix.maxEpisode}, minmax(2rem, 1fr))`
                  : `auto auto repeat(${matrix.maxEpisode}, minmax(1.85rem, auto))`,
              }}
            >
              {/* Header row */}
              <div className="flex items-center justify-center py-1 text-[10px] font-medium text-muted-foreground">
                Ep
              </div>
              {matrix.seasons.map((seasonNumber) => (
                <div key={`h-${seasonNumber}`} className="flex items-center justify-center py-1 text-[11px] font-semibold">
                  {renderSeasonButton(seasonNumber)}
                </div>
              ))}

              {/* Avg row */}
              <div className="flex items-center justify-center py-1 text-[10px] font-medium text-muted-foreground">
                Avg
              </div>
              {matrix.seasons.map((seasonNumber) => {
                const avg = matrix.seasonAverages.get(seasonNumber) ?? null;
                const isActive = selectedSeason === seasonNumber;
                return (
                  <div
                    key={`a-${seasonNumber}`}
                    className={cn(
                      'flex items-center justify-center py-1 text-[10px] font-medium',
                      isActive ? 'text-foreground' : 'text-muted-foreground',
                    )}
                  >
                    {avg != null ? avg.toFixed(1) : '—'}
                  </div>
                );
              })}

              {/* Episode rows: `auto` lets a row grow to the 44px touch height, or cells overlap. */}
              {episodeNumbers.flatMap((episodeNumber) => [
                <div
                  key={`ep-label-${episodeNumber}`}
                  className="flex items-center justify-center text-[10px] font-medium text-muted-foreground"
                >
                  E{episodeNumber}
                </div>,
                ...matrix.seasons.map((seasonNumber) => (
                  renderCell(seasonNumber, episodeNumber)
                    ?? <div key={`c-${seasonNumber}-${episodeNumber}`} aria-hidden="true" />
                )),
              ])}
            </div>
          </div>
        )}

        {sideContent ? (
          <div className={cn('min-w-0 border-t border-border/60 pt-4', dockSideBeside && 'sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0')}>
            {sideContent}
          </div>
        ) : null}
      </div>

      <HorizontalBestToWorst
        top3={matrix.top3}
        bottom3={matrix.bottom3}
        source={source}
        onPick={(entry) => {
          if (entry.seasonNumber != null && entry.episodeNumber != null && onSelectEpisode) {
            onSelectEpisode(entry.seasonNumber, entry.episodeNumber);
          } else if (entry.seasonNumber != null) {
            onOpenSeason(entry.seasonNumber);
          }
        }}
      />
    </div>
  );
}

/**
 * Franchise instalment rating heatmap & Top 3 / Bottom 3 for film series,
 * universes, viewing orders, and TV spin-off groups.
 */
export function FranchiseRatingHeatmap({
  entries,
  onOpenEntry,
}: {
  entries: readonly FranchiseRatingInput[];
  onOpenEntry?: (key: string) => void;
}) {
  const initialSource = useMemo(() => {
    const probe = buildFranchiseRatings(entries, 'imdb');
    return defaultRatingSource(probe.sourceCounts);
  }, [entries]);
  const [pickedSource, setPickedSource] = useState<RatingSource | null>(null);
  const source = pickedSource ?? initialSource;
  const scale = sourceScale(source);
  const summary = useMemo(() => buildFranchiseRatings(entries, source), [entries, source]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SourceSwitcher options={FRANCHISE_SOURCE_OPTIONS} source={source} counts={summary.sourceCounts} onChange={setPickedSource} />
        <div className="inline-flex items-center gap-2">
          <span className="font-mono text-xs tabular-nums text-muted-foreground">
            {summary.average != null
              ? `Avg ${formatHeatmapScore(summary.average, source)} · ${summary.ratedCount}/${summary.totalCount} rated`
              : `0/${summary.totalCount} rated`}
          </span>
          <ScaleInfoTip source={source} />
        </div>
      </div>

      <div className="grid grid-cols-4 sm:grid-cols-5 gap-2" aria-label="Franchise ratings grid">
        {summary.items.map((item) => {
          const band = ratingBand(item.score, scale);
          const display = formatHeatmapScore(item.score, source);
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onOpenEntry?.(item.key)}
              title={`#${item.index} ${item.title}${item.year ? ` (${item.year})` : ''}${item.score != null ? ` — ${display}` : ' — Unrated'}`}
              aria-label={`Instalment ${item.index}: ${item.title}, ${item.score != null ? display : 'unrated'}`}
              className={cn(
                'flex cursor-pointer flex-col items-center justify-center rounded-md px-2 py-2 text-center transition-[transform,box-shadow,filter] duration-150 ease-out [@media(hover:hover)_and_(pointer:fine)]:hover:-translate-y-0.5 [@media(hover:hover)_and_(pointer:fine)]:hover:shadow-md [@media(hover:hover)_and_(pointer:fine)]:hover:brightness-110 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                band.cellClass,
              )}
            >
              <span className="font-mono text-[10px] opacity-80">#{item.index}</span>
              <span className="font-mono text-sm font-bold tabular-nums leading-tight">
                {display}
              </span>
              <span className="mt-1 w-full truncate text-[10px] font-medium leading-tight opacity-90">
                {item.year ?? item.title}
              </span>
            </button>
          );
        })}
      </div>

      <RankedHighlights
        top3={summary.top3}
        bottom3={summary.bottom3}
        source={source}
        onPick={onOpenEntry ? (entry) => {
          const match = summary.items.find((i) => `#${i.index}` === entry.code);
          if (match) onOpenEntry(match.key);
        } : undefined}
      />

      <div className="space-y-2 border-t border-border/60 pt-4">
        <h5 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          All Instalments ({summary.totalCount})
        </h5>
        <ul className="space-y-1">
          {summary.items.map((item) => {
            const band = ratingBand(item.score, scale);
            return (
              <li key={item.key}>
                <button
                  type="button"
                  onClick={() => onOpenEntry?.(item.key)}
                  className="flex min-h-9 w-full items-center gap-2 rounded-md px-2 py-1 text-left transition-colors hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className={cn('inline-flex min-w-10 shrink-0 items-center justify-center rounded px-2 py-1 font-mono text-xs font-semibold tabular-nums', band.cellClass)}>
                    {formatHeatmapScore(item.score, source)}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-xs font-medium text-foreground">
                    {item.title}
                  </span>
                  {item.year && (
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
                      {item.year}
                    </span>
                  )}
                  {item.watched && (
                    <Check className="h-3.5 w-3.5 shrink-0 text-positive" aria-label="Watched" />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
