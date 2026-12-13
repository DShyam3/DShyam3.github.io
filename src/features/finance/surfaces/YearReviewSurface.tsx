/**
 * Year in review: one calendar year in a page. Every figure comes from
 * lib/finance/finance-year-review; this file only picks a year and formats.
 */

import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { financeYearReview } from '@/lib/finance/finance-year-review';
import { spendYears } from '@/lib/finance/merchant-spend';
import { cardAccountIdsOf } from '@/lib/finance/people';
import { pathForIncome } from '../next/income/paths';
import { holdingsMarketValue } from '@/lib/finance/net-worth';
import { reconstructNetWorthHistory } from '@/lib/finance/net-worth-history';
import { describeMilestone, type NetWorthMilestone } from '@/lib/finance/net-worth-milestones';
import { detectSubscriptionLifecycles } from '@/lib/finance/subscription-lifecycle';
import { toISODate } from '@/lib/finance/dates';
import { useFinanceData } from '../FinanceDataContext';
import { PillSwitch } from '../components/PillSwitch';
import { MONTH_NAMES } from '../finance-defaults';
import { pathForTab } from '../surfaces';
import { formatGBP } from '../utils/calculations';
import { cn } from '@/lib/utils';

const MAX_PILLS = 6;
const focus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';

const signedMoney = (n: number) => (n < 0 ? `-${formatGBP(Math.abs(n))}` : `+${formatGBP(n)}`);
const signedPct = (n: number) => `${n > 0 ? '+' : ''}${n}%`;
const monthName = (key: string) => MONTH_NAMES[Number(key.slice(5, 7)) - 1] ?? key;
const monthYear = (key: string) => `${monthName(key)} ${key.slice(0, 4)}`;

const milestoneText = (m: NetWorthMilestone) => describeMilestone(m, formatGBP);

