import { useMemo, useState } from 'react';
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip as RechartsTooltip, XAxis, YAxis } from 'recharts';
import { InfoTip } from '@/components/ui/info-tip';
import { useFinanceData } from '../FinanceDataContext';
import { useFinanceTotals } from '../useFinanceTotals';
import type { BalanceForecastState } from '../useBalanceForecast';
import { formatGBP } from '../utils/calculations';
import { formatDate } from '@/lib/format-date';
import { toISODate } from '@/lib/finance/dates';
import { computeSpendPacing, inferPaydayFromRecords, safeToSpendUntilPayday, type SpendCycleMode } from '@/lib/finance/pacing';
import { cn } from '@/lib/utils';

export function SpendPacingCard({ balance }: { balance: BalanceForecastState }) {
  const { spendingLedger, bankAccounts, payslips, settings } = useFinanceData();
  const { totalBudget } = useFinanceTotals();
  const [cycleMode, setCycleMode] = useState<SpendCycleMode>('payday');

  const today = toISODate(new Date());

  const inferredPayday = useMemo(
    () => inferPaydayFromRecords({
      payslips,
      transactions: spendingLedger,
      fallbackPayDay: settings.payDayOfMonth ?? null,
    }),
    [payslips, spendingLedger, settings.payDayOfMonth],
  );

  // A payday set in Tax & Income is the one the forecast uses, so it sets the cycle too; payslips only fill in when none is set.
  const payDayOfMonth = (settings.paydaySchedule ?? 'monthly_date') === 'monthly_date' && settings.payDayOfMonth
    ? settings.payDayOfMonth
    : inferredPayday.dayOfMonth;
  const hasPayday = payDayOfMonth !== null;

  const pacing = useMemo(
    () => computeSpendPacing({
      transactions: spendingLedger,
      today,
      cycleMode: hasPayday ? cycleMode : 'calendar',
      payDayOfMonth,
      monthlyBudget: totalBudget > 0 ? totalBudget : null,
    }),
    [spendingLedger, today, cycleMode, hasPayday, payDayOfMonth, totalBudget],
  );

  const { forecast, ready } = balance;
  // Until the bills have loaded the forecast would leave them out, so no figure is shown.
  const safeToSpend = useMemo(
    () => (ready ? safeToSpendUntilPayday({ forecast, accounts: bankAccounts, today }) : null),
    [ready, forecast, bankAccounts, today],
  );
  const leftOut = safeToSpend
    ? [
        safeToSpend.overdueCount > 0 && `${safeToSpend.overdueCount} overdue bill${safeToSpend.overdueCount === 1 ? '' : 's'} (${formatGBP(safeToSpend.overdueTotal)})`,
        safeToSpend.unplacedCount > 0 && `${safeToSpend.unplacedCount} bill${safeToSpend.unplacedCount === 1 ? '' : 's'} with no date or amount`,
        safeToSpend.excludedCount > 0 && `${safeToSpend.excludedCount} paid from other accounts`,
      ].filter(Boolean)
    : [];

  const paceDelta = pacing.deltaVsHistorical ?? pacing.deltaVsBudget;
  const paceLabel = pacing.deltaVsHistorical !== null ? 'your usual pace' : 'budget pace';

  return (
    <section
      data-palette="sky"
      aria-label="Safe to spend and cycle pacing"
      className="surface-card rounded-2xl border border-border/40 bg-card/80 p-6 space-y-5"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        {/* Left: One hero figure — Safe to spend until payday */}
        <div className="lg:col-span-5 space-y-3 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-xs font-sans font-medium text-muted-foreground">
              Safe to spend until {safeToSpend?.nextPayday ? `payday (${formatDate(safeToSpend.nextPayday)})` : formatDate(safeToSpend?.until ?? pacing.cycleEnd)}
            </span>
            <InfoTip title="Safe to spend">
              <p>
                The lowest your current accounts reach before payday, after the bills the forecast places before then,
                less what your credit cards owe. An overdraft counts against it; day-to-day spending is not included.
              </p>
              <p>A bill marked as paying off a card is counted once: its amount comes off that card's balance.</p>
            </InfoTip>
          </div>

          <div className={cn(
            'text-3xl sm:text-4xl font-bold font-mono tabular-nums tracking-tight',
            safeToSpend && safeToSpend.safeToSpend < 0 ? 'text-destructive' : 'text-foreground',
          )}>
            {safeToSpend ? formatGBP(safeToSpend.safeToSpend) : '—'}
          </div>

          {safeToSpend && (
            <p className="text-xs font-sans text-muted-foreground leading-relaxed">
              <span className="font-mono text-foreground">{formatGBP(safeToSpend.startBalance)}</span> in current accounts
              {' − '}
              <span className="font-mono text-foreground">{formatGBP(safeToSpend.billsBeforePayday)}</span>{' '}
              bills before payday
              {' − '}
              <span className="font-mono text-foreground">{formatGBP(safeToSpend.cardDebtCounted)}</span> cards
              {safeToSpend.cardDebtInBills > 0 && ` (${formatGBP(safeToSpend.cardDebtInBills)} of card balances already in bills)`}
            </p>
          )}
          {leftOut.length > 0 && (
            <p className="text-xs font-sans text-muted-foreground">Not counted: {leftOut.join(', ')}.</p>
          )}

          <div className="pt-2 border-t border-border/25 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-sans">
            <span className="text-muted-foreground">
              Spent this cycle: <span className="font-mono font-semibold text-foreground tabular-nums">{formatGBP(pacing.actualToDate)}</span>
            </span>
            {paceDelta !== null && (
              <span className={cn('font-medium', paceDelta <= 0 ? 'text-positive' : 'text-destructive')}>
                <span className="font-mono">{formatGBP(Math.abs(paceDelta))}</span> {paceDelta <= 0 ? 'under' : 'over'} {paceLabel}
              </span>
            )}
          </div>
        </div>

        {/* Right: Pacing curve against usual pace */}
        <div className="lg:col-span-7 space-y-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-sans text-muted-foreground">
              <span className="font-mono">{formatDate(pacing.cycleStart)} – {formatDate(pacing.cycleEnd)}</span>
              {' · '}Day {pacing.currentDayIndex} of {pacing.totalDays}
            </p>
            {hasPayday && (
              <div className="inline-flex items-center gap-1 rounded-xl border border-border/40 bg-muted/30 p-1 font-sans text-xs">
                {([
                  ['payday', 'Payday cycle'],
                  ['calendar', 'Calendar month'],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setCycleMode(key)}
                    className={cn(
                      'px-2 py-1 rounded-lg transition-colors whitespace-nowrap',
                      cycleMode === key
                        ? 'bg-card text-foreground font-semibold shadow-sm'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={pacing.series}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border) / 0.3)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} interval={4} />
                <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} width={48} tickFormatter={v => `£${v}`} />
                <RechartsTooltip formatter={(v: number) => formatGBP(v)} />
                {pacing.historicalPaceToDate !== null && (
                  <Line
                    type="monotone"
                    dataKey="historicalPace"
                    name="Usual pace"
                    stroke="hsl(var(--muted-foreground))"
                    strokeDasharray="4 4"
                    dot={false}
                    strokeWidth={1.5}
                  />
                )}
                {pacing.budgetPaceToDate !== null && (
                  <Line
                    type="monotone"
                    dataKey="budgetPace"
                    name="Budget pace"
                    stroke="hsl(var(--chart-2))"
                    strokeDasharray="2 3"
                    dot={false}
                    strokeWidth={1.5}
                  />
                )}
                <Area
                  type="monotone"
                  dataKey="actual"
                  name="This cycle"
                  stroke="hsl(var(--primary))"
                  fill="hsl(var(--primary) / 0.15)"
                  strokeWidth={2}
                  connectNulls={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </section>
  );
}
