import { formatMonthYear } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { formatWholeGBP } from '../../utils/calculations';
import { axisMoney } from '../income/overview-model';
import { CARD } from '../ui';
import { axisStep, yearTotal, type AheadMonth } from './bills-model';

const day = (m: AheadMonth) => new Date(m.year, m.month - 1, 1);
const short = new Intl.DateTimeFormat('en-GB', { month: 'short' });
const fill = (m: AheadMonth) => (m.extras.length ? 'bg-chart-4' : 'bg-chart-2');
const more = (m: AheadMonth) => (m.extras.length > 1 ? `+${m.extras.length - 1} more` : null);

/** Its heading, for what leads here. */
export const BILLS_AHEAD = 'bills-ahead';

/** What each of the next twelve months costs in bills, and which bills make the dearer ones. */
export function BillsMonths({ months, formatGBP }: { months: AheadMonth[]; formatGBP: (n: number) => string }) {
  const step = axisStep(Math.max(...months.map(m => m.total)));
  const top = step * 4;
  const height = (m: AheadMonth) => `${(Math.max(0, m.total) / top) * 100}%`;
  return (
    <section aria-label="Which months cost more" className={cn(CARD, 'flex min-w-0 flex-col gap-4 p-4 sm:p-6 [container-type:inline-size]')}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={BILLS_AHEAD} tabIndex={-1} className="text-base font-bold outline-none">{months[0].month === 1 ? `Which months of ${months[0].year} cost more` : 'Which months ahead cost more'}</h2>
        <span className="text-sm tabular-nums text-muted-foreground">{formatGBP(yearTotal(months))} in the year</span>
      </div>

      <div aria-hidden="true" className="hidden gap-2 pt-12 [@container(min-width:48rem)]:flex">
        <div className="relative h-56 w-12 shrink-0 text-xs tabular-nums text-muted-foreground">
          {[0, 1, 2, 3, 4].map(i => (
            <span key={i} className="absolute right-0 translate-y-1/2" style={{ bottom: `${i * 25}%` }}>{axisMoney(step * i)}</span>
          ))}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="relative h-56">
            {[0, 1, 2, 3, 4].map(i => (
              <div key={i} className="absolute inset-x-0 border-t border-border" style={{ bottom: `${i * 25}%` }} />
            ))}
            <div className="relative flex h-full items-stretch">
              {months.map(m => (
                <div key={m.month} className="relative min-w-0 flex-1">
                  <div className={cn('absolute inset-x-2 bottom-0 rounded-t-sm', fill(m))} style={{ height: height(m) }} />
                  <div className="absolute inset-x-0 flex flex-col items-center pb-1 text-xs tabular-nums" style={{ bottom: height(m) }}>
                    {m.extras.length ? (
                      <>
                        <b>{m.extraTotal < 0 ? '−' : '+'}{formatWholeGBP(Math.abs(m.extraTotal))}</b>
                        <span className="max-w-full truncate text-muted-foreground" title={m.extras.map(e => e.name).join(', ')}>{m.extras[0].name}</span>
                        {more(m) && <span className="text-muted-foreground">{more(m)}</span>}
                      </>
                    ) : (
                      <span className="text-muted-foreground">{formatWholeGBP(m.total)}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="flex text-xs text-muted-foreground">
            {months.map(m => <span key={m.month} className="min-w-0 flex-1 text-center">{short.format(day(m))}</span>)}
          </div>
        </div>
      </div>

      {/* The list is what a narrow screen shows, and what a screen reader gets in place of the bars. */}
      <ul className="text-sm [@container(min-width:48rem)]:sr-only">
        {months.map(m => (
          <li key={m.month} className="flex items-center gap-3 border-t border-border py-2">
            <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-sm', fill(m))} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span>{formatMonthYear(day(m))}</span>
              {m.extras.length > 0 && (
                <span className="truncate text-xs text-muted-foreground">{m.extras[0].name}{more(m) ? ` ${more(m)}` : ''}</span>
              )}
            </span>
            <span className="shrink-0 font-bold tabular-nums">{formatGBP(m.total)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
