import { useId, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { creditUse } from '@/lib/finance';
import type { CashFlowMonth } from '@/lib/finance/cash-flow';
import { cn } from '@/lib/utils';
import { useFinanceData } from '../../FinanceDataContext';
import { MONTH_NAMES } from '../../finance-defaults';
import { pathForTab } from '../../surfaces';
import { formatGBP, formatWholeGBP } from '../../utils/calculations';
import { axisMoney, percentOf } from '../income/overview-model';
import { useAnswerTransfer, type ReviewLists } from '../spending/useReviewLists';
import { CARD, FIGURE, Label, LINK } from '../ui';
import { dayLabel, keptTicks, signedGBP } from './today-model';

const BOX = cn(CARD, 'flex min-w-0 flex-col p-5');
const TICKS = 45;

/** A budget as a ring of ticks, filled as it is spent. */
export function LeftToSpend({ left, spent, budget, detail }: { left: number; spent: number; budget: number; detail: string }) {
  const used = percentOf(spent, budget) ?? 0;
  const over = left < 0;
  const figure = signedGBP(left);
  return (
    <section aria-labelledby="left-to-spend" className={cn(BOX, 'gap-2')}>
      <h2 id="left-to-spend" className="text-center text-base font-bold">Left to spend</h2>
      <div className="relative mx-auto w-full max-w-56">
        <svg viewBox="0 0 200 164" className="block w-full" aria-hidden="true">
          {Array.from({ length: TICKS }, (_, i) => {
            const angle = ((-225 + (i * 270) / (TICKS - 1)) * Math.PI) / 180;
            const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
            const filled = i < (used / 100) * TICKS;
            return (
              <line
                key={i}
                x1={100 + 76 * cos} y1={94 + 76 * sin} x2={100 + 90 * cos} y2={94 + 90 * sin}
                strokeWidth={2.4} strokeLinecap="round"
                className={!filled ? 'stroke-input' : over ? 'stroke-destructive' : 'stroke-chart-2'}
              />
            );
          })}
        </svg>
        <div className="absolute inset-x-[14%] top-[57%] flex -translate-y-1/2 flex-col items-center gap-1 text-center">
          <span className={cn(FIGURE, figure.length > 9 ? 'text-xl' : 'text-3xl', over && 'text-destructive')}>{figure}</span>
          <span className="text-xs text-muted-foreground">{detail}</span>
        </div>
      </div>
      <p className="text-balance text-center text-sm text-muted-foreground">{formatGBP(spent)} spent, {used}% of {formatWholeGBP(budget)}</p>
    </section>
  );
}

/** One small fact and what sits behind it. */
export function Fact({ label, value, children }: { label: string; value?: string; children: ReactNode }) {
  return (
    <section aria-label={label} className={cn(BOX, 'gap-1')}>
      <Label>{label}</Label>
      {value && <span className={cn(FIGURE, 'text-2xl')}>{value}</span>}
      <p className="text-sm text-muted-foreground">{children}</p>
    </section>
  );
}

/** What was kept in each full month. Pressing a month reads it out, with what came in and went out. */
export function Kept({ months, notReady }: { months: CashFlowMonth[]; notReady: string | null }) {
  const [picked, setPicked] = useState<string | null>(null);
  const month = months.find(m => m.key === picked) ?? months[months.length - 1];
  const ticks = keptTicks(months.map(m => m.net));
  if (notReady || !month || ticks.length === 0) {
    return <Fact label="Kept each month">{notReady ?? 'Your first full month of payments shows here.'}</Fact>;
  }
  const [low, high] = [ticks[0], ticks[ticks.length - 1]];
  const at = (value: number) => ((value - low) / (high - low)) * 100;
  const share = percentOf(Math.abs(month.net), month.income);
  const lost = month.net < 0;

  return (
    <section aria-label="Kept each month" className={cn(BOX, 'gap-3')}>
      <div aria-live="polite" className="flex flex-col gap-1">
        <Label>{`${lost ? 'Overspent' : 'Kept'} in ${MONTH_NAMES[month.month]}`}</Label>
        <span className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className={cn(FIGURE, 'text-2xl', lost && 'text-destructive')}>{formatGBP(Math.abs(month.net))}</span>
          {share !== null && <span className="text-sm text-muted-foreground">{share}% of money in</span>}
        </span>
        <span className="text-sm text-muted-foreground">{formatWholeGBP(month.income)} in, {formatWholeGBP(month.spend)} out</span>
      </div>
      {/* Room for the top and bottom axis figures, which sit half outside the plot. */}
      <div className="flex gap-2 py-2">
        <div aria-hidden="true" className="relative h-32 w-10 shrink-0 text-xs tabular-nums text-muted-foreground">
          {ticks.map(t => <span key={t} className="absolute right-0 translate-y-1/2" style={{ bottom: `${at(t)}%` }}>{t < 0 && '−'}{axisMoney(Math.abs(t))}</span>)}
        </div>
        <div role="group" aria-label="Month" className="relative flex h-32 min-w-0 flex-1">
          {ticks.map(t => <span key={t} aria-hidden="true" className={cn('absolute inset-x-0 border-t', t === 0 ? 'border-input' : 'border-border')} style={{ bottom: `${at(t)}%` }} />)}
          {months.map(m => {
            const on = m === month;
            const name = MONTH_NAMES[m.month];
            const under = m.net < 0;
            return (
              <button
                key={m.key}
                type="button"
                aria-pressed={on}
                aria-label={`${name}: ${under ? 'overspent' : 'kept'} ${formatGBP(Math.abs(m.net))}`}
                onClick={() => setPicked(m.key)}
                className="group relative h-full !min-w-0 flex-1 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span
                  className={cn(
                    'absolute inset-x-[14%] transition-colors duration-150',
                    under ? 'rounded-b-md' : 'rounded-t-md',
                    on ? (under ? 'bg-destructive' : 'bg-chart-2') : 'bg-input [@media(hover:hover)_and_(pointer:fine)]:group-hover:bg-muted-foreground/50',
                  )}
                  style={{ bottom: `${at(Math.min(0, m.net))}%`, height: `${(Math.abs(m.net) / (high - low)) * 100}%` }}
                />
              </button>
            );
          })}
        </div>
      </div>
      <div aria-hidden="true" className="ml-12 flex text-xs text-muted-foreground">
        {months.map(m => <span key={m.key} className={cn('min-w-0 flex-1 text-center', m === month && 'font-bold text-foreground')}>{MONTH_NAMES[m.month].slice(0, 3)}</span>)}
      </div>
      <Link to={pathForTab('cash-flow')} className={cn(LINK, 'self-start')}>Cash flow →</Link>
    </section>
  );
}

/** How much of each card's limit is in use. Nothing at all without a known limit. */
export function CardUse() {
  const { bankAccounts } = useFinanceData();
  const use = creditUse(bankAccounts.filter(a => a.type === 'credit' && !a.closedOn).map(a => ({ id: a.id, name: a.name, balance: a.balance, creditLimit: a.creditLimit ?? null })));
  if (!use) return null;
  const several = use.cards.length > 1;
  return (
    <section aria-label="Card limits" className={cn(BOX, 'gap-3')}>
      <div className="flex flex-col gap-1">
        <Label>{several ? 'Card limits used' : `${use.cards[0].name} used`}</Label>
        <span className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className={cn(FIGURE, 'text-2xl')}>{use.percent}%</span>
          <span className="text-sm text-muted-foreground">{formatGBP(use.owed)} of {formatWholeGBP(use.limit)}</span>
        </span>
      </div>
      {several ? (
        <ul className="flex flex-col gap-3">
          {use.cards.map(card => (
            <li key={card.id} className="flex flex-col gap-2 text-sm">
              <span className="flex justify-between gap-3">
                <span className="min-w-0 truncate">{card.name}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">{formatGBP(card.owed)} · {card.percent}%</span>
              </span>
              <Meter percent={card.percent} />
            </li>
          ))}
        </ul>
      ) : <Meter percent={use.percent} />}
    </section>
  );
}

const Meter = ({ percent }: { percent: number }) => (
  <span aria-hidden="true" className="block h-2 overflow-hidden rounded-full bg-muted">
    <span className={cn('block h-full rounded-full', percent > 100 ? 'bg-destructive' : 'bg-chart-2')} style={{ width: `${Math.min(100, percent)}%` }} />
  </span>
);

/** Possible transfers, one at a time. Gone when there are none, unless the last was just answered here. */
export function TransferCard({ transfers }: { transfers: ReviewLists['transfers'] }) {
  const { mockTransactions, bankAccounts } = useFinanceData();
  const answer = useAnswerTransfer();
  const [busy, setBusy] = useState(false);
  const [answered, setAnswered] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  const row = transfers.rows[0];
  if (!row && !answered) return null;

  const reply = (isTransfer: boolean) => {
    if (busy || !row) return;
    setBusy(true);
    const last = transfers.rows.length === 1;
    void answer(row, isTransfer).then(saved => {
      if (saved) setAnswered(true);
      if (saved && last) heading.current?.focus();
      // The next one takes this one's place under the pointer, so a double press must not answer it too.
    }).finally(() => window.setTimeout(() => setBusy(false), 400));
  };
  const side = (transactionId: string | undefined) => {
    const tx = transactionId ? mockTransactions.find(t => t.id === transactionId) : undefined;
    const account = tx && bankAccounts.find(a => a.id === (tx.bankAccountId || tx.accountId));
    return (
      <div className="flex min-h-11 items-start justify-between gap-3">
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-bold">{tx ? account?.name ?? 'No account' : 'Not an account here'}</span>
          {tx && <span className="truncate text-xs text-muted-foreground">{dayLabel(tx.date.slice(0, 10))} · {tx.name}</span>}
        </span>
        {tx && <span className={cn('shrink-0 font-bold tabular-nums', tx.amount < 0 && 'text-positive')}>{signedGBP(-tx.amount, true)}</span>}
      </div>
    );
  };

  return (
    <section aria-labelledby={id} className={cn(BOX, '-order-1 gap-3')}>
      <div className="flex items-center justify-between gap-3">
        <h2 id={id} ref={heading} tabIndex={-1} className="text-base font-bold outline-none">{row ? 'Is this a transfer?' : 'Transfers all checked'}</h2>
        {row && transfers.rows.length > 1 && <span className="text-sm text-muted-foreground">{transfers.rows.length} to check</span>}
      </div>
      {row ? (
        <>
          <div aria-live="polite" className="relative flex flex-col gap-3 pl-7 text-sm">
            <span aria-hidden="true" className="absolute bottom-9 left-1 top-2 flex w-2 flex-col items-center">
              <span className="size-2 shrink-0 rounded-full ring-2 ring-foreground" />
              <span className="my-1 w-0.5 flex-1 bg-input" />
              <span className="size-2 shrink-0 rounded-full bg-foreground ring-2 ring-foreground" />
            </span>
            {side(row.outId)}
            {side(row.inId)}
          </div>
          <p className="text-xs text-muted-foreground">{row.why}</p>
          <div className="grid grid-cols-2 gap-2">
            {/* Not `disabled`: that would drop keyboard focus on every save. */}
            <Button type="button" variant="secondary" aria-disabled={busy} className="aria-disabled:opacity-50" onClick={() => reply(false)}>Not one</Button>
            <Button type="button" aria-disabled={busy} className="aria-disabled:opacity-50" onClick={() => reply(true)}>Confirm</Button>
          </div>
        </>
      ) : <Link to={`${pathForTab('review')}?show=transfers`} className={cn(LINK, 'self-start')}>Check or undo them →</Link>}
    </section>
  );
}
