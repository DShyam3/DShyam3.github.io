import { useMemo, useState } from 'react';
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip as RechartsTooltip, XAxis, YAxis } from 'recharts';
import { InfoTip } from '@/components/ui/info-tip';
import { useFinanceData } from '../FinanceDataContext';
import { useFinanceTotals } from '../useFinanceTotals';
import { formatGBP } from '../utils/calculations';
import { formatDate } from '@/lib/format-date';
import { toISODate } from '@/lib/finance/dates';
import { computeSafeToSpend, computeSpendPacing, type SpendCycleMode } from '@/lib/finance/pacing';
import { cn } from '@/lib/utils';

export function SpendPacingCard() {
  const { spendingLedger, bankAccounts, settings } = useFinanceData();
  const { totalBudget, unpaidRecurrings } = useFinanceTotals();
  const [cycleMode, setCycleMode] = useState<SpendCycleMode>('payday');

  const today = toISODate(new Date());

  const pacing = useMemo(
    () => computeSpendPacing({
      transactions: spendingLedger,
      today,
      cycleMode,
      payDayOfMonth: settings.payDayOfMonth ?? 25,
      monthlyBudget: totalBudget > 0 ? totalBudget : 1500,
    }),
    [spendingLedger, today, cycleMode, settings.payDayOfMonth, totalBudget],
  );

  const safeToSpend = useMemo(
    () => computeSafeToSpend({ accounts: bankAccounts, unpaidBillsAmount: unpaidRecurrings }),
    [bankAccounts, unpaidRecurrings],
  );

  const paceDelta = pacing.deltaVsHistorical ?? pacing.deltaVsBudget;
  const paceLabel = pacing.deltaVsHistorical !== null ? 'your usual pace' : 'budget pace';

  return (
    <section
      data-palette="sky"
      aria-label="Spend pacing and safe to spend"
      className="surface-card rounded-2xl border border-border/40 bg-card/70 p-6 space-y-5 h-full flex flex-col justify-between"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <h4 className="text-sm font-semibold font-sans text-foreground">
              Spend pacing
            </h4>
            <InfoTip title="Spend pacing & Safe to spend">
              <p>Cumulative spend for the current cycle compared against your historical average curve and budget target.</p>
              <p>Safe to spend subtracts unpaid bills and live credit card balances from checking cash.</p>
            </InfoTip>
          </div>
          <p className="text-xs font-sans text-muted-foreground">
            <span className="font-mono">{formatDate(pacing.cycleStart)} – {formatDate(pacing.cycleEnd)}</span> · Day {pacing.currentDayIndex} of {pacing.totalDays}
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-border/40 bg-muted/30 p-1 font-sans text-xs">
          {([
            ['payday', 'Payday cycle'],
            ['calendar', 'Calendar month'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setCycleMode(key)}
              className={cn(
                'px-2 py-1 rounded-lg transition-colors',
                cycleMode === key
                  ? 'bg-card text-foreground font-semibold shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-border/35 bg-background/45 p-3 space-y-1">
          <div className="text-xs font-sans text-muted-foreground">Safe to spend</div>
          <div className={cn('text-lg font-bold font-mono tabular-nums', safeToSpend.safeToSpend < 0 ? 'text-destructive' : 'text-foreground')}>
            {safeToSpend.safeToSpend < 0 ? `-${formatGBP(Math.abs(safeToSpend.safeToSpend))}` : formatGBP(safeToSpend.safeToSpend)}
          </div>
          <div className="text-xs font-sans text-muted-foreground">
            <span className="font-mono">{formatGBP(safeToSpend.checkingCash)}</span> cash − <span className="font-mono">{formatGBP(safeToSpend.liveCreditCardDebt)}</span> cards − <span className="font-mono">{formatGBP(safeToSpend.unpaidBills)}</span> bills
          </div>
        </div>

        <div className="rounded-xl border border-border/35 bg-background/45 p-3 space-y-1">
          <div className="text-xs font-sans text-muted-foreground">Spent this cycle</div>
          <div className="text-lg font-bold font-mono tabular-nums text-foreground">
            {formatGBP(pacing.actualToDate)}
          </div>
          <div className={cn('text-xs font-sans', paceDelta <= 0 ? 'text-positive' : 'text-destructive')}>
            <span className="font-mono">{formatGBP(Math.abs(paceDelta))}</span> {paceDelta <= 0 ? 'under' : 'over'} {paceLabel}
          </div>
        </div>

        <div className="rounded-xl border border-border/35 bg-background/45 p-3 space-y-1">
          <div className="text-xs font-sans text-muted-foreground">Card float</div>
          <div className="text-lg font-bold font-mono tabular-nums text-foreground">
            {formatGBP(safeToSpend.liveCreditCardDebt)}
          </div>
          <div className={cn('text-xs font-sans', safeToSpend.checkingCash >= safeToSpend.liveCreditCardDebt ? 'text-positive' : 'text-destructive')}>
            {safeToSpend.checkingCash >= safeToSpend.liveCreditCardDebt ? '100% covered by cash' : 'Exceeds checking cash'}
          </div>
        </div>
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
            <Line
              type="monotone"
              dataKey="budgetPace"
              name="Budget pace"
              stroke="hsl(var(--chart-2))"
              strokeDasharray="2 3"
              dot={false}
              strokeWidth={1.5}
            />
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
    </section>
  );
}
