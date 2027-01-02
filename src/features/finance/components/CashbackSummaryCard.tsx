import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip as RechartsTooltip, XAxis, YAxis } from 'recharts';
import { CellBar } from '@/components/ui/chart-cells';
import { InfoTip } from '@/components/ui/info-tip';
import { useFinanceData } from '../FinanceDataContext';
import { formatGBP, axisGBP } from '../utils/calculations';
import { cashbackByBank, summarizeCashback } from '@/lib/finance/cashback';
import { formatDayMonth } from '@/lib/format-date';
import { plural } from '../next/accounts/accounts-model';
import { BankLogo } from './BankLogo';
import { cn } from '@/lib/utils';

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

function formatMonthTick(key: string) {
  const [y, m] = key.split('-');
  const idx = Number(m) - 1;
  const mon = MONTH_SHORT[idx] ?? m;
  return `${mon} '${y.slice(-2)}`;
}

export function CashbackSummaryCard() {
  const { mockTransactions, bankAccounts, transferExcludedIds } = useFinanceData();
  const [selectedYear, setSelectedYear] = useState<'all' | number>('all');

  const summary = useMemo(() => summarizeCashback(mockTransactions, { accounts: bankAccounts, excludedIds: transferExcludedIds }),
    [mockTransactions, bankAccounts, transferExcludedIds],);

  const banks = cashbackByBank(summary.byAccount, bankAccounts);

  const activeYear =
    selectedYear === 'all' || summary.byYear.some(y => y.year === selectedYear)
      ? selectedYear
      : 'all';

  const visibleMonths = useMemo(() => {
    if (activeYear === 'all') return summary.byMonth;
    const prefix = `${activeYear}-`;
    return summary.byMonth.filter(m => m.key.startsWith(prefix));
  }, [summary.byMonth, activeYear]);

  const spanYears =
    summary.firstDate && summary.lastDate
      ? summary.firstDate.slice(0, 4) === summary.lastDate.slice(0, 4)
        ? summary.firstDate.slice(0, 4)
        : `${summary.firstDate.slice(0, 4)}–${summary.lastDate.slice(0, 4)}`
      : null;

  const monthlyAvg = summary.byMonth.length > 0 ? summary.total / summary.byMonth.length : 0;

  return (
    <section
      aria-label="Cashback earned"
      className="surface-card p-4 sm:p-6 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <h4 className="text-sm font-semibold text-foreground">
              Cashback earned
              {spanYears && (
                <span className="font-normal text-xs text-muted-foreground"> ({spanYears})</span>
              )}
            </h4>
            <InfoTip title="Cashback earned">
              <p>Sums money-in cashback, rebate, and Chase rewards payouts, plus any money-in payment filed under Cashback, across all synced accounts. Till cashback withdrawals, refunds, and reversals are excluded.</p>
              <p>Chase payouts count when the bank names them From Rewards. A bonus paid that way is in the total but not marked as one. A bonus paid under another name counts once filed as Cashback.</p>
            </InfoTip>
          </div>
          {summary.count > 0 ? (
            <>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-2">
                <span className="text-2xl font-bold tabular-nums text-foreground">
                  {formatGBP(summary.total)}
                </span>
                <span className="text-xs text-muted-foreground">
                  <span className="tabular-nums">{summary.count}</span> payouts · <span className="tabular-nums">{formatGBP(monthlyAvg)}</span>/mo avg
                </span>
              </div>
            </>
          ) : (
            <p className="text-xs text-muted-foreground">
              No cashback payouts found in your synced transactions yet.
            </p>
          )}
        </div>

        {summary.byYear.length > 0 && (
          <div
            role="group"
            aria-label="Filter cashback by year"
            className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-well p-1 text-xs"
          >
            <button
              type="button"
              aria-pressed={activeYear === 'all'}
              onClick={() => setSelectedYear('all')}
              className={cn(
                'min-h-[44px] sm:min-h-[28px] px-3 py-1 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                activeYear === 'all'
                  ? 'bg-card text-foreground font-semibold shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              All
            </button>
            {summary.byYear.map(y => (
              <button
                key={y.year}
                type="button"
                aria-pressed={activeYear === y.year}
                onClick={() => setSelectedYear(y.year)}
                className={cn(
                  'min-h-[44px] sm:min-h-[28px] px-3 py-1 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  activeYear === y.year
                    ? 'bg-card text-foreground font-semibold shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {y.year}
              </button>
            ))}
          </div>
        )}
      </div>

      {summary.count > 0 && (
        <>
          {/* Yearly totals */}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
            {summary.byYear.map(y => {
              const selected = activeYear === y.year;
              return (
                <button
                  key={y.year}
                  type="button"
                  onClick={() => setSelectedYear(selected ? 'all' : y.year)}
                  aria-pressed={selected}
                  className={cn(
                    'text-left rounded-xl border px-3 py-2 transition-colors min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    selected
                      ? 'border-primary/40 bg-primary/10'
                      : 'border-border/40 bg-background/40 hover:border-border/70',
                  )}
                >
                  <div className="text-xs text-muted-foreground">{y.year}</div>
                  <div className="text-sm font-semibold tabular-nums text-foreground">
                    {formatGBP(y.total)}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {y.count} {y.count === 1 ? 'payout' : 'payouts'}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Monthly chart */}
          {visibleMonths.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  Monthly total {activeYear === 'all' ? '(all time)' : `(${activeYear})`}
                </span>
                <span className="tabular-nums">
                  {formatGBP(visibleMonths.reduce((s, m) => s + m.total, 0))}
                </span>
              </div>
              <div className="h-40 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={visibleMonths}>
                    <CartesianGrid stroke="hsl(var(--border))" vertical={false} />
                    <XAxis
                      dataKey="key"
                      tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                      tickLine={false}
                      axisLine={false}
                      minTickGap={24}
                      tickFormatter={formatMonthTick}
                    />
                    <YAxis
                      tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                      tickLine={false}
                      axisLine={false}
                      width={44}
                      tickFormatter={axisGBP}
                    />
                    <RechartsTooltip
                      formatter={(value: number, _name, item) => {
                        const count = (item?.payload as { count?: number } | undefined)?.count ?? 0;
                        return [`${formatGBP(value)} (${count} ${count === 1 ? 'payout' : 'payouts'})`, 'Cashback'];
                      }}
                      labelFormatter={(label: string) => formatMonthTick(label)}
                    />
                    <Bar
                      dataKey="total"
                      shape={<CellBar />}
                      fill="hsl(var(--chart-1))"
                      maxBarSize={28}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Per-bank breakdown */}
          <div className="space-y-2 pt-4 border-t border-border">
            <h5 className="text-xs font-semibold text-muted-foreground">
              By bank
            </h5>
            <ul className="space-y-2">
              {banks.map(bank => {
                const said = [
                  bank.accounts > 1 && `${bank.accounts} accounts`,
                  plural(bank.count, 'payout'),
                  `last ${formatDayMonth(bank.lastDate, { withYear: true })}`,
                ].filter(Boolean).join(' · ');
                const sharePct = summary.total > 0 ? Math.min(100, (bank.total / summary.total) * 100) : 0;

                return (
                  <li key={bank.key} className="space-y-1">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <BankLogo name={bank.name} />
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-foreground truncate">
                            {bank.name}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {said}
                          </div>
                        </div>
                      </div>
                      <span className="text-xs font-semibold tabular-nums text-foreground shrink-0">
                        {formatGBP(bank.total)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full bar-track overflow-hidden">
                      <div
                        className="h-full bg-chart-1"
                        style={{ width: `${sharePct}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </>
      )}
    </section>
  );
}
