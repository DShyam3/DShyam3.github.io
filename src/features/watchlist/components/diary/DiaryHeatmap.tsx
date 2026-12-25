import { useMemo, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import type { DiaryDay } from '@/features/watchlist/diary';
import { buildDiaryHeatmap, type HeatmapLevel } from '@/features/watchlist/diary-heatmap';
import { formatDayHeading, formatMinutes } from './format';
import { cn } from '@/lib/utils';

const LEVEL_STYLES: Record<HeatmapLevel, string> = {
  0: 'bg-muted/60',
  1: 'bg-primary/25',
  2: 'bg-primary/50',
  3: 'bg-primary/75',
  4: 'bg-primary',
};

const WEEKDAY_LABELS = ['Mon', '', 'Wed', '', 'Fri', '', ''] as const;

interface DiaryHeatmapProps {
  days: readonly DiaryDay[];
  years: readonly number[];
  year: number;
  activeMonth?: number; // 0..11, highlighted when viewing that month
  onYearChange: (year: number) => void;
  selectedDay: string | null;
  onSelectDay: (day: string | null) => void;
  onSelectMonth?: (year: number, monthIndex: number) => void;
}

/**
 * Classic GitHub-style 52-week watch activity heatmap. Shares the same header
 * grammar as DiaryCalendar: a dot-matrix year picker popover on the left and
 * circular prev/next year arrows on the right.
 */
export function DiaryHeatmap({
  days,
  years,
  year,
  activeMonth,
  onYearChange,
  selectedDay,
  onSelectDay,
  onSelectMonth,
}: DiaryHeatmapProps) {
  const [yearPickerOpen, setYearPickerOpen] = useState(false);
  const heatmap = useMemo(() => buildDiaryHeatmap(days, year), [days, year]);

  const yearSummaries = useMemo(
    () =>
      years.map((y) => {
        const stats = buildDiaryHeatmap(days, y);
        return {
          year: y,
          activeDays: stats.activeDays,
          totalWatches: stats.totalWatches,
          totalMinutes: stats.totalMinutes,
        };
      }),
    [days, years],
  );

  const columns = useMemo(() => {
    const grid: (typeof heatmap.cells[number] | null)[][] = Array.from(
      { length: heatmap.weeks },
      () => Array.from({ length: 7 }, () => null),
    );
    for (const cell of heatmap.cells) {
      grid[cell.weekIndex][cell.weekday] = cell;
    }
    return grid;
  }, [heatmap]);

  const monthByWeek = useMemo(() => {
    const map = new Map<number, { label: string; monthIndex: number }>();
    for (const m of heatmap.months) {
      map.set(m.weekIndex, { label: m.label, monthIndex: m.month });
    }
    return map;
  }, [heatmap.months]);

  // `years` is newest-first; prev = older year, next = newer year.
  const currentIdx = years.indexOf(year);
  const prevYear = currentIdx >= 0 && currentIdx < years.length - 1 ? years[currentIdx + 1] : null;
  const nextYear = currentIdx > 0 ? years[currentIdx - 1] : null;

  return (
    <section
      aria-label={`Watch activity heatmap for ${year}`}
      className="rounded-2xl bg-card shadow-card p-4 sm:p-6 space-y-4"
    >
      {/* Unified header matching DiaryCalendar */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="space-y-1">
          {years.length > 1 ? (
            <Popover open={yearPickerOpen} onOpenChange={setYearPickerOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label={`Choose year, currently ${year}`}
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg text-left hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <DotMatrixText text={String(year)} size="sm" />
                  <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-72 p-4 space-y-4">
                <p className="text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">
                  Jump to year
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {yearSummaries.map((entry) => {
                    const isCurrent = entry.year === year;
                    return (
                      <button
                        key={entry.year}
                        type="button"
                        aria-current={isCurrent ? 'date' : undefined}
                        onClick={() => {
                          onYearChange(entry.year);
                          setYearPickerOpen(false);
                        }}
                        className={cn(
                          'rounded-xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring space-y-1',
                          isCurrent
                            ? 'border-primary bg-primary/10'
                            : 'border-border/50 bg-background/50 hover:border-primary/50 hover:bg-secondary/50',
                        )}
                      >
                        <p className={cn('font-mono text-sm font-semibold tabular-nums', isCurrent ? 'text-primary' : 'text-foreground')}>
                          {entry.year}
                        </p>
                        <p className="text-xs tabular-nums text-muted-foreground">
                          {entry.activeDays}d · {entry.totalWatches}w
                        </p>
                      </button>
                    );
                  })}
                </div>
              </PopoverContent>
            </Popover>
          ) : (
            <h2 className="flex min-h-11 items-center leading-none">
              <DotMatrixText text={String(year)} size="sm" />
            </h2>
          )}
          <p className="text-xs tabular-nums text-muted-foreground">
            {heatmap.activeDays} active {heatmap.activeDays === 1 ? 'day' : 'days'} · {heatmap.totalWatches}{' '}
            {heatmap.totalWatches === 1 ? 'watch' : 'watches'}
            {heatmap.totalMinutes > 0 ? ` · ${formatMinutes(heatmap.totalMinutes)}` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {selectedDay ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="min-h-11 gap-1 rounded-full px-3 text-xs"
              onClick={() => onSelectDay(null)}
            >
              <span>{formatDayHeading(selectedDay)}</span>
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          ) : null}

          {years.length > 1 ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-11 w-11 rounded-full"
                aria-label="Previous year"
                disabled={prevYear === null}
                onClick={() => prevYear !== null && onYearChange(prevYear)}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-11 w-11 rounded-full"
                aria-label="Next year"
                disabled={nextYear === null}
                onClick={() => nextYear !== null && onYearChange(nextYear)}
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </>
          ) : null}
        </div>
      </div>

      <div className="overflow-x-auto pb-1 app-scroll">
        <div className="inline-flex flex-col gap-1">
          {/* Month headers */}
          <div className="flex items-center gap-1 pl-8 font-mono text-xs text-muted-foreground">
            {columns.map((_, weekIdx) => {
              const month = monthByWeek.get(weekIdx);
              if (!month) {
                return <span key={weekIdx} className="w-3 shrink-0" aria-hidden="true" />;
              }
              const isCurrent = activeMonth === month.monthIndex;
              return onSelectMonth ? (
                <button
                  key={weekIdx}
                  type="button"
                  onClick={() => onSelectMonth(year, month.monthIndex)}
                  aria-current={isCurrent ? 'date' : undefined}
                  className={cn(
                    'w-3 shrink-0 overflow-visible whitespace-nowrap text-left hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded',
                    isCurrent && 'font-semibold text-primary',
                  )}
                >
                  {month.label}
                </button>
              ) : (
                <span key={weekIdx} className="w-3 shrink-0 overflow-visible whitespace-nowrap text-left">
                  {month.label}
                </span>
              );
            })}
          </div>

          <div className="flex gap-1">
            {/* Weekday labels */}
            <div className="flex w-7 shrink-0 flex-col gap-1 pr-1 font-mono text-xs leading-3 text-muted-foreground">
              {WEEKDAY_LABELS.map((label, idx) => (
                <span key={idx} className="h-3">
                  {label}
                </span>
              ))}
            </div>

            {/* Week columns */}
            {columns.map((week, weekIdx) => (
              <div key={weekIdx} className="flex flex-col gap-1">
                {week.map((cell, dayIdx) => {
                  if (!cell) {
                    return <span key={`pad-${weekIdx}-${dayIdx}`} className="h-3 w-3" aria-hidden="true" />;
                  }
                  const active = cell.watches > 0;
                  const isSelected = selectedDay === cell.day;
                  const title = active
                    ? `${formatDayHeading(cell.day)}: ${cell.watches} ${cell.watches === 1 ? 'watch' : 'watches'}${cell.minutes > 0 ? ` · ${formatMinutes(cell.minutes)}` : ''}`
                    : `${formatDayHeading(cell.day)}: No watches`;
                  return active ? (
                    <button
                      key={cell.day}
                      type="button"
                      title={title}
                      aria-label={title}
                      aria-pressed={isSelected}
                      onClick={() => onSelectDay(isSelected ? null : cell.day)}
                      className={cn(
                        'h-3 w-3 rounded-[3px] transition-transform motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        LEVEL_STYLES[cell.level],
                        isSelected && 'ring-2 ring-foreground ring-offset-1 ring-offset-card scale-110',
                      )}
                    />
                  ) : (
                    <span
                      key={cell.day}
                      title={title}
                      className={cn('h-3 w-3 rounded-[3px]', LEVEL_STYLES[0])}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>Tap a month or active square</span>
        <div className="flex items-center gap-1" aria-hidden="true">
          <span>Less</span>
          {([0, 1, 2, 3, 4] as const).map((lvl) => (
            <span key={lvl} className={cn('h-3 w-3 rounded-[3px]', LEVEL_STYLES[lvl])} />
          ))}
          <span>More</span>
        </div>
      </div>
    </section>
  );
}
