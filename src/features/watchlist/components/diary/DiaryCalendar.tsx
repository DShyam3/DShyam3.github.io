import { useMemo, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Tv } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import type { DiaryDay, DiaryRow } from '@/features/watchlist/diary';
import { buildDiaryHeatmap, type HeatmapLevel } from '@/features/watchlist/diary-heatmap';
import { DiaryList } from './DiaryList';
import { formatDayHeading, formatMinutes } from './format';
import { cn } from '@/lib/utils';

type SetDate = (row: DiaryRow, watchedAt: string | null) => Promise<void>;

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const;

const MINI_LEVEL_STYLES: Record<HeatmapLevel, string> = {
  0: 'bg-muted/60',
  1: 'bg-primary/25',
  2: 'bg-primary/50',
  3: 'bg-primary/75',
  4: 'bg-primary',
};

const MONTH_FORMAT = new Intl.DateTimeFormat('en-GB', {
  month: 'long',
  year: 'numeric',
});

function isoDate(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

interface CalendarCell {
  iso: string;
  dayNumber: number;
  inMonth: boolean;
  entry: DiaryDay | undefined;
}

function buildMonthGrid(
  year: number,
  monthIndex: number,
  dayMap: Map<string, DiaryDay>,
): CalendarCell[] {
  const first = new Date(year, monthIndex, 1);
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const leadingBlanks = (first.getDay() + 6) % 7; // Monday = 0
  const cells: CalendarCell[] = [];

  for (let i = 0; i < leadingBlanks; i++) {
    cells.push({ iso: `pad-start-${i}`, dayNumber: 0, inMonth: false, entry: undefined });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const key = isoDate(year, monthIndex, d);
    cells.push({
      iso: key,
      dayNumber: d,
      inMonth: true,
      entry: dayMap.get(key),
    });
  }
  const remainder = cells.length % 7;
  if (remainder !== 0) {
    for (let i = 0; i < 7 - remainder; i++) {
      cells.push({ iso: `pad-end-${i}`, dayNumber: 0, inMonth: false, entry: undefined });
    }
  }
  return cells;
}

function MiniPoster({ row }: { row: DiaryRow }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className="aspect-[2/3] w-7 shrink-0 overflow-hidden rounded bg-muted ring-1 ring-border/50">
      {row.poster && !broken ? (
        <img
          src={row.poster}
          alt=""
          loading="lazy"
          onError={() => setBroken(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span className="flex h-full w-full items-center justify-center">
          <Tv className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
        </span>
      )}
    </span>
  );
}

interface DiaryCalendarProps {
  days: readonly DiaryDay[];
  undated: number;
  year: number;
  monthIndex: number; // 0..11
  selectedDay: string | null;
  onMonthChange: (year: number, monthIndex: number) => void;
  onSelectDay: (day: string | null) => void;
  onSetDate?: SetDate;
  releaseDateFor?: (row: DiaryRow) => string | null;
}

/**
 * Month-calendar diary view: 7-column poster-filled month grid from `md+`,
 * compact month agenda below `md`, and an inline day inspector below the grid.
 */
export function DiaryCalendar({
  days,
  undated,
  year,
  monthIndex,
  selectedDay,
  onMonthChange,
  onSelectDay,
  onSetDate,
  releaseDateFor,
}: DiaryCalendarProps) {
  const dayMap = useMemo(() => {
    const map = new Map<string, DiaryDay>();
    for (const entry of days) map.set(entry.day, entry);
    return map;
  }, [days]);

  const monthPrefix = `${year}-${String(monthIndex + 1).padStart(2, '0')}-`;
  const monthDays = useMemo(
    () => days.filter((entry) => entry.day.startsWith(monthPrefix)),
    [days, monthPrefix],
  );

  const monthStats = useMemo(() => {
    let watches = 0;
    let minutes = 0;
    for (const d of monthDays) {
      watches += d.rows.reduce((sum, r) => sum + r.records.length, 0);
      minutes += d.minutes;
    }
    return { activeDays: monthDays.length, watches, minutes };
  }, [monthDays]);

  const cells = useMemo(
    () => buildMonthGrid(year, monthIndex, dayMap),
    [year, monthIndex, dayMap],
  );

  const todayIso = useMemo(() => {
    const now = new Date();
    return isoDate(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);

  const latestDay = days[0]?.day ?? null;

  const shiftMonth = (delta: number) => {
    const next = new Date(year, monthIndex + delta, 1);
    onMonthChange(next.getFullYear(), next.getMonth());
    onSelectDay(null);
  };

  const jumpToLatest = () => {
    if (!latestDay) return;
    const [y, m] = latestDay.split('-').map(Number);
    onMonthChange(y, m - 1);
    onSelectDay(latestDay);
  };

  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState(year);

  const pickerHeatmap = useMemo(
    () => buildDiaryHeatmap(days, pickerYear),
    [days, pickerYear],
  );

  const pickerMonths = useMemo(() => {
    const buckets: Array<typeof pickerHeatmap.cells> = Array.from({ length: 12 }, () => []);
    for (const cell of pickerHeatmap.cells) {
      const m = Number(cell.day.slice(5, 7)) - 1;
      if (m >= 0 && m < 12) buckets[m].push(cell);
    }
    return buckets.map((monthCells, idx) => ({
      idx,
      label: SHORT_MONTHS[idx],
      leading: monthCells[0]?.weekday ?? 0,
      cells: monthCells,
      watches: monthCells.reduce((sum, c) => sum + c.watches, 0),
    }));
  }, [pickerHeatmap]);

  const selectedEntry = selectedDay ? dayMap.get(selectedDay) ?? null : null;
  const monthLabel = MONTH_FORMAT.format(new Date(year, monthIndex, 1));

  return (
    <div className="space-y-4">
      <section
        aria-label={`Diary calendar for ${monthLabel}`}
        className="rounded-2xl border border-border/60 bg-card p-4 space-y-4"
      >
        {/* Header & navigation */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <Popover
              open={pickerOpen}
              onOpenChange={(open) => {
                setPickerOpen(open);
                if (open) setPickerYear(year);
              }}
            >
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label={`Choose month, currently ${monthLabel}`}
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg text-left hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <DotMatrixText text={monthLabel.toUpperCase()} size="sm" />
                  <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-[min(92vw,24rem)] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-9 w-9 rounded-full"
                    aria-label="Previous year"
                    onClick={() => setPickerYear((y) => y - 1)}
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <div className="text-center">
                    <p className="font-mono text-sm font-semibold tabular-nums text-foreground">
                      {pickerYear}
                    </p>
                    <p className="text-xs tabular-nums text-muted-foreground">
                      {pickerHeatmap.totalWatches} {pickerHeatmap.totalWatches === 1 ? 'watch' : 'watches'}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-9 w-9 rounded-full"
                    aria-label="Next year"
                    onClick={() => setPickerYear((y) => y + 1)}
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {pickerMonths.map((block) => {
                    const isCurrent = pickerYear === year && block.idx === monthIndex;
                    return (
                      <button
                        key={block.idx}
                        type="button"
                        onClick={() => {
                          onMonthChange(pickerYear, block.idx);
                          onSelectDay(null);
                          setPickerOpen(false);
                        }}
                        aria-current={isCurrent ? 'date' : undefined}
                        className={cn(
                          'rounded-xl border p-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring space-y-1',
                          isCurrent
                            ? 'border-primary bg-primary/10'
                            : 'border-border/50 bg-background/50 hover:border-primary/50 hover:bg-secondary/50',
                        )}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className={cn('text-xs font-medium', isCurrent ? 'text-primary' : 'text-foreground')}>
                            {block.label}
                          </span>
                          {block.watches > 0 && (
                            <span className="text-xs tabular-nums text-muted-foreground">
                              {block.watches}
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-7 gap-1" aria-hidden="true">
                          {Array.from({ length: block.leading }, (_, i) => (
                            <span key={`p-${i}`} className="aspect-square w-full" />
                          ))}
                          {block.cells.map((c) => (
                            <span
                              key={c.day}
                              className={cn('aspect-square w-full rounded-[2px]', MINI_LEVEL_STYLES[c.level])}
                            />
                          ))}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </PopoverContent>
            </Popover>
            <p className="text-xs tabular-nums text-muted-foreground">
              {monthStats.activeDays === 0
                ? 'No watches logged this month'
                : `${monthStats.activeDays} active ${monthStats.activeDays === 1 ? 'day' : 'days'} · ${monthStats.watches} ${monthStats.watches === 1 ? 'watch' : 'watches'}${monthStats.minutes > 0 ? ` · ${formatMinutes(monthStats.minutes)}` : ''}`}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {latestDay && !latestDay.startsWith(monthPrefix) && (
              <Button variant="ghost" size="sm" className="min-h-11 text-xs" onClick={jumpToLatest}>
                Latest
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-11 w-11 rounded-full"
              aria-label="Previous month"
              onClick={() => shiftMonth(-1)}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-11 w-11 rounded-full"
              aria-label="Next month"
              onClick={() => shiftMonth(1)}
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>

        {/* Desktop 7-column month grid */}
        <div className="hidden md:block">
          <div className="grid grid-cols-7 gap-2 pb-2">
            {WEEKDAYS.map((day) => (
              <div
                key={day}
                className="px-1 text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground"
              >
                {day}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-2">
            {cells.map((cell) => {
              if (!cell.inMonth) {
                return <div key={cell.iso} className="min-h-[6.5rem] rounded-xl bg-muted/20" aria-hidden="true" />;
              }
              const entry = cell.entry;
              const isToday = cell.iso === todayIso;
              const isSelected = cell.iso === selectedDay;
              const posters = entry ? entry.rows.slice(0, 2) : [];
              const extraCount = entry ? Math.max(0, entry.rows.length - 2) : 0;

              if (!entry) {
                return (
                  <div
                    key={cell.iso}
                    className={cn(
                      'flex min-h-[6.5rem] flex-col justify-between rounded-xl border border-border/40 bg-background/40 p-2',
                      isToday && 'border-primary/60',
                    )}
                  >
                    <span
                      className={cn(
                        'inline-flex h-6 w-6 items-center justify-center rounded-full text-xs tabular-nums text-muted-foreground',
                        isToday && 'bg-primary text-primary-foreground font-medium',
                      )}
                    >
                      {cell.dayNumber}
                    </span>
                  </div>
                );
              }

              const watchCount = entry.rows.reduce((sum, r) => sum + r.records.length, 0);
              const label = `${formatDayHeading(cell.iso)}: ${entry.rows.map((r) => r.title).join(', ')} (${watchCount} ${watchCount === 1 ? 'watch' : 'watches'})`;

              return (
                <button
                  key={cell.iso}
                  type="button"
                  aria-label={label}
                  aria-pressed={isSelected}
                  onClick={() => onSelectDay(isSelected ? null : cell.iso)}
                  className={cn(
                    'flex min-h-[6.5rem] flex-col justify-between rounded-xl border p-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    isSelected
                      ? 'border-primary bg-primary/10'
                      : 'border-border/70 bg-secondary/35 hover:border-primary/50 hover:bg-secondary/60',
                  )}
                >
                  <div className="flex w-full items-center justify-between gap-1">
                    <span
                      className={cn(
                        'inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium tabular-nums',
                        isToday
                          ? 'bg-primary text-primary-foreground'
                          : isSelected
                            ? 'bg-foreground text-background'
                            : 'text-foreground',
                      )}
                    >
                      {cell.dayNumber}
                    </span>
                    {entry.minutes > 0 && (
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {formatMinutes(entry.minutes)}
                      </span>
                    )}
                  </div>

                  <div className="flex items-end gap-1 pt-2">
                    {posters.map((row) => (
                      <MiniPoster key={row.key} row={row} />
                    ))}
                    {extraCount > 0 && (
                      <span className="inline-flex min-h-5 items-center rounded bg-muted px-2 text-xs font-medium tabular-nums text-foreground">
                        +{extraCount}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Mobile month agenda */}
        <div className="md:hidden">
          {monthDays.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Nothing logged in {monthLabel}.
            </p>
          ) : (
            <DiaryList diary={{ days: monthDays, dated: monthStats.watches, undated: 0 }} onSetDate={onSetDate} releaseDateFor={releaseDateFor} />
          )}
        </div>
      </section>

      {/* Desktop selected-day detail panel (only shown when a day is picked to keep the view calm) */}
      {selectedEntry && (
        <div className="hidden md:block">
          <section
            aria-label={`Watches on ${formatDayHeading(selectedEntry.day)}`}
            className="rounded-2xl border border-border/60 bg-card p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">
                {formatDayHeading(selectedEntry.day)}
              </span>
              <Button variant="ghost" size="sm" className="min-h-9 text-xs" onClick={() => onSelectDay(null)}>
                Close
              </Button>
            </div>
            <DiaryList
              diary={{
                days: [selectedEntry],
                dated: selectedEntry.rows.reduce((sum, r) => sum + r.records.length, 0),
                undated: 0,
              }}
              onSetDate={onSetDate}
              releaseDateFor={releaseDateFor}
            />
          </section>
        </div>
      )}

      {undated > 0 && (
        <p className="text-xs text-muted-foreground">
          {undated} watched with no date — not shown here
        </p>
      )}
    </div>
  );
}
