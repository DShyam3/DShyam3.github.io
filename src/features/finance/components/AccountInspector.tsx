import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { RecordInspector } from '@/components/shared/RecordInspector';
import { DialogClose } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { formatIsoMonthYear, summarizeAccountSpend, type AccountMonthlySpend } from '@/lib/finance';
import { cn } from '@/lib/utils';
import { formatGBP } from '../utils/calculations';
import type { BankAccount, MockTransaction, RecurringBill } from '../finance-types';

type ChartRange = 'all' | '24m' | '12m';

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
      <p className="mt-0.5 tabular-nums font-semibold">{formatGBP(item.spend)}</p>
      <p className="mt-0.5 text-muted-foreground tabular-nums">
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
  onDelete,
}: {
  account: BankAccount;
  transactions: MockTransaction[];
  spendingTransactions: MockTransaction[];
  exclusionsUnreliable?: boolean;
  bills: RecurringBill[];
  onEdit: () => void;
  onDelete: () => void;
}) {
  const [range, setRange] = useState<ChartRange>('all');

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
    if (range === '12m') return summary.monthly.slice(-12);
    if (range === '24m') return summary.monthly.slice(-24);
    return summary.monthly;
  }, [summary.monthly, range]);

  const maxYearlySpend = useMemo(
    () => summary.yearly.reduce((max, y) => Math.max(max, y.spend), 0),
    [summary.yearly],
  );

  const showRangeToggle = summary.monthly.length > 12;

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
                <span className="block text-xs text-muted-foreground mt-0.5">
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
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Since {summary.monthly[0].label}
                </p>
              )}
            </div>
            <div className="rounded-xl border border-border/60 bg-muted/20 p-3 min-w-0">
              <p className="text-xs text-muted-foreground">{summary.thisYear} spend</p>
              <p className="mt-1 text-base font-semibold tabular-nums break-words">
                {formatGBP(summary.thisYearSpend)}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">Year to date</p>
            </div>
            <div className="rounded-xl border border-border/60 bg-muted/20 p-3 min-w-0">
              <p className="text-xs text-muted-foreground">Avg / month</p>
              <p className="mt-1 text-base font-semibold tabular-nums break-words">
                {formatGBP(summary.avgMonthlySpend)}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                Across {summary.trackedMonths} {summary.trackedMonths === 1 ? 'month' : 'months'}
              </p>
            </div>
            <div className="rounded-xl border border-border/60 bg-muted/20 p-3 min-w-0">
              <p className="text-xs text-muted-foreground">Highest month</p>
              <p className="mt-1 text-base font-semibold tabular-nums break-words">
                {summary.peakMonth ? formatGBP(summary.peakMonth.spend) : '—'}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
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
              <h3 className="text-sm font-semibold">Monthly spending</h3>
              <p className="text-xs text-muted-foreground">
                {visibleMonthly[0].label} – {visibleMonthly[visibleMonthly.length - 1].label}
              </p>
            </div>
            {showRangeToggle && (
              <div className="inline-flex rounded-lg border border-border/60 bg-muted/30 p-0.5" role="group" aria-label="Monthly chart range">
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
                    onClick={() => setRange(opt.id)}
                    className={cn(
                      'rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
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
          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={visibleMonthly} margin={{ top: 6, right: 6, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" opacity={0.5} />
                <XAxis
                  dataKey="shortLabel"
                  tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                  tickLine={false}
                  axisLine={false}
                  minTickGap={24}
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
                  fill="hsl(var(--primary))"
                  radius={[3, 3, 0, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {summary.yearly.length > 0 && (
        <section aria-label="Yearly spending" className="space-y-3">
          <h3 className="text-sm font-semibold">Yearly spend</h3>
          <ul className="space-y-2.5">
            {summary.yearly.map(row => {
              const pct = maxYearlySpend > 0 ? Math.max(2, Math.round((row.spend / maxYearlySpend) * 100)) : 0;
              return (
                <li key={row.year} className="space-y-1 text-xs">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-medium tabular-nums">
                      {row.year}
                      {row.monthsElapsed < 12 && (
                        <span className="ml-1.5 font-normal text-muted-foreground">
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
                  <span className="block text-muted-foreground mt-1">
                    {tx.date} · {tx.isReviewed ? 'Reviewed' : 'Needs review'}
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
  onDelete,
}: {
  account: BankAccount;
  transactions: MockTransaction[];
  spendingTransactions: MockTransaction[];
  exclusionsUnreliable?: boolean;
  bills: RecurringBill[];
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <RecordInspector
      title={account.name}
      subtitle={`${account.issuer} · ${account.type}`}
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
        onDelete={onDelete}
      />
    </RecordInspector>
  );
}
