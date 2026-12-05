import { useMemo } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { DiaryDay } from '@/features/watchlist/diary';
import { buildDiaryHeatmap, type HeatmapLevel } from '@/features/watchlist/diary-heatmap';
import { formatDayHeading, formatMinutes } from './format';
import { cn } from '@/lib/utils';

const LEVEL_STYLES: Record<HeatmapLevel, string> = {
  0: 'bg-muted/55',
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
  onYearChange: (year: number) => void;
  selectedDay: string | null;
  onSelectDay: (day: string | null) => void;
}

/**
 * Year-at-a-glance daily watch activity heatmap. Clicking an active day
 * filters the diary below to that day; clicking it again clears the filter.
 */
export function DiaryHeatmap({
  days,
  years,
  year,
  onYearChange,
  selectedDay,
  onSelectDay,
}: DiaryHeatmapProps) {
  const heatmap = useMemo(() => buildDiaryHeatmap(days, year), [days, year]);

  // Group cells by week column (0..weeks-1) and weekday (0..6) for grid rendering.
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
    const map = new Map<number, string>();
    for (const m of heatmap.months) map.set(m.weekIndex, m.label);
    return map;
  }, [heatmap.months]);

  return (
    <section
      aria-label={`Watch activity heatmap for ${year}`}
      className="rounded-2xl border border-border/60 bg-card p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-1">
          <p className="text-sm font-medium text-foreground">
            {heatmap.activeDays} active {heatmap.activeDays === 1 ? 'day' : 'days'} in {year}
          </p>
          <p className="text-xs tabular-nums text-muted-foreground">
            {heatmap.totalWatches} {heatmap.totalWatches === 1 ? 'watch' : 'watches'}
            {heatmap.totalMinutes > 0 ? ` · ${formatMinutes(heatmap.totalMinutes)}` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {selectedDay ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="h-9 gap-1 rounded-full px-3 text-xs"
              onClick={() => onSelectDay(null)}
            >
              <span>{formatDayHeading(selectedDay)}</span>
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          ) : null}

          {years.length > 1 ? (
            <Select value={String(year)} onValueChange={(value) => onYearChange(Number(value))}>
              <SelectTrigger aria-label="Heatmap year" className="h-9 w-24 rounded-lg text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {years.map((y) => (
                  <SelectItem key={y} value={String(y)}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
        </div>
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="inline-flex flex-col gap-1">
          {/* Month headers */}
          <div className="flex items-center gap-1 pl-8 font-mono text-[10px] text-muted-foreground">
            {columns.map((_, weekIdx) => (
              <span key={weekIdx} className="w-3 shrink-0 text-left">
                {monthByWeek.get(weekIdx) ?? ''}
              </span>
            ))}
          </div>

          <div className="flex gap-1">
            {/* Weekday labels */}
            <div className="flex w-7 shrink-0 flex-col gap-1 pr-1 font-mono text-[10px] leading-3 text-muted-foreground">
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
                        'h-3 w-3 rounded-[2px] transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        LEVEL_STYLES[cell.level],
                        isSelected && 'ring-2 ring-foreground ring-offset-1 ring-offset-card scale-110',
                      )}
                    />
                  ) : (
                    <span
                      key={cell.day}
                      title={title}
                      className={cn('h-3 w-3 rounded-[2px]', LEVEL_STYLES[0])}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span>Tap an active square to filter by day.</span>
        <div className="flex items-center gap-1" aria-hidden="true">
          <span>Less</span>
          {([0, 1, 2, 3, 4] as const).map((lvl) => (
            <span key={lvl} className={cn('h-2.5 w-2.5 rounded-[2px]', LEVEL_STYLES[lvl])} />
          ))}
          <span>More</span>
        </div>
      </div>
    </section>
  );
}
