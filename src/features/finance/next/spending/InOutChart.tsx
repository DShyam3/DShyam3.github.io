import { useCallback } from 'react';
import { formatGBP, formatWholeGBP } from '@/features/finance/utils/calculations';
import { cn } from '@/lib/utils';
import { MONTH_NAMES } from '../../finance-defaults';
import { axisMoney } from '../income/overview-model';
import { CARD } from '../ui';
import { axisTicks, type ChartColumn, type MonthCause } from './cash-flow-model';

/** Its heading, for what leads here. */
export const IN_OUT = 'in-and-out';

const SIDES = [
  { side: 'in', label: 'In', fill: 'bg-chart-2', pick: (c: ChartColumn) => c.income },
  { side: 'out', label: 'Out', fill: 'bg-chart-4', pick: (c: ChartColumn) => c.spend },
] as const;

const signed = (n: number) => `${n > 0 ? '+' : ''}${formatWholeGBP(n)}`;
const tone = (n: number) => (n > 0 ? 'text-positive' : n < 0 ? 'text-destructive' : 'text-muted-foreground');

/** A pair of bars for each month (or year), with what was kept under it. */
export function InOutChart({ columns, causes }: { columns: readonly ChartColumn[]; causes: readonly MonthCause[] }) {
  const ticks = axisTicks(Math.max(...columns.map(c => Math.max(c.income, c.spend))));
  const top = ticks[ticks.length - 1] || 1;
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
    <section aria-label="In, out and kept" className={cn(CARD, 'flex min-w-0 flex-col gap-4 p-4 sm:p-6')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={IN_OUT} tabIndex={-1} className="text-base font-bold outline-none">In, out and kept</h2>
        <div className="flex gap-4 text-xs text-muted-foreground" aria-hidden="true">
          {SIDES.map(s => (
            <span key={s.side} className="flex items-center gap-2"><span className={cn('size-3 rounded-sm', s.fill)} />{s.label}</span>
          ))}
        </div>
      </div>

      <div
        ref={openAtLatest}
        role="img"
        tabIndex={0}
        aria-label={`Money in and out by ${period}. The same figures are in the table that follows.`}
        className="min-w-0 overflow-x-auto rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {/* Headroom above the top gridline for the cause labels. */}
        <div className="flex gap-2 pt-10" style={{ minWidth: `${columns.length * 4 + 3}rem` }}>
          <div className="sticky left-0 z-10 h-60 w-10 shrink-0 bg-card shadow-[0_-2px_0_hsl(var(--card))]">
            {ticks.map(t => (
              <span key={t} className="absolute right-0 translate-y-1/2 text-xs tabular-nums text-muted-foreground" style={{ bottom: `${(t / top) * 100}%` }}>{axisMoney(t)}</span>
            ))}
          </div>
          <div className="relative min-w-0 flex-1">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-60">
              {ticks.map(t => <div key={t} className="absolute inset-x-0 border-t border-border" style={{ bottom: `${(t / top) * 100}%` }} />)}
            </div>
            <div className="relative flex">
              {columns.map(c => {
                const labels = causes.filter(x => x.key === c.key);
                const under = Math.max(...SIDES.filter(s => labels.some(x => x.side === s.side)).map(s => s.pick(c)), 0);
                return (
                  <div key={c.key} className="flex min-w-0 flex-1 basis-0 flex-col items-center">
                    <div className="relative flex h-60 w-full items-end justify-center gap-px px-1">
                      {SIDES.map(s => (
                        <div
                          key={s.side}
                          title={`${nameOf(c)} ${s.label.toLowerCase()} ${formatGBP(s.pick(c))}`}
                          className={cn('max-w-8 flex-1 rounded-t-sm', s.fill)}
                          style={{ height: `${(s.pick(c) / top) * 100}%` }}
                        />
                      ))}
                      {labels.length > 0 && (
                        // Over its own bar; two in one month are stacked in the middle so they cannot collide.
                        <div
                          className={cn(
                            'absolute flex w-20 -translate-x-1/2 flex-col items-center text-xs leading-tight',
                            labels.length > 1 ? 'left-1/2' : labels[0].side === 'in' ? 'left-1/3' : 'left-2/3',
                          )}
                          style={{ bottom: `calc(${(under / top) * 100}% + 4px)` }}
                        >
                          {labels.map(x => (
                            <span key={x.side} className="flex max-w-full flex-col items-center rounded bg-card/90 px-1" title={`${x.name}: ${formatGBP(x.excess)} more than usual`}>
                              <span className="max-w-full truncate">{x.name}</span>
                              <b className="tabular-nums">{formatWholeGBP(x.excess)}</b>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <span className="pt-1 text-xs text-muted-foreground">{nameOf(c)}</span>
                    {c.soFar && <span className="text-xs text-muted-foreground">so far</span>}
                    <b className={cn('text-xs tabular-nums', tone(c.net))}>{signed(c.net)}</b>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* The box, not the table: a table ignores the width that hides it and widens the page. */}
      <div className="sr-only">
      <table>
        <caption>In, out and kept by {period}</caption>
        <thead>
          <tr><th scope="col">{period === 'year' ? 'Year' : 'Month'}</th><th scope="col">In</th><th scope="col">Out</th><th scope="col">Kept</th><th scope="col">Stood out</th></tr>
        </thead>
        <tbody>
          {columns.map(c => (
            <tr key={c.key}>
              <th scope="row">{nameOf(c)}{c.soFar ? ' so far' : ''}</th>
              <td>{formatGBP(c.income)}</td>
              <td>{formatGBP(c.spend)}</td>
              <td>{formatGBP(c.net)}</td>
              <td>{causes.filter(x => x.key === c.key).map(x => `${x.name} ${formatGBP(x.excess)}`).join(', ')}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>

      <p className="text-xs text-muted-foreground">The figure under each {period} is what you kept.</p>
    </section>
  );
}
