import { useCallback } from 'react';
import { CellColumn } from '@/components/ui/cells';
import { formatGBP, formatWholeGBP } from '@/features/finance/utils/calculations';
import { cn } from '@/lib/utils';
import { MONTH_NAMES } from '../../finance-defaults';
import { axisMoney } from '../income/overview-model';
import { FOCUS, lineAt } from '../links/pieces';
import { keptTicks } from '../today/today-model';
import type { ChartColumn, MonthCause } from './cash-flow-model';

export type Side = 'in' | 'out' | 'kept';

const SIDES: Record<Side, { label: string; fill: string; pick: (c: ChartColumn) => number }> = {
  in: { label: 'In', fill: 'bg-chart-1', pick: c => c.income },
  out: { label: 'Out', fill: 'bg-chart-4', pick: c => c.spend },
  kept: { label: 'Kept', fill: 'bg-chart-1', pick: c => c.net },
};

const signed = (n: number) => `${n > 0 ? '+' : ''}${formatWholeGBP(n)}`;

/** What came in, went out or was kept, a column a month (or year), with its amount under it. Pressing a month opens it. */
export function InOutChart({ side, columns, causes, onMonth }: {
  side: Side;
  columns: readonly ChartColumn[];
  causes: readonly MonthCause[];
  onMonth: (month: string) => void;
}) {
  const { label, fill, pick } = SIDES[side];
  // What was spent is read against what came in, so both are on its scale.
  const mark = side === 'out';
  const ticks = keptTicks(columns.flatMap(c => (mark ? [c.spend, c.income] : [pick(c)])));
  const [low, high] = [ticks[0] ?? 0, ticks[ticks.length - 1] || 1];
  const at = (value: number) => ((value - low) / (high - low)) * 100;
  const severalYears = new Set(columns.map(c => c.year)).size > 1;
  const nameOf = (c: ChartColumn) => {
    if (c.month === null) return String(c.year);
    const short = MONTH_NAMES[c.month].slice(0, 3);
    return severalYears ? `${short} ${String(c.year).slice(2)}` : short;
  };
  const period = columns[0]?.month === null ? 'year' : 'month';

  // A phone shows a few months at a time, so it opens on the latest.
  const openAtLatest = useCallback((box: HTMLDivElement | null) => {
    if (box) box.scrollLeft = box.scrollWidth;
  }, []);

  return (
    <div className="flex min-w-0 flex-col gap-2 p-4 sm:p-6">
      {/* `relative` keeps the screen-reader words in this box; loose, they let the whole page scroll sideways. */}
      <div ref={openAtLatest} role="group" aria-label={`${label} by ${period}`} className="relative min-w-0 overflow-x-auto">
        {/* Headroom for the words over a column that stood out. */}
        <div className="flex pt-10" style={{ minWidth: `${columns.length * 4 + 3}rem` }}>
          {/* The full height of the row and its headroom, so what scrolls goes under it. */}
          <div aria-hidden="true" className="sticky left-0 z-20 -mt-10 w-12 shrink-0 bg-card pt-10">
            <span className="relative block h-60">
              {ticks.map(t => (
                <span key={t} className="absolute right-2 translate-y-1/2 text-xs tabular-nums text-muted-foreground" style={{ bottom: `${at(t)}%` }}>{t < 0 && '−'}{axisMoney(Math.abs(t))}</span>
              ))}
            </span>
          </div>
          <div className="flex min-w-0 flex-1">
            {columns.map((c, i) => {
              const value = pick(c);
              const cause = causes.find(x => x.key === c.key && x.side === side);
              const words = (
                <>
                  <span className="relative block h-60 w-full">
                    <span aria-hidden="true" className="absolute inset-x-0 border-t border-input" style={{ bottom: `${at(0)}%` }} />
                    <span className="absolute inset-x-[10%] inset-y-0">
                      <CellColumn
                        key={side} value={value} low={low} high={high} index={i}
                        className={cn('transition-opacity duration-150 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-80', value < 0 ? 'bg-chart-5' : fill)}
                      />
                    </span>
                    {mark && <span aria-hidden="true" className="cells-line absolute inset-x-[4%] border-t-2 border-foreground" style={lineAt(c.income / high)} />}
                    {cause && (
                      <span aria-hidden="true" className="absolute left-1/2 flex max-w-full -translate-x-1/2 flex-col items-center rounded-md bg-ribbon px-1 py-1 text-xs leading-tight text-ribbon-foreground" style={{ bottom: `calc(${at(Math.max(value, mark ? c.income : 0))}% + 4px)` }}>
                        <span className="max-w-full truncate">{cause.name}</span>
                        <b className="tabular-nums">+{formatWholeGBP(cause.excess)}</b>
                      </span>
                    )}
                  </span>
                  <span className="pt-2 text-xs text-muted-foreground">{nameOf(c)}{c.soFar && <span className="sr-only"> so far</span>}</span>
                  <b className={cn('text-xs tabular-nums', side === 'kept' && (value > 0 ? 'text-positive' : value < 0 && 'text-destructive'))}>{side === 'kept' ? signed(value) : formatWholeGBP(value)}</b>
                  {c.soFar && <span aria-hidden="true" className="text-xs text-muted-foreground">so far</span>}
                  {cause && <span className="sr-only">, {cause.name} {formatGBP(cause.excess)} more than usual</span>}
                  {mark && <span className="sr-only">, {formatGBP(c.income)} in</span>}
                </>
              );
              const box = 'group flex min-w-0 flex-1 basis-0 flex-col items-center rounded-lg';
              return c.month === null
                ? <span key={c.key} className={box}>{words}</span>
                : <button key={c.key} type="button" onClick={() => onMonth(c.key)} className={cn(box, FOCUS)}>{words}</button>;
            })}
          </div>
        </div>
      </div>
      {mark && <p className="text-xs text-muted-foreground">The line on each {period} is what came in.</p>}
    </div>
  );
}