export default function YearReviewSurface() {
  const { bankAccounts, mockTransactions, spendingLedger, investmentHoldings, debts, netWorthHistory, hasLoaded, unloaded, dismissedSuggestions } = useFinanceData();
  const ledger = spendingLedger;
  const today = toISODate(new Date());
  const years = useMemo(() => spendYears(ledger, today), [ledger, today]);
  const [picked, setPicked] = useState<number | null>(null);
  const year = picked !== null && years.includes(picked) ? picked : years[0];

  const holdingsValue = useMemo(() => holdingsMarketValue(investmentHoldings), [investmentHoldings]);
  const series = useMemo(
    () => reconstructNetWorthHistory({
      accounts: bankAccounts,
      allTransactions: mockTransactions,
      spendingLedger,
      holdingsValue,
      debts,
      snapshots: netWorthHistory,
      includeStudentLoan: false,
      today,
    }).series,
    [bankAccounts, mockTransactions, spendingLedger, holdingsValue, debts, netWorthHistory, today],
  );
  const subscriptionSlugs = useMemo(
    () => new Set(detectSubscriptionLifecycles(spendingLedger, today).subscriptions.map(s => s.slug)),
    [spendingLedger, today],
  );
  const cardAccountIds = useMemo(() => cardAccountIdsOf(bankAccounts), [bankAccounts]);
  const review = useMemo(
    () => (year === undefined ? null : financeYearReview({ year, today, ledger, netWorthSeries: series, subscriptionSlugs, cardAccountIds, dismissed: dismissedSuggestions })),
    [year, today, ledger, series, subscriptionSlugs, cardAccountIds, dismissedSuggestions],
  );

  if (!review || year === undefined) {
    if (!hasLoaded) {
      return (
        <div className="flex flex-col gap-2" role="status" aria-label="Loading year in review">
          <Skeleton className="h-8 w-48 rounded-lg" />
          {[0, 1, 2, 3, 4].map(i => <Skeleton key={i} className="h-11 w-full rounded-lg" />)}
        </div>
      );
    }
    return (
      <p className="font-sans text-sm text-muted-foreground">
        {unloaded.includes('transactions') ? 'Transactions did not load. Reload to try again.' : 'No spending recorded yet.'}
      </p>
    );
  }

  const yearOptions = years.map(y => ({ key: String(y), label: String(y) }));
  const onYear = (v: string) => setPicked(Number(v));
  const empty = review.income === 0 && review.spend === 0;
  const nw = review.netWorth;
  const th = 'py-2 font-normal';
  const biggest = review.biggestMonth ? `Biggest month: ${monthName(review.biggestMonth.key)} (${formatGBP(review.biggestMonth.spend)}).` : '';
  const quietest = review.quietestMonth ? `Quietest: ${monthName(review.quietestMonth.key)} (${formatGBP(review.quietestMonth.spend)}).` : '';

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="font-sans text-lg font-semibold">
          {year}
          {review.isPartial && <span className="font-normal text-muted-foreground"> so far ({review.monthsCovered} months)</span>}
        </h2>
        {years.length > MAX_PILLS ? (
          <Select value={String(year)} onValueChange={onYear}>
            <SelectTrigger aria-label="Year" className="h-11 w-28 font-mono text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              {yearOptions.map(o => <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>)}
            </SelectContent>
          </Select>
        ) : (
          <PillSwitch label="Year" options={yearOptions} value={String(year)} onChange={onYear} />
        )}
      </div>

      {empty ? (
        <p className="font-sans text-sm text-muted-foreground">Nothing recorded for {year}.</p>
      ) : (
        <>
          <p className="flex flex-wrap gap-x-6 gap-y-1 font-sans text-sm tabular-nums text-muted-foreground">
            <span>In <b className="font-mono font-semibold text-foreground">{formatGBP(review.income)}</b></span>
            <span>Out <b className="font-mono font-semibold text-foreground">{formatGBP(review.spend)}</b></span>
            <span>
              Kept <b className="font-mono font-semibold text-foreground">{formatGBP(review.net)}</b>
              {review.savingsRatePercent !== null && ` · ${review.savingsRatePercent}% of income`}
            </span>
          </p>

          {review.topCategories.length > 0 && (
            <section aria-label="Where it went" className="flex flex-col gap-1">
              <h3 className="font-sans text-sm font-semibold">Where it went</h3>
              <table className="w-full table-fixed text-sm tabular-nums">
                <thead>
                  <tr className="text-right text-xs text-muted-foreground">
                    <th scope="col" className={cn(th, 'text-left')}>Category</th>
                    <th scope="col" className={cn(th, 'w-28 pl-3')}>Spent</th>
                    <th scope="col" className={cn(th, 'w-24 pl-3')}>of spending</th>
                  </tr>
                </thead>
                <tbody>
                  {review.topCategories.map(c => (
                    <tr key={c.name} className="border-t border-border text-right">
                      <th scope="row" className="truncate py-2 text-left font-normal" title={c.name}>{c.name}</th>
                      <td className="py-2 pl-3 font-bold">{formatGBP(c.amount)}</td>
                      <td className="py-2 pl-3 text-muted-foreground">{c.sharePercent}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          {(review.topMerchants.length > 0 || review.peopleSpend > 0) && (
            <section aria-label="Top merchants" className="flex flex-col gap-1">
              <h3 className="font-sans text-sm font-semibold">Top merchants</h3>
              {review.topMerchants.length > 0 && (
                <table className="w-full table-fixed text-sm tabular-nums">
                  <thead>
                    <tr className="text-right text-xs text-muted-foreground">
                      <th scope="col" className={cn(th, 'text-left')}>Merchant</th>
                      <th scope="col" className={cn(th, 'hidden w-14 pl-3 sm:table-cell')}>Visits</th>
                      <th scope="col" className={cn(th, 'w-28 pl-3')}>Spent</th>
                      <th scope="col" className={cn(th, 'w-24 pl-3')}>of spending</th>
                    </tr>
                  </thead>
                  <tbody>
                    {review.topMerchants.map(m => (
                      <tr key={m.slug} className="border-t border-border text-right">
                        <th scope="row" className="truncate py-2 text-left font-normal" title={m.label}>{m.label}</th>
                        <td className="hidden py-2 pl-3 text-muted-foreground sm:table-cell">{m.visits}</td>
                        <td className="py-2 pl-3 font-bold">{formatGBP(m.spend)}</td>
                        <td className="py-2 pl-3 text-muted-foreground">{m.sharePercent}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {review.peopleSpend > 0 && (
                <p className="font-sans text-xs text-muted-foreground">
                  Payments to people ({formatGBP(review.peopleSpend)}) are not in this list.{' '}
                  <Link to={pathForIncome('people')} className={cn('inline-flex min-h-11 items-center rounded-sm underline underline-offset-2', focus)}>See People.</Link>
                </p>
              )}
              {review.topMerchants.length > 0 && (
                <Link
                  to={pathForTab('merchants')}
                  className={cn('inline-flex min-h-11 items-center self-start rounded-md font-sans text-sm font-bold text-primary', focus)}
                >
                  All {review.merchantCount} merchants
                </Link>
              )}
            </section>
          )}

          {(biggest || quietest) && (
            <p className="font-sans text-sm text-muted-foreground">{[biggest, quietest].filter(Boolean).join(' ')}</p>
          )}

          <p className="font-sans text-sm tabular-nums text-muted-foreground">
            <b className="font-sans font-semibold text-foreground">Spent at subscription merchants</b>{' '}
            {formatGBP(review.subscriptionSpend)}
            {review.subscriptionShareOfSpend !== null && ` · ${review.subscriptionShareOfSpend}% of spending`}
          </p>

          {nw && (
            <section aria-label="Net worth" className="flex flex-col gap-1">
              <p className="font-sans text-sm tabular-nums text-muted-foreground">
                <b className="font-sans font-semibold text-foreground">Net worth</b>{' '}
                {formatGBP(nw.start)} → {formatGBP(nw.end)} ({signedMoney(nw.change)}
                {nw.changePercent !== null && `, ${signedPct(nw.changePercent)}`})
              </p>
              {nw.milestones.length > 0 && (
                <ul className="font-sans text-sm text-muted-foreground">
                  {nw.milestones.map(m => (
                    <li key={`${m.month}-${m.kind}-${m.level}`}>
                      <span className="font-mono text-xs">{monthYear(m.month)}</span> {milestoneText(m)}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
