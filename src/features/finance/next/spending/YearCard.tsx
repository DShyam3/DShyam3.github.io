import { useMemo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { formatGBP, formatWholeGBP } from '@/features/finance/utils/calculations';
import type { CashFlowMonth } from '@/lib/finance/cash-flow';
import { financeYearReview } from '@/lib/finance/finance-year-review';
import { holdingsMarketValue } from '@/lib/finance/net-worth';
import { reconstructNetWorthHistory } from '@/lib/finance/net-worth-history';
import { cardAccountIdsOf } from '@/lib/finance/people';
import { detectSubscriptionLifecycles, subscriptionPayments } from '@/lib/finance/subscription-lifecycle';
import { useFinanceData } from '../../FinanceDataContext';
import { MONTH_NAMES } from '../../finance-defaults';
import { pathForTab } from '../../surfaces';
import { useSpendingLedger } from '../../useSpendingLedger';
import { ThingName } from '../links/pieces';
import { keyOf } from '../links/things';
import { LineFace, LINK, OpenRow } from '../ui';
import { bestMonth, netWorthStepPassed } from './cash-flow-model';

/** A name that opens its card, in a line of words. */
const NAME = 'underline decoration-border';

const NET_WORTH_LISTS = ['bank_accounts', 'investment_holdings', 'debts', 'net_worth_history'];

/** One calendar year folded to a line, and in a few when open. `months` are that year's, from monthlyCashFlow. */
export function YearCard({ year, months, today, open, onToggle }: {
  year: number;
  months: readonly CashFlowMonth[];
  today: string;
  open: boolean;
  onToggle: () => void;
}) {
  const { bankAccounts, mockTransactions, investmentHoldings, debts, netWorthHistory, unloaded, dismissedSuggestions } = useFinanceData();
  const { ledger, categoryLedger } = useSpendingLedger();

  const series = useMemo(
    () => reconstructNetWorthHistory({
      accounts: bankAccounts,
      allTransactions: mockTransactions,
      holdingsValue: holdingsMarketValue(investmentHoldings),
      debts,
      snapshots: netWorthHistory,
      includeStudentLoan: false,
      today,
    }).series,
    [bankAccounts, mockTransactions, investmentHoldings, debts, netWorthHistory, today],
  );
  const subscriptionPaymentIds = useMemo(
    () => new Set(detectSubscriptionLifecycles(subscriptionPayments(ledger), today).subscriptions.flatMap(s => s.paymentIds)),
    [ledger, today],
  );
  const review = useMemo(
    () => financeYearReview({
      year, today, ledger: categoryLedger, payments: ledger, netWorthSeries: series,
      subscriptionPaymentIds, cardAccountIds: cardAccountIdsOf(bankAccounts), dismissed: dismissedSuggestions,
    }),
    [year, today, categoryLedger, ledger, series, subscriptionPaymentIds, bankAccounts, dismissedSuggestions],
  );

  const best = bestMonth(months);
  const dearest = review.biggestMonth;
  const worthFailed = NET_WORTH_LISTS.some(list => unloaded.includes(list));
  const passed = worthFailed ? null : netWorthStepPassed(series, year, today.slice(0, 7));
  const monthName = (key: string) => MONTH_NAMES[Number(key.slice(5, 7)) - 1];
  const top = review.topMerchants[0];

  const lines: [string, ReactNode][] = [];
  if (dearest) lines.push(['Dearest month', <><ThingName thing={keyOf('month', dearest.key)} className={NAME}>{monthName(dearest.key)}</ThingName>, {formatWholeGBP(dearest.spend)} out</>]);
  if (worthFailed) lines.push(['Net worth', 'did not load']);
  else if (review.netWorth) lines.push(['Net worth', `${formatWholeGBP(review.netWorth.start)} to ${formatWholeGBP(review.netWorth.end)}`]);
  if (passed) lines.push(['Passed', `${formatWholeGBP(passed.step)} in ${monthName(passed.month)}`]);
  lines.push(['Subscriptions', formatGBP(review.subscriptionSpend)]);
  if (top) lines.push(['Top merchant', <><ThingName thing={keyOf('shop', top.slug)} className={NAME}>{top.label}</ThingName>, {formatGBP(top.spend)}</>]);
  if (review.peopleSpend > 0) lines.push(['Paid to people', formatGBP(review.peopleSpend)]);

  return (
    <OpenRow
      plain
      open={open}
      onToggle={onToggle}
      face={<LineFace name={`${year} in review${review.isPartial ? ', so far' : ''}`} note={best ? `Best month ${MONTH_NAMES[best.month]}, ${formatWholeGBP(best.net)} kept` : `${lines.length} ${lines.length === 1 ? 'figure' : 'figures'}`} />}
    >
      <Link to={pathForTab('merchants')} className={LINK}>Shops →</Link>
      <dl className="m-0 text-sm">
        {lines.map(([term, value]) => (
          <div key={term} className="flex flex-wrap items-center justify-between gap-x-4 border-t border-border py-2 first:border-t-0">
            <dt className="text-muted-foreground">{term}</dt>
            <dd className="m-0 ml-auto min-w-0 break-words text-right font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </OpenRow>
  );
}
