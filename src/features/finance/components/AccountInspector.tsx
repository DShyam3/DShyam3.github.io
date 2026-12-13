import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { RecordInspector } from '@/components/shared/RecordInspector';
import { DialogClose } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { formatIsoMonthYear, summarizeAccountSpend, type AccountMonthlySpend } from '@/lib/finance';
import { cn } from '@/lib/utils';
import { formatGBP } from '../utils/calculations';
import type { BankAccount, MockTransaction, RecurringBill } from '../finance-types';
import { BankLogo } from './BankLogo';

type ChartRange = 'all' | '24m' | '12m' | number;

const MONTH_TX_INITIAL = 8;

function formatCompactGBP(value: number): string {
  if (value >= 1000) {
    const k = value / 1000;
    return `£${k >= 10 ? Math.round(k) : k.toFixed(1).replace(/\.0$/, '')}k`;
  }
  return `£${Math.round(value)}`;
}

function MonthlyTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: AccountMonthlySpend }>;
}) {
  if (!active || !payload?.length) return null;
  const item = payload[0].payload;
  return (
    <div className="rounded-lg border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      <p className="font-medium">{item.label}</p>
      <p className="mt-1 tabular-nums font-semibold">{formatGBP(item.spend)}</p>
      <p className="mt-1 text-muted-foreground tabular-nums">
        {item.txCount} {item.txCount === 1 ? 'transaction' : 'transactions'}
      </p>
    </div>
  );
}

/**
 * Mounted only while the RecordInspector dialog is open, keeping closed cards
 * cheap on initial render.
 */
