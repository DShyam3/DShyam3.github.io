import { useMemo, useState, type PointerEvent, type ReactNode } from 'react';
import { InfoTip } from '@/components/ui/info-tip';
import { canonicalMerchantName } from '@/lib/finance';
import { epochDay, isoOfEpochDay } from '@/lib/finance/dates';
import {
  computeSpendPacing, inferPaydayFromRecords, largestPayment,
  type SafeToSpendUntilPayday, type SpendCycleMode,
} from '@/lib/finance/pacing';
import { formatDayMonth } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { useFinanceData } from '../../FinanceDataContext';
import { useFinanceTotals } from '../../useFinanceTotals';
import { useEverydayLedger } from '../../useSpendingLedger';
import { formatGBP, formatWholeGBP } from '../../utils/calculations';
import { axisMoney, moneyTicks } from '../income/overview-model';
import { CARD, Seg } from '../ui';
import { dayLabel, signedGBP, untilLabel } from './today-model';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** What is free to spend before pay lands, and how this cycle's spending compares with the usual one. */
export function SafeToSpend({ safe, unavailable, today }: {
  safe: SafeToSpendUntilPayday | null;
  /** Why there is no figure, when `safe` is null. */
  unavailable: string;
  today: string;
}) {
  const { mockTransactions, spendingLedger, payslips, settings, unloaded } = useFinanceData();
  const everydayLedger = useEverydayLedger();
  const { spendingBudget } = useFinanceTotals();
  const [mode, setMode] = useState<SpendCycleMode>('payday');

  // The payday set in Your setup is the one the forecast uses, so it sets the cycle too; payslips only fill in when none is set.
  const payDay = useMemo(
    () => ((settings.paydaySchedule ?? 'monthly_date') === 'monthly_date' && settings.payDayOfMonth
      ? settings.payDayOfMonth
      : inferPaydayFromRecords({ payslips, transactions: spendingLedger, fallbackPayDay: settings.payDayOfMonth ?? null }).dayOfMonth),
    [payslips, spendingLedger, settings.paydaySchedule, settings.payDayOfMonth],
  );
  const recordsStart = useMemo(
    () => mockTransactions.reduce<string | undefined>((min, tx) => (min === undefined || tx.date < min ? tx.date : min), undefined),
    [mockTransactions],
  );
  const pacing = useMemo(
    () => computeSpendPacing({
      transactions: everydayLedger,
      today,
      cycleMode: payDay === null ? 'calendar' : mode,
      payDayOfMonth: payDay,
      monthlyBudget: spendingBudget > 0 ? spendingBudget : null,
      recordsStart,
    }),
    [everydayLedger, today, mode, payDay, spendingBudget, recordsStart],
  );
  const biggest = useMemo(() => largestPayment(everydayLedger, pacing.cycleStart, today), [everydayLedger, pacing.cycleStart, today]);

  const until = safe ? untilLabel(safe.until, today) : null;
  const cycle = pacing.cycleMode === 'payday' ? 'this pay cycle' : 'this month';
  const usual = pacing.deltaVsHistorical !== null;
  const delta = pacing.deltaVsHistorical ?? pacing.deltaVsBudget;
  const leftOut = safe ? [
    safe.overdueCount > 0 && `${plural(safe.overdueCount, 'late bill', 'late bills')} (${formatGBP(safe.overdueTotal)})`,
    safe.unplacedCount > 0 && `${plural(safe.unplacedCount, 'bill', 'bills')} with no date or amount`,
    safe.excludedCount > 0 && `${safe.excludedCount} paid from other accounts`,
  ].filter(Boolean) : [];

  return (
    <section aria-label="Safe to spend" className={cn(CARD, 'flex min-w-0 flex-[999_1_480px] flex-col gap-4 p-4 sm:p-6 [container-type:inline-size]')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-base font-bold">
          Safe to spend{until && ` until ${until}`}
          <InfoTip title="Safe to spend">
            <p>What your current accounts hold today, less the bills due before you are next paid and what your credit cards owe. Day-to-day spending still to come is not taken off.</p>
            <p>A bill marked as paying off a card is counted once: its amount comes off what that card owes.</p>
          </InfoTip>
        </h2>
        {payDay !== null && (
          <div role="group" aria-label="Chart period" className="flex shrink-0 rounded-xl bg-muted p-1">
            <Seg on={mode === 'payday'} onClick={() => setMode('payday')}>Pay cycle</Seg>
            <Seg on={mode === 'calendar'} onClick={() => setMode('calendar')}>Month</Seg>
          </div>
        )}
      </div>

      <div className="grid gap-6 [@container(min-width:36rem)]:grid-cols-[minmax(13rem,2fr)_minmax(0,3fr)]">
        <div className="flex min-w-0 flex-col gap-3">
          <span className={cn('break-words text-4xl font-bold tracking-tight', safe && safe.safeToSpend < 0 && 'text-destructive')}>
            {safe ? signedGBP(safe.safeToSpend) : '–'}
          </span>
          {safe ? (
            <dl className="text-sm">
              <Line label="Current accounts" value={signedGBP(safe.startBalance)} />
              <Line label={`Bills before ${until}`} value={signedGBP(-safe.billsBeforePayday)} />
              <Line
                label="Owed on cards"
                note={safe.cardDebtInBills > 0 ? `${formatGBP(safe.cardDebtInBills)} more is in the bills` : undefined}
                value={signedGBP(-safe.cardDebtCounted)}
              />
              {safe.perDay !== null && <Line label={`A day until ${until}`} value={formatGBP(safe.perDay)} strong />}
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">{unavailable}</p>
          )}
          {leftOut.length > 0 && <p className="text-xs text-muted-foreground">Not counted: {leftOut.join(', ')}.</p>}
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          {unloaded.includes('transactions') ? (
            <p className="text-sm text-muted-foreground">Payments did not load, so there is no spending to show.</p>
          ) : (
            <>
              <p className="text-sm font-bold">
                Spent {cycle}: {formatWholeGBP(pacing.actualToDate)}
                {delta !== null && Math.abs(delta) >= 0.5 && `, ${formatWholeGBP(Math.abs(delta))} ${delta < 0 ? 'under' : 'over'} your ${usual ? 'usual pace' : 'budget pace'}`}
              </p>
              <SpendChart
                days={pacing.series.map(p => ({ actual: p.actual, pace: usual ? p.historicalPace : p.budgetPace }))}
                start={pacing.cycleStart}
                todayIndex={pacing.currentDayIndex - 1}
                paceName={usual ? 'usual pace' : 'budget pace'}
                biggest={biggest && { name: canonicalMerchantName(biggest.merchant || biggest.name), amount: biggest.amount, date: biggest.date.slice(0, 10) }}
              />
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function Line({ label, value, note, strong }: { label: string; value: string; note?: string; strong?: boolean }) {
  return (
    <div className={cn('flex items-baseline justify-between gap-3 border-b border-border py-3 last:border-b-0', strong && 'font-bold')}>
      <dt className={cn('min-w-0', !strong && 'text-muted-foreground')}>
        {label}
        {note && <span className="block text-xs">{note}</span>}
      </dt>
      <dd className="shrink-0 font-bold tabular-nums">{value}</dd>
    </div>
  );
}

/** Spending added up day by day, drawn as steps, over the dashed pace of earlier cycles. */
function SpendChart({ days, start, todayIndex, paceName, biggest }: {
  days: { actual: number | null; pace: number | null }[];
  start: string;
  todayIndex: number;
  paceName: string;
  biggest: { name: string; amount: number; date: string } | null;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const last = Math.max(1, days.length - 1);
  const ticks = moneyTicks(Math.max(0, ...days.map(d => Math.max(d.actual ?? 0, d.pace ?? 0))));
  const top = ticks[ticks.length - 1];
  if (!top) return <p className="text-sm text-muted-foreground">Nothing spent yet, and no earlier months to compare with.</p>;

  const startDay = epochDay(start) ?? 0;
  const dateOf = (i: number) => isoOfEpochDay(startDay + i);
  const pct = (i: number) => (i / last) * 100;
  const y = (v: number) => 100 - (v / top) * 100;
  const line = days.slice(0, todayIndex + 1).map((d, i) => `${i ? `H${pct(i) * 10}` : 'M0 100'}V${y(d.actual ?? 0)}`).join('');
  const hasPace = days.some(d => d.pace !== null);
  const pace = days.map((d, i) => `${i ? 'L' : 'M'}${pct(i) * 10} ${y(d.pace ?? 0)}`).join('');

  const spent = days[todayIndex]?.actual ?? 0;
  const paceNow = days[todayIndex]?.pace ?? 0;
  const paceEnd = days[last]?.pace ?? 0;
  // The total goes on the side of its point away from the pace line.
  const under = spent <= paceNow;
  const bigIndex = biggest ? (epochDay(biggest.date) ?? 0) - startDay : -1;
  const bigTop = days[bigIndex]?.actual ?? 0;
  // Named on the chart when it is a visible step with room beside it; the line under the chart always names it.
  const showBig = biggest !== null && bigIndex >= 0 && biggest.amount >= top * 0.12 && todayIndex - bigIndex > last * 0.25;
  const firstOfMonth = days.findIndex((_, i) => i > 0 && dateOf(i).endsWith('-01'));
  // A date is dropped when it would run into Today or, for the 1st, into either end, at phone width.
  const dates = [0, firstOfMonth, last].filter((i, n) => i >= 0 && (n !== 1 || (i > last * 0.35 && i < last * 0.65)) && Math.abs(i - todayIndex) > last * 0.25);

  const at = hover === null ? null : days[hover];
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setHover(Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * last));
  };
  const biggestLine = biggest && `Biggest payment: ${biggest.name}, ${formatGBP(biggest.amount)} on ${formatDayMonth(biggest.date)}`;

  return (
    <figure className="m-0 flex min-w-0 flex-col gap-2">
      <div className="flex gap-2">
        <div aria-hidden="true" className="relative h-56 w-10 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
          {ticks.map(t => <span key={t} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(t / top) * 100}%` }}>{axisMoney(t)}</span>)}
        </div>
        <div
          role="img"
          aria-label={`Spending added up from ${formatDayMonth(start)}: ${formatWholeGBP(spent)} by today${hasPace ? `, against ${formatWholeGBP(paceNow)} at your ${paceName}` : ''}.`}
          className="relative h-56 min-w-0 flex-1 touch-pan-y select-none"
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={() => setHover(null)}
        >
          {ticks.map(t => <div key={t} aria-hidden="true" className="absolute inset-x-0 border-t border-dashed border-border" style={{ bottom: `${(t / top) * 100}%` }} />)}
          <svg viewBox="0 0 1000 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
            {hasPace && <path d={pace} fill="none" className="stroke-muted-foreground" strokeWidth={1.5} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />}
            <path d={line} fill="none" className="stroke-positive" strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
          {showBig && biggest && (
            <>
              <Dot x={pct(bigIndex)} y={y(bigTop)} />
              <Tag left={pct(bigIndex)} y={y(bigTop)} above={false}>
                <span className="truncate">{biggest.name}</span> <span className="shrink-0">{formatWholeGBP(biggest.amount)}</span>
              </Tag>
            </>
          )}
          <Dot x={pct(todayIndex)} y={y(spent)} />
          <Tag {...(pct(todayIndex) > 50 ? { right: 100 - pct(todayIndex) } : { left: pct(todayIndex) })} y={y(spent)} above={!under}>{formatWholeGBP(spent)}</Tag>

          {hover !== null && at && (
            <>
              <div className="pointer-events-none absolute inset-y-0 border-l border-foreground/60" style={{ left: `${pct(hover)}%` }} />
              <div
                className="pointer-events-none absolute top-2 z-10 flex flex-col gap-1 whitespace-nowrap rounded-lg border border-border bg-card px-3 py-2 text-xs tabular-nums shadow-sm"
                style={pct(hover) > 55 ? { right: `calc(${100 - pct(hover)}% + 8px)` } : { left: `calc(${pct(hover)}% + 8px)` }}
              >
                <b>{dayLabel(dateOf(hover))}</b>
                {at.actual !== null && <span>Spent {formatGBP(at.actual)}</span>}
                {at.pace !== null && <span className="text-muted-foreground">{paceName === 'usual pace' ? 'Usual' : 'Budget'} {formatGBP(at.pace)}</span>}
              </div>
            </>
          )}
        </div>
        {/* Beside the end of its own line, clear of the spending line whichever is higher. */}
        {hasPace && (
          <div aria-hidden="true" className="relative w-12 shrink-0 text-xs text-muted-foreground">
            <span className="absolute left-0 -translate-y-1/2 leading-tight" style={{ top: `${Math.min(94, Math.max(6, y(paceEnd)))}%` }}>{paceName}</span>
          </div>
        )}
      </div>
      {/* ml-12 = the axis column (w-10) plus its gap, and mr-14 the pace name's, so dates sit under their days. */}
      <div aria-hidden="true" className={cn('relative ml-12 h-4 text-xs text-muted-foreground', hasPace && 'mr-14')}>
        {dates.map(i => (
          <span key={i} className={cn('absolute whitespace-nowrap', i === 0 ? '' : i === last ? '-translate-x-full' : '-translate-x-1/2')} style={{ left: `${pct(i)}%` }}>{formatDayMonth(dateOf(i))}</span>
        ))}
        <b className={cn('absolute text-foreground', todayIndex < last * 0.08 ? '' : todayIndex > last * 0.92 ? '-translate-x-full' : '-translate-x-1/2')} style={{ left: `${pct(todayIndex)}%` }}>Today</b>
      </div>
      {biggestLine && <figcaption className="text-xs text-muted-foreground">{biggestLine}</figcaption>}
    </figure>
  );
}

const Dot = ({ x, y }: { x: number; y: number }) => (
  <span aria-hidden="true" className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-positive ring-2 ring-card" style={{ left: `${x}%`, top: `${y}%` }} />
);

/** A name set against the point it belongs to, just above or just below it. */
function Tag({ left, right, y, above, children }: { left?: number; right?: number; y: number; above: boolean; children: ReactNode }) {
  return (
    <span
      aria-hidden="true"
      className="absolute flex gap-1 whitespace-nowrap px-1 text-xs font-bold tabular-nums"
      style={{
        // Never wider than the chart left beside its point: a long payee name is cut, not its amount.
        ...(right === undefined ? { left: `${left}%`, maxWidth: `${100 - (left ?? 0)}%` } : { right: `${right}%`, maxWidth: `${100 - right}%` }),
        ...(above ? { bottom: `calc(${100 - y}% + 6px)` } : { top: `calc(${y}% + 6px)` }),
      }}
    >
      {children}
    </span>
  );
}
