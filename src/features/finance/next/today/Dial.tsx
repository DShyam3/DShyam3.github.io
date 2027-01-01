import type { ReactNode } from 'react';
import { dialMarks } from '@/lib/finance/month-money';
import type { SafeToSpendUntilPayday } from '@/lib/finance/pacing';
import { cn } from '@/lib/utils';
import { CREDIT_PATH } from '../../surfaces';
import { formatGBP } from '../../utils/calculations';
import { useThings } from '../links/context';
import { FOCUS, PRESS } from '../links/pieces';
import { money } from '../links/things';
import { CARD, FIGURE, Leading, Press } from '../ui';
import { untilLabel } from './today-model';

const TICKS = 45;
const LINE = 'flex min-h-11 w-full items-center justify-between gap-3 px-2';

/** What the current accounts hold as a ring, shared between what is needed before payday and what is left. Pressing it opens the sums, and a line under it what the line is made of. */
export function Dial({ safe, why, today, children }: {
  safe: SafeToSpendUntilPayday | null;
  why: string | null;
  today: string;
  /** Under the sums, whether or not there are any. */
  children?: ReactNode;
}) {
  const { openThing } = useThings();
  if (!safe) {
    return (
      <section aria-label="Safe to spend" className={cn(CARD, 'flex flex-col gap-1 p-4 sm:p-6')}>
        <h2 className="text-base font-bold">Safe to spend</h2>
        <p className="text-sm text-muted-foreground">{why}</p>
        {children}
      </section>
    );
  }
  const short = safe.safeToSpend < 0;
  const marks = dialMarks({ held: safe.startBalance, bills: safe.billsBeforePayday, cards: safe.cardDebtCounted }, TICKS);
  const figure = money(Math.abs(safe.safeToSpend));
  const until = untilLabel(safe.until, today);
  const sums = () => openThing('safe:now');
  const parts = [
    { key: 'bills', label: `Bills until ${until}`, amount: safe.billsBeforePayday, marks: marks.bills, line: 'stroke-muted-foreground/45', dot: 'bg-muted-foreground/45', onOpen: sums },
    { key: 'cards', label: 'Owed on cards', amount: safe.cardDebtCounted, marks: marks.cards, line: 'stroke-chart-5', dot: 'bg-chart-5', to: CREDIT_PATH, onOpen: undefined },
    { key: 'left', onOpen: sums, label: 'Yours to spend', amount: safe.safeToSpend, marks: marks.left, line: 'stroke-positive', dot: 'bg-positive' },
    { key: 'short', onOpen: sums, label: 'Still to find', amount: -safe.safeToSpend, marks: marks.short, line: 'stroke-destructive', dot: 'bg-destructive' },
  ].filter(part => part.amount > 0);
  const lines = parts.flatMap(part => Array.from({ length: part.marks }, () => part.line));
  return (
    <section aria-label="Safe to spend" className={cn(CARD, 'flex w-full flex-1 flex-col justify-between gap-2 p-4 sm:p-6')}>
    <button type="button" onClick={sums} className={cn('flex w-full flex-1 flex-col justify-between gap-4 rounded-xl text-left', FOCUS)}>
      <span className="readout-label text-foreground">{short ? 'Short' : 'Safe to spend'} until {until}</span>
      <span className="relative m-auto block w-full max-w-60 [@container(min-width:56rem)]:max-w-72">
        <svg viewBox="0 0 200 162" className="block w-full" aria-hidden="true">
          {Array.from({ length: TICKS }, (_, i) => {
            const angle = ((-225 + (i * 270) / (TICKS - 1)) * Math.PI) / 180;
            const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
            return (
              <line
                key={i}
                x1={100 + 76 * cos} y1={94 + 76 * sin} x2={100 + 90 * cos} y2={94 + 90 * sin}
                strokeWidth={2.4} strokeLinecap="round"
                className={lines[i] ?? 'stroke-input'}
              />
            );
          })}
        </svg>
        <span className="absolute inset-x-[12%] top-[57%] flex -translate-y-1/2 flex-col items-center gap-1 text-center">
          <span className={cn(FIGURE, figure.length > 8 ? 'text-2xl' : 'text-4xl', short && 'text-destructive')}>{figure}</span>
          <span className="text-sm text-muted-foreground">{short ? 'more than' : 'left of'} {money(safe.startBalance)}</span>
        </span>
      </span>
    </button>
      <ul className="-mx-2 flex flex-col text-sm">
        {parts.map(part => (
          <li key={part.key}><Press to={part.to} onOpen={part.onOpen} className={cn(LINE, 'rounded-xl', PRESS)}>
            <span className="flex min-w-0 items-center gap-2 text-muted-foreground"><span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', part.dot)} />{part.label}{part.to && <Leading />}</span>
            <span className={cn('shrink-0 text-right tabular-nums', part.key === 'left' && 'font-bold')}>
              {formatGBP(part.amount)}
              {part.key === 'left' && safe.perDay !== null && <span className="block text-xs font-normal text-muted-foreground">{formatGBP(safe.perDay)} a day</span>}
            </span>
          </Press></li>
        ))}
      </ul>
      {children}
    </section>
  );
}
