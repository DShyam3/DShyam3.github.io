import { useMemo, useState, type ReactNode } from 'react';
import { formatWholeGBP } from '@/features/finance/utils/calculations';
import { roughStep, studentLoanSteps, type StudentLoanSteps } from '@/lib/finance/student-loan-summary';
import type { StudentLoanSimResult } from '@/lib/finance';
import { formatMonthYear } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { PRESS } from '../links/pieces';
import { Est, Line, LINES, QUIET } from './bits';
import { signed } from './loan-model';

const thousands = (n: number) => (n >= 999.5 ? `£${Math.round(n / 1000)}k` : formatWholeGBP(n));

/** Under this height a column has no room for its own amount, so it sits on top. */
const ROOM_FOR_AMOUNT = 18;

/**
 * What is owed from now to the end, in about six columns with the amount on each.
 * Pressing one says what moved it there since the column before; the first says what `first` holds.
 */
export function WhatYouOwe({ result, from, today, real, onReal, first }: {
  result: StudentLoanSimResult;
  /** YYYY-MM-DD the columns start from. */
  from: string;
  today: string;
  real: boolean;
  onReal: (real: boolean) => void;
  first: ReactNode;
}) {
  const [picked, setPicked] = useState(1);
  const { steps, monthsLeft }: StudentLoanSteps = useMemo(() => {
    const six = studentLoanSteps(result, from, { real });
    // Under five years, six columns would share years.
    return six.monthsLeft < 60 ? studentLoanSteps(result, from, { real, count: 4 }) : six;
  }, [result, from, real]);
  // Ended by the starting date: nothing left to draw.
  if (steps.length < 2) return null;

  const at = Math.min(picked, steps.length - 1);
  const step = steps[at];
  const last = steps.length - 1;
  const rough = at > 0 ? roughStep(steps[at - 1].owed, step) : null;
  const writtenOff = result.outcome === 'written_off';
  const name = (date: string) => (monthsLeft < 60 ? formatMonthYear(date) : date.slice(0, 4));
  const label = (i: number) => (i === 0 && steps[0].date.slice(0, 7) === today.slice(0, 7) ? 'Now' : name(steps[i].date));
  const top = Math.max(...steps.map(s => s.owed), 1);

  return (
    <div className="grid grid-cols-1 min-w-0 gap-4 [@container(min-width:34rem)]:grid-cols-[minmax(0,1fr)_18rem] [@container(min-width:34rem)]:gap-x-6">
      <div className="col-span-full flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className="whitespace-nowrap text-base font-bold">What you owe</h2>
        <button type="button" aria-pressed={real} onClick={() => onReal(!real)} className={cn(QUIET, real ? 'bg-primary text-primary-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-primary/90' : 'bg-muted')}>
          Today&rsquo;s money
        </button>
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        <div role="group" aria-label="What you owe, by year" className="-mx-1 flex [@container(min-width:21rem)]:mx-0 [@container(min-width:21rem)]:gap-2">
          {steps.map((s, i) => {
            const on = i === at;
            const gone = i === last && writtenOff;
            const height = s.owed < 1 ? 0 : Math.max(4, (s.owed / top) * 100);
            const inside = height > ROOM_FOR_AMOUNT;
            return (
              <button
                key={s.date}
                type="button"
                aria-pressed={on}
                aria-label={`${label(i)}: ${formatWholeGBP(s.owed)} ${gone ? 'written off' : 'owed'}`}
                onClick={() => setPicked(i)}
                // Side by side on the narrowest phones, so each is still a fingertip wide; the clear edges keep the bars apart.
                className={cn('flex !min-w-0 flex-1 flex-col items-stretch gap-2 rounded-2xl border-x-2 border-transparent text-xs tabular-nums [@container(min-width:21rem)]:border-x-0', PRESS)}
              >
                <span className="flex h-44 flex-col justify-end overflow-hidden rounded-xl bg-well text-center tracking-tight [@container(min-width:34rem)]:h-56 [@container(min-width:48rem)]:h-72">
                  {!inside && <span className={cn('pb-1', on && 'font-bold')}>{thousands(s.owed)}</span>}
                  <span
                    className={cn(
                      'block overflow-hidden rounded-xl', inside && 'pt-2',
                      on ? 'bg-chart-2 font-bold text-card' : gone ? 'bg-[repeating-linear-gradient(135deg,hsl(var(--foreground)/0.2)_0_4px,hsl(var(--foreground)/0.08)_4px_8px)]' : 'bg-chart-2/30',
                    )}
                    style={{ height: `${height}%` }}
                  >
                    {inside && thousands(s.owed)}
                  </span>
                </span>
                <span className={cn('text-center tracking-tight', on ? 'font-bold' : 'text-muted-foreground')}>{label(i)}</span>
              </button>
            );
          })}
        </div>
        {writtenOff && <p className="m-0 text-xs text-muted-foreground">Striped: written off, not paid.</p>}
      </div>

      <div aria-live="polite" className="min-w-0 self-start rounded-xl bg-well p-4">
        {!rough ? first : (
          <>
            <h3 className="mb-2 text-sm font-bold">{label(at - 1)} to {name(step.date)}<Est /></h3>
            <dl className={LINES}>
              <Line label="You owe" value={formatWholeGBP(rough.start)} />
              {rough.borrowed > 0 && <Line label="You borrow" value={signed(rough.borrowed, formatWholeGBP)} />}
              <Line label={real ? 'Interest − inflation' : 'Interest'} value={signed(rough.interest, formatWholeGBP)} />
              <Line label="You pay" value={signed(-rough.paid, formatWholeGBP)} less />
              <Line sum label={at === last && writtenOff ? 'Written off' : 'Then you owe'} value={formatWholeGBP(rough.owed)} />
            </dl>
          </>
        )}
      </div>
    </div>
  );
}
