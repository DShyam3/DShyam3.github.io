import { useMemo, useState } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip as RechartsTooltip, XAxis, YAxis } from 'recharts';
import { InfoTip } from '@/components/ui/info-tip';
import { useFinanceData } from '../FinanceDataContext';
import { formatGBP } from '../utils/calculations';
import { toISODate } from '@/lib/finance/dates';
import { describeMilestone, netWorthMilestones } from '@/lib/finance/net-worth-milestones';
import { holdingsMarketValue } from '@/lib/finance/net-worth';
import { MONTH_NAMES } from '../finance-defaults';
import { computeUkTaxWrappers, missingEmployerPensionNote, reconstructNetWorthHistory } from '@/lib/finance/net-worth-history';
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
    settings,
  } = useFinanceData();
  const [includeStudentLoan, setIncludeStudentLoan] = useState(false);
  const [range, setRange] = useState<'1m' | '1y' | 'all'>('all');

  const today = toISODate(new Date());

  const holdingsValue = useMemo(() => holdingsMarketValue(investmentHoldings), [investmentHoldings]);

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
      pensionType: settings.pensionType,
      pensionTypeBefore: settings.pensionTypeBefore,
      pensionTypeSince: settings.pensionTypeSince,
      today,
    }),
    [bankAccounts, mockTransactions, payslips, settings.pensionType, settings.pensionTypeBefore, settings.pensionTypeSince, today],
  );

  const isaPct = Math.min(100, (taxWrappers.isaUsed / taxWrappers.isaLimit) * 100);
  const pensionNote = missingEmployerPensionNote(taxWrappers.payslipsWithoutEmployerPension);
  const pensionPct = Math.min(100, (taxWrappers.pensionUsed / taxWrappers.pensionLimit) * 100);

  const recentMilestones = useMemo(() => netWorthMilestones(nw.series).slice(-5).reverse(), [nw.series]);

  const visibleSeries = useMemo(() => {
    if (range === '1m') return nw.series.slice(-2);
    if (range === '1y') return nw.series.slice(-12);
    return nw.series;
  }, [nw.series, range]);

  const snapshotCount = useMemo(
    () => visibleSeries.filter(p => p.source === 'snapshot').length,
    [visibleSeries],
  );
  const reconstructedCount = Math.max(0, visibleSeries.length - snapshotCount);

  return (
    <section
      data-palette="lavender"
      aria-label="Net worth history and UK tax wrappers"
      className="surface-card rounded-2xl border border-border/40 bg-card/70 p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <h4 className="text-sm font-semibold font-sans text-foreground">
              Net worth <span className="font-mono font-normal text-xs text-muted-foreground">({visibleSeries[0]?.month.slice(0, 4) ?? today.slice(0, 4)}–{today.slice(0, 4)})</span>
            </h4>
            <InfoTip title="Historical Net Worth">
              <p>Reconstructed month-by-month backwards from your anchored account balances using settled transactions, overlaid with nightly snapshots.</p>
            </InfoTip>
          </div>
          <div className="flex flex-wrap items-baseline gap-3">
            <span className="text-2xl font-bold font-mono tabular-nums text-foreground">
              {nw.currentNetWorth < 0 ? `-${formatGBP(Math.abs(nw.currentNetWorth))}` : formatGBP(nw.currentNetWorth)}
            </span>
            <span className="text-xs font-sans text-muted-foreground">
              Assets <span className="font-mono">{formatGBP(nw.currentAssets)}</span> · Liabilities <span className="font-mono">{formatGBP(nw.currentLiabilities)}</span>
            </span>
          </div>
          <p className="text-xs font-sans text-muted-foreground">
            {snapshotCount > 0 && reconstructedCount > 0
              ? `${reconstructedCount} reconstructed months · ${snapshotCount} verified snapshots`
              : snapshotCount > 0
                ? `${snapshotCount} verified snapshots`
                : `${reconstructedCount} months reconstructed from settled ledger`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 rounded-xl border border-border/40 bg-muted/30 p-1 font-sans text-xs">
            {([
              ['1m', '1M'],
              ['1y', '1Y'],
              ['all', 'Since 2020'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setRange(key)}
                className={cn(
                  'px-2 py-1 rounded-lg transition-colors whitespace-nowrap',
                  range === key
                    ? 'bg-card text-foreground font-semibold shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {nw.studentLoanBalance > 0 && (
            <button
              type="button"
              onClick={() => setIncludeStudentLoan(v => !v)}
              className={cn(
                'rounded-xl border px-3 py-1 text-xs font-sans transition-colors',
                includeStudentLoan
                  ? 'border-primary/40 bg-primary/10 text-primary font-medium'
                  : 'border-border/40 bg-background/40 text-muted-foreground hover:text-foreground',
              )}
            >
              {includeStudentLoan ? 'Student loan: Included' : 'Student loan: Excluded'}
            </button>
          )}
        </div>
      </div>

      {visibleSeries.length > 1 && (
        <div className="h-44 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={visibleSeries}>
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

      {recentMilestones.length > 0 && (
        <div className="space-y-1 text-xs font-sans">
          <div className="text-muted-foreground">Milestones</div>
          <ul className="space-y-1">
            {recentMilestones.map(m => (
              <li key={`${m.month}-${m.kind}-${m.level}`} className="text-foreground">
                <span className="font-mono text-muted-foreground">{MONTH_NAMES[Number(m.month.slice(5, 7)) - 1]} {m.month.slice(0, 4)}</span>{' '}
                {describeMilestone(m, formatGBP)}
              </li>
            ))}
          </ul>
        </div>
      )}

      {nw.attribution12m && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="rounded-xl border border-border/35 bg-background/45 p-3">
            <div className="font-sans text-muted-foreground">{nw.attribution12m.periodMonths}m change</div>
            <div className={cn('text-sm font-bold font-mono tabular-nums', nw.attribution12m.netWorthDelta >= 0 ? 'text-positive' : 'text-destructive')}>
              {nw.attribution12m.netWorthDelta >= 0 ? '+' : '-'}{formatGBP(Math.abs(nw.attribution12m.netWorthDelta))}
            </div>
          </div>
          <div className="rounded-xl border border-border/35 bg-background/45 p-3">
            <div className="font-sans text-muted-foreground">From savings</div>
            <div className="text-sm font-bold font-mono tabular-nums text-foreground">
              {nw.attribution12m.fromSavings >= 0 ? '+' : '-'}{formatGBP(Math.abs(nw.attribution12m.fromSavings))}
            </div>
          </div>
          <div className="rounded-xl border border-border/35 bg-background/45 p-3">
            <div className="font-sans text-muted-foreground">Market &amp; debt</div>
            <div className="text-sm font-bold font-mono tabular-nums text-foreground">
              {nw.attribution12m.fromMarketAndDebt >= 0 ? '+' : '-'}{formatGBP(Math.abs(nw.attribution12m.fromMarketAndDebt))}
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border/20">
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-sans text-muted-foreground">UK ISA ({taxWrappers.taxYearLabel})</span>
            <span className="font-mono text-foreground tabular-nums font-semibold">
              {formatGBP(taxWrappers.isaUsed)} / £20,000
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-muted/40 overflow-hidden">
            <div className="h-full rounded-full bg-chart-2" style={{ width: `${isaPct}%` }} />
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-sans text-muted-foreground">UK Pension ({taxWrappers.taxYearLabel})</span>
            <span className="font-mono text-foreground tabular-nums font-semibold">
              {formatGBP(taxWrappers.pensionUsed)} / £60,000
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-muted/40 overflow-hidden">
            <div className="h-full rounded-full bg-chart-4" style={{ width: `${pensionPct}%` }} />
          </div>
          {pensionNote && <p className="font-sans text-xs text-muted-foreground">{pensionNote}</p>}
        </div>
      </div>
    </section>
  );
}
