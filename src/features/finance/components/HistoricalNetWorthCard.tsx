import { useMemo, useState } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip as RechartsTooltip, XAxis, YAxis } from 'recharts';
import { InfoTip } from '@/components/ui/info-tip';
import { useFinanceData } from '../FinanceDataContext';
import { formatGBP } from '../utils/calculations';
import { toISODate } from '@/lib/finance/dates';
import { computeUkTaxWrappers, reconstructNetWorthHistory } from '@/lib/finance/net-worth-history';
import { cn } from '@/lib/utils';

export function HistoricalNetWorthCard() {
  const {
    bankAccounts,
    mockTransactions,
    spendingLedger,
    investmentHoldings,
    debts,
    netWorthHistory,
    payslips,
  } = useFinanceData();
  const [includeStudentLoan, setIncludeStudentLoan] = useState(false);

  const today = toISODate(new Date());

  const holdingsValue = useMemo(
    () => investmentHoldings.reduce((sum, h) => sum + (h.currentPriceKnown === false ? 0 : h.shares * h.currentPrice), 0),
    [investmentHoldings],
  );

  const nw = useMemo(
    () => reconstructNetWorthHistory({
      accounts: bankAccounts,
      allTransactions: mockTransactions,
      spendingLedger,
      holdingsValue,
      debts,
      snapshots: netWorthHistory,
      includeStudentLoan,
      today,
    }),
    [bankAccounts, mockTransactions, spendingLedger, holdingsValue, debts, netWorthHistory, includeStudentLoan, today],
  );

  const taxWrappers = useMemo(
    () => computeUkTaxWrappers({
      accounts: bankAccounts,
      allTransactions: mockTransactions,
      payslips,
      today,
    }),
    [bankAccounts, mockTransactions, payslips, today],
  );

  const isaPct = Math.min(100, (taxWrappers.isaUsed / taxWrappers.isaLimit) * 100);
  const pensionPct = Math.min(100, (taxWrappers.pensionUsed / taxWrappers.pensionLimit) * 100);

  return (
    <section
      data-palette="lavender"
      aria-label="Net worth history and UK tax wrappers"
      className="surface-card rounded-2xl border border-border/40 bg-card/70 p-6 space-y-5 h-full flex flex-col justify-between"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider font-mono text-foreground">
              Net worth ({nw.series[0]?.month.slice(0, 4) ?? today.slice(0, 4)}–{today.slice(0, 4)})
            </h4>
            <InfoTip title="Historical Net Worth">
              <p>Reconstructed month-by-month backwards from your anchored account balances using settled transactions, overlaid with nightly snapshots.</p>
            </InfoTip>
          </div>
          <div className="flex flex-wrap items-baseline gap-3 font-mono">
            <span className="text-xl font-bold tabular-nums text-foreground">
              {nw.currentNetWorth < 0 ? `-${formatGBP(Math.abs(nw.currentNetWorth))}` : formatGBP(nw.currentNetWorth)}
            </span>
            <span className="text-xs text-muted-foreground">
              Assets {formatGBP(nw.currentAssets)} · Liabilities {formatGBP(nw.currentLiabilities)}
            </span>
          </div>
        </div>

        {nw.studentLoanBalance > 0 && (
          <button
            type="button"
            onClick={() => setIncludeStudentLoan(v => !v)}
            className={cn(
              'rounded-lg border px-3 py-1 text-xs font-mono transition-colors',
              includeStudentLoan
                ? 'border-primary/40 bg-primary/10 text-primary'
                : 'border-border/40 bg-background/40 text-muted-foreground hover:text-foreground',
            )}
          >
            {includeStudentLoan ? 'Student loan: Included' : 'Student loan: Excluded'}
          </button>
        )}
      </div>

      {nw.series.length > 1 && (
        <div className="h-44 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={nw.series}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border) / 0.3)" vertical={false} />
              <XAxis dataKey="month" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} minTickGap={28} />
              <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} width={56} tickFormatter={v => `£${Math.round(v / 1000)}k`} />
              <RechartsTooltip formatter={(v: number) => formatGBP(v)} />
              <Area
                type="monotone"
                dataKey="netWorth"
                name="Net worth"
                stroke="hsl(var(--positive))"
                fill="hsl(var(--positive) / 0.14)"
                strokeWidth={2}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}

      {nw.attribution12m && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono">
          <div className="rounded-lg border border-border/30 bg-background/40 p-3">
            <div className="text-muted-foreground">{nw.attribution12m.periodMonths}m change</div>
            <div className={cn('text-sm font-bold tabular-nums', nw.attribution12m.netWorthDelta >= 0 ? 'text-positive' : 'text-destructive')}>
              {nw.attribution12m.netWorthDelta >= 0 ? '+' : '-'}{formatGBP(Math.abs(nw.attribution12m.netWorthDelta))}
            </div>
          </div>
          <div className="rounded-lg border border-border/30 bg-background/40 p-3">
            <div className="text-muted-foreground">From savings</div>
            <div className="text-sm font-bold tabular-nums text-foreground">
              {nw.attribution12m.fromSavings >= 0 ? '+' : '-'}{formatGBP(Math.abs(nw.attribution12m.fromSavings))}
            </div>
          </div>
          <div className="rounded-lg border border-border/30 bg-background/40 p-3">
            <div className="text-muted-foreground">Market &amp; debt</div>
            <div className="text-sm font-bold tabular-nums text-foreground">
              {nw.attribution12m.fromMarketAndDebt >= 0 ? '+' : '-'}{formatGBP(Math.abs(nw.attribution12m.fromMarketAndDebt))}
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border/20">
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-mono">
            <span className="text-muted-foreground">UK ISA ({taxWrappers.taxYearLabel})</span>
            <span className="text-foreground tabular-nums font-semibold">
              {formatGBP(taxWrappers.isaUsed)} / £20,000
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-muted/40 overflow-hidden">
            <div className="h-full rounded-full bg-chart-2" style={{ width: `${isaPct}%` }} />
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-mono">
            <span className="text-muted-foreground">UK Pension ({taxWrappers.taxYearLabel})</span>
            <span className="text-foreground tabular-nums font-semibold">
              {formatGBP(taxWrappers.pensionUsed)} / £60,000
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-muted/40 overflow-hidden">
            <div className="h-full rounded-full bg-chart-4" style={{ width: `${pensionPct}%` }} />
          </div>
        </div>
      </div>
    </section>
  );
}