function AccountInspectorBody({
  account,
  transactions,
  spendingTransactions,
  exclusionsUnreliable,
  bills,
  onEdit,
  onToggleClosed,
  onDelete,
}: {
  account: BankAccount;
  transactions: MockTransaction[];
  spendingTransactions: MockTransaction[];
  exclusionsUnreliable?: boolean;
  bills: RecurringBill[];
  onEdit: () => void;
  onToggleClosed?: () => void;
  onDelete: () => void;
}) {
  const [range, setRange] = useState<ChartRange>('all');
  const [selectedMonthKey, setSelectedMonthKey] = useState<string | null>(null);
  const [showAllMonthTx, setShowAllMonthTx] = useState(false);

  const accountAllTx = useMemo(
    () => transactions.filter(tx => (tx.bankAccountId || tx.accountId) === account.id),
    [transactions, account.id],
  );

  const accountSpendTx = useMemo(
    () => spendingTransactions.filter(tx => (tx.bankAccountId || tx.accountId) === account.id),
    [spendingTransactions, account.id],
  );

  const summary = useMemo(
    () =>
      summarizeAccountSpend(accountSpendTx, {
        openedOn: account.openedOn,
        allAccountTransactions: accountAllTx,
      }),
    [accountSpendTx, account.openedOn, accountAllTx],
  );

  const recentRecords = useMemo(
    () => [...accountAllTx].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8),
    [accountAllTx],
  );

  const scheduled = useMemo(
    () => bills.filter(bill => bill.linkedAccountId === account.id),
    [bills, account.id],
  );

  const visibleMonthly = useMemo(() => {
    if (typeof range === 'number') {
      const prefix = `${range}-`;
      return summary.monthly.filter(m => m.key.startsWith(prefix));
    }
    if (range === '12m') return summary.monthly.slice(-12);
    if (range === '24m') return summary.monthly.slice(-24);
    return summary.monthly;
  }, [summary.monthly, range]);

  const activeMonthKey = useMemo(
    () => (selectedMonthKey && visibleMonthly.some(m => m.key === selectedMonthKey) ? selectedMonthKey : null),
    [selectedMonthKey, visibleMonthly],
  );

  const activeMonth = useMemo(
    () => (activeMonthKey ? visibleMonthly.find(m => m.key === activeMonthKey) ?? null : null),
    [activeMonthKey, visibleMonthly],
  );

  const activeMonthTx = useMemo(() => {
    if (!activeMonthKey) return [];
    const prefix = `${activeMonthKey}-`;
    return accountSpendTx
      .filter(tx => tx.amount > 0 && tx.date.startsWith(prefix))
      .sort((a, b) => b.amount - a.amount || b.date.localeCompare(a.date));
  }, [accountSpendTx, activeMonthKey]);

  const selectedYearSummary = useMemo(
    () => (typeof range === 'number' ? summary.yearly.find(y => y.year === range) ?? null : null),
    [range, summary.yearly],
  );

  const maxYearlySpend = useMemo(
    () => summary.yearly.reduce((max, y) => Math.max(max, y.spend), 0),
    [summary.yearly],
  );

  const selectRange = (next: ChartRange) => {
    setRange(next);
    setShowAllMonthTx(false);
  };

  const toggleMonth = (key: string) => {
    setSelectedMonthKey(prev => (prev === key ? null : key));
    setShowAllMonthTx(false);
  };

  const showRangeToggle = summary.monthly.length > 12;
  const isSingleYearView = typeof range === 'number';

  return (
    <>
      <dl className="grid grid-cols-2 gap-4 text-sm">
        <div>
          <dt className="text-xs text-muted-foreground">
            {summary.tenure?.source === 'opened' ? 'Account age' : 'Tracked history'}
          </dt>
          <dd className="mt-1 tabular-nums">
            {summary.tenure ? (
              <>
                <span className="font-medium">{summary.tenure.label}</span>
                <span className="block text-xs text-muted-foreground mt-1">
                  {summary.tenure.source === 'opened' ? 'Opened ' : 'First tx '}
                  {formatIsoMonthYear(summary.tenure.since)}
                </span>
              </>
            ) : (
              <span className="text-muted-foreground">Not set</span>
            )}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Annual fee</dt>
          <dd className="mt-1 tabular-nums">{formatGBP(account.annualFee)}</dd>
        </div>
        {account.type === 'credit' && (
          <div>
            <dt className="text-xs text-muted-foreground">Credit limit</dt>
            <dd className="mt-1 tabular-nums">
              {account.creditLimit == null ? 'Not known' : formatGBP(account.creditLimit)}
            </dd>
          </div>
        )}
        <div>
          <dt className="text-xs text-muted-foreground">Used for</dt>
          <dd className="mt-1 break-words">{account.useCase || 'Not specified'}</dd>
        </div>
      </dl>

      {summary.spendTxCount > 0 && (
        <section aria-label="Spending summary" className="space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold">Spending overview</h3>
            <span className="text-xs text-muted-foreground tabular-nums">
              {summary.spendTxCount.toLocaleString()} {summary.spendTxCount === 1 ? 'spend' : 'spends'}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-border/60 bg-muted/20 p-3 min-w-0">
              <p className="text-xs text-muted-foreground">All-time spend</p>
              <p className="mt-1 text-base font-semibold tabular-nums break-words">
                {formatGBP(summary.allTimeSpend)}
              </p>
              {summary.monthly.length > 0 && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Since {summary.monthly[0].label}
                </p>
              )}
            </div>
            <div className="rounded-xl border border-border/60 bg-muted/20 p-3 min-w-0">
              <p className="text-xs text-muted-foreground">{summary.thisYear} spend</p>
              <p className="mt-1 text-base font-semibold tabular-nums break-words">
                {formatGBP(summary.thisYearSpend)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">Year to date</p>
            </div>
            <div className="rounded-xl border border-border/60 bg-muted/20 p-3 min-w-0">
              <p className="text-xs text-muted-foreground">Avg / month</p>
              <p className="mt-1 text-base font-semibold tabular-nums break-words">
                {formatGBP(summary.avgMonthlySpend)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                Across {summary.trackedMonths} {summary.trackedMonths === 1 ? 'month' : 'months'}
              </p>
            </div>
            <div className="rounded-xl border border-border/60 bg-muted/20 p-3 min-w-0">
              <p className="text-xs text-muted-foreground">Highest month</p>
              <p className="mt-1 text-base font-semibold tabular-nums break-words">
                {summary.peakMonth ? formatGBP(summary.peakMonth.spend) : '—'}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {summary.peakMonth ? summary.peakMonth.label : 'No spend'}
              </p>
            </div>
          </div>
          {exclusionsUnreliable && (
            <p className="text-xs text-muted-foreground">
              Transfer exclusions did not load; totals may include internal transfers.
            </p>
          )}
        </section>
      )}

      {visibleMonthly.length > 0 && (
        <section aria-label="Monthly spending" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold">
                {isSingleYearView ? `${range} monthly spending` : 'Monthly spending'}
              </h3>
              <p className="text-xs text-muted-foreground tabular-nums">
                {selectedYearSummary
                  ? `${formatGBP(selectedYearSummary.spend)} total · ${formatGBP(selectedYearSummary.avgMonthlySpend)}/mo`
                  : `${visibleMonthly[0].label} – ${visibleMonthly[visibleMonthly.length - 1].label}`}
              </p>
            </div>
            {showRangeToggle && (
              <div className="inline-flex rounded-lg border border-border/60 bg-muted/30 p-1" role="group" aria-label="Monthly chart range">
                {(
                  [
                    { id: 'all', label: 'All' },
                    ...(summary.monthly.length > 24 ? [{ id: '24m' as const, label: '24M' }] : []),
                    { id: '12m', label: '12M' },
                  ] as const
                ).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={range === opt.id}
                    onClick={() => selectRange(opt.id)}
                    className={cn(
                      'rounded-md px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      range === opt.id
                        ? 'bg-background text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {summary.yearly.length > 1 && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by year">
              {summary.yearly.map(y => {
                const active = range === y.year;
                return (
                  <button
                    key={y.year}
                    type="button"
                    aria-pressed={active}
                    onClick={() => selectRange(active ? 'all' : y.year)}
                    className={cn(
                      'rounded-full border px-3 py-1 text-xs tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      active
                        ? 'border-primary/60 bg-primary/15 text-foreground font-medium'
                        : 'border-border/60 bg-muted/20 text-muted-foreground hover:border-border hover:text-foreground',
                    )}
                  >
                    {y.year}
                  </button>
                );
              })}
            </div>
          )}

          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={visibleMonthly} margin={{ top: 6, right: 6, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" opacity={0.5} />
                <XAxis
                  dataKey={isSingleYearView ? 'label' : 'shortLabel'}
                  tickFormatter={isSingleYearView ? (v: string) => v.slice(0, 3) : undefined}
                  tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                  tickLine={false}
                  axisLine={false}
                  interval={isSingleYearView ? 0 : 'preserveStartEnd'}
                  minTickGap={isSingleYearView ? 0 : 24}
                />
                <YAxis
                  tickFormatter={formatCompactGBP}
                  tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                  tickLine={false}
                  axisLine={false}
                  width={48}
                />
                <Tooltip content={<MonthlyTooltip />} cursor={{ fill: 'hsl(var(--muted))', opacity: 0.45 }} />
                <Bar
                  dataKey="spend"
                  radius={[3, 3, 0, 0]}
                  isAnimationActive={false}
                  className="cursor-pointer"
                  onClick={(entry) => {
                    const key = (entry as unknown as { key?: string })?.key;
                    if (key) toggleMonth(key);
                  }}
                >
                  {visibleMonthly.map(item => (
                    <Cell
                      key={item.key}
                      fill="hsl(var(--primary))"
                      fillOpacity={activeMonthKey && activeMonthKey !== item.key ? 0.35 : 1}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {visibleMonthly.length <= 12 && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Inspect a month">
              {visibleMonthly.map(item => {
                const active = activeMonthKey === item.key;
                const empty = item.txCount === 0;
                return (
                  <button
                    key={item.key}
                    type="button"
                    aria-pressed={active}
                    disabled={empty}
                    onClick={() => toggleMonth(item.key)}
                    className={cn(
                      'rounded-md border px-2 py-1 text-xs tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      active
                        ? 'border-primary/60 bg-primary/15 text-foreground font-medium'
                        : empty
                          ? 'border-border/30 text-muted-foreground/40 cursor-not-allowed'
                          : 'border-border/50 bg-muted/20 text-muted-foreground hover:border-border hover:text-foreground',
                    )}
                  >
                    {item.label.slice(0, 3)}
                  </button>
                );
              })}
            </div>
          )}

          {activeMonth && (
            <div className="rounded-xl border border-border/60 bg-muted/20 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold">
                    {activeMonth.label} · <span className="tabular-nums">{formatGBP(activeMonth.spend)}</span>
                  </p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {activeMonth.txCount} {activeMonth.txCount === 1 ? 'spend' : 'spends'} (largest first)
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs text-muted-foreground"
                  onClick={() => setSelectedMonthKey(null)}
                >
                  Clear
                </Button>
              </div>
              {activeMonthTx.length > 0 ? (
                <>
                  <ul className="divide-y divide-border/50">
                    {(showAllMonthTx ? activeMonthTx : activeMonthTx.slice(0, MONTH_TX_INITIAL)).map(tx => (
                      <li key={tx.id} className="py-2 flex justify-between gap-3 text-xs">
                        <span className="min-w-0 break-words">
                          {tx.name}
                          <span className="block text-muted-foreground mt-1">
                            {tx.date}{tx.category ? ` · ${tx.category}` : ''}
                          </span>
                        </span>
                        <span className="tabular-nums shrink-0 font-medium">{formatGBP(tx.amount)}</span>
                      </li>
                    ))}
                  </ul>
                  {activeMonthTx.length > MONTH_TX_INITIAL && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs text-primary"
                      onClick={() => setShowAllMonthTx(v => !v)}
                    >
                      {showAllMonthTx ? 'Show fewer' : `Show all ${activeMonthTx.length}`}
                    </Button>
                  )}
                </>
              ) : (
                <p className="text-xs text-muted-foreground">No spending transactions recorded in this month.</p>
              )}
            </div>
          )}
        </section>
      )}

      {summary.yearly.length > 0 && (
        <section aria-label="Yearly spending" className="space-y-3">
          <h3 className="text-sm font-semibold">Yearly spend</h3>
          <ul className="space-y-2">
            {summary.yearly.map(row => {
              const pct = maxYearlySpend > 0 ? Math.max(2, Math.round((row.spend / maxYearlySpend) * 100)) : 0;
              const active = range === row.year;
              return (
                <li key={row.year}>
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => selectRange(active ? 'all' : row.year)}
                    className={cn(
                      'w-full rounded-lg p-2 -mx-2 text-left space-y-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      active ? 'bg-primary/10' : 'hover:bg-muted/30',
                    )}
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="font-medium tabular-nums">
                        {row.year}
                        {row.monthsElapsed < 12 && (
                          <span className="ml-2 font-normal text-muted-foreground">
                            ({row.monthsElapsed}m)
                          </span>
                        )}
                      </span>
                      <span className="tabular-nums text-right">
                        <span className="font-medium">{formatGBP(row.spend)}</span>
                        <span className="ml-2 text-muted-foreground">
                          {formatGBP(row.avgMonthlySpend)}/mo
                        </span>
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted/60">
                      <div
                        className="h-full rounded-full bg-primary/80"
                        style={{ width: `${row.spend > 0 ? pct : 0}%` }}
                      />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section aria-label="Scheduled bills" className="space-y-3">
        <h3 className="text-sm font-semibold">Scheduled bills</h3>
        {scheduled.length ? (
          <ul className="divide-y divide-border">
            {scheduled.map(bill => (
              <li key={bill.id} className="py-3 flex justify-between gap-3 text-xs">
                <span className="min-w-0 break-words">
                  {bill.name}
                  <span className="block text-muted-foreground mt-1">
                    {bill.frequency} · Due day {bill.dueDate} · {bill.isPaid ? 'Paid' : 'Unpaid'}
                  </span>
                </span>
                <span className="tabular-nums shrink-0">{formatGBP(bill.amount)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">No bills linked to this account.</p>
        )}
      </section>

      <section aria-label="Recent transactions" className="space-y-3">
        <h3 className="text-sm font-semibold">Recent transactions</h3>
        {recentRecords.length ? (
          <ul className="divide-y divide-border">
            {recentRecords.map(tx => (
              <li key={tx.id} className="py-3 flex justify-between gap-3 text-xs">
                <span className="min-w-0 break-words">
                  {tx.name}
                  <span className="block text-muted-foreground mt-1 font-mono">
                    {tx.date}
                  </span>
                </span>
                <span className="tabular-nums shrink-0">
                  {tx.amount < 0 ? '+' : '−'}
                  {formatGBP(Math.abs(tx.amount))}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">No transactions linked to this account.</p>
        )}
      </section>

      <div className="flex flex-wrap gap-3 border-t pt-4">
        <DialogClose asChild>
          <Button onClick={onEdit}>Edit account</Button>
        </DialogClose>
        {onToggleClosed && (
          <DialogClose asChild>
            <Button variant="outline" onClick={onToggleClosed}>
              {account.closedOn ? 'Reopen account' : 'Close account'}
            </Button>
          </DialogClose>
        )}
        <Button variant="ghost" className="text-destructive" onClick={onDelete}>
          Delete account
        </Button>
      </div>
    </>
  );
}

export function AccountInspector({
  account,
  transactions,
  spendingTransactions,
  exclusionsUnreliable,
  bills,
  onEdit,
  onToggleClosed,
  onDelete,
}: {
  account: BankAccount;
  transactions: MockTransaction[];
  spendingTransactions: MockTransaction[];
  exclusionsUnreliable?: boolean;
  bills: RecurringBill[];
  onEdit: () => void;
  onToggleClosed?: () => void;
  onDelete: () => void;
}) {
  const wrapperLabel = /\blisa\b/i.test(account.name)
    ? 'LISA'
    : /\bisa\b/i.test(account.name)
      ? 'ISA'
      : /\b(pension|sipp)\b/i.test(account.name)
        ? 'Pension'
        : null;
  // Sort code + last 4 tell apart same-named accounts at one bank.
  const identifier = [
    account.sortCode ? account.sortCode.replace(/(\d{2})(\d{2})(\d{2})/, '$1-$2-$3') : null,
    account.accountNumberLast4 ? `••${account.accountNumberLast4}` : null,
  ].filter(Boolean).join(' ');
  const subtitleParts = [
    account.issuer,
    identifier || null,
    account.type,
    account.interestRate != null ? `Interest: ${account.interestRate}% AER` : null,
    wrapperLabel,
    account.closedOn ? `Closed ${account.closedOn}` : null,
  ].filter(Boolean);

  return (
    <RecordInspector
      title={account.name}
      subtitle={subtitleParts.join(' · ')}
      leading={<BankLogo name={account.issuer || account.name} />}
      value={formatGBP(account.balance)}
      palette={account.type === 'credit' ? 'peach' : account.type === 'savings' ? 'sage' : 'sky'}
    >
      <AccountInspectorBody
        account={account}
        transactions={transactions}
        spendingTransactions={spendingTransactions}
        exclusionsUnreliable={exclusionsUnreliable}
        bills={bills}
        onEdit={onEdit}
        onToggleClosed={onToggleClosed}
        onDelete={onDelete}
      />
    </RecordInspector>
  );
}
