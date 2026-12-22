import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { canonicalMerchantName, detectBudgetDrift, isUncategorisedTransaction, netWorthChangeSince, resolveMerchant, toISODate } from '@/lib/finance';
import { settledBillIdsForCurrentMonth } from '@/lib/finance/bill-schedule';
import { deriveFinanceChangeSummary, topSpendingChanges, type FinanceChangeSummary } from '@/lib/finance/change-summary';
import { epochDay } from '@/lib/finance/dates';
import { deriveFinanceInsights } from '@/lib/finance/insights';
import { startOfMonth } from '@/lib/finance/history';
import { netWorthParts } from '@/lib/finance/net-worth';
import { safeToSpendUntilPayday } from '@/lib/finance/pacing';
import { paydaysPerYear } from '@/lib/finance/payday';
import type { PaidFields } from '@/lib/finance/recurring-detection';
import { detectSubscriptionLifecycles } from '@/lib/finance/subscription-lifecycle';
import { formatDayMonth } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { AskMoneyBar } from '../../components/AskMoneyBar';
import { MerchantAvatar } from '../../components/MerchantAvatar';
import { useFinanceData } from '../../FinanceDataContext';
import { billsThisMonth } from '../../finance-defaults';
import type { MockTransaction } from '../../finance-types';
import { newestTransactions } from '../../finance-rows';
import { pathForTab } from '../../surfaces';
import { describeTables } from '../../unloaded-tables';
import { useBalanceForecast } from '../../useBalanceForecast';
import { useFinanceAlerts } from '../../useFinanceAlerts';
import { useFinanceTotals } from '../../useFinanceTotals';
import { useMerchantLogos } from '../../useMerchantLogos';
import { useEverydayLedger, useSpendingLedger } from '../../useSpendingLedger';
import { formatGBP } from '../../utils/calculations';
import { daysUntilText } from '../income/overview-model';
import { PageHead } from '../PageHead';
import { AddPaymentSheet } from '../spending/AddPaymentSheet';
import { toCashRows } from '../spending/cash-flow-model';
import { useCategoryOptions } from '../spending/CategorySelect';
import type { ReviewLists } from '../spending/useReviewLists';
import { CARD, FIGURE, LINK } from '../ui';
import { CardUse, Fact, Kept, LeftToSpend, TransferCard } from './cards';
import { ComingUp } from './ComingUp';
import { needsYou, type NeedsYouItem } from './needs-you';
import { SafeToSpend } from './SafeToSpend';
import { dayLabel, keptMonths, signedGBP } from './today-model';

const monthName = new Intl.DateTimeFormat('en-GB', { month: 'long' });

/** Today: what is safe to spend, what needs a decision, and what lands next. */
export default function TodayPage({ review, toggleRecurringPaid, onUpdateTransactions, busy }: {
  review: ReviewLists;
  toggleRecurringPaid: (id: string, before?: PaidFields) => void;
  onUpdateTransactions: (list: MockTransaction[]) => void;
  busy: boolean;
}) {
  const { toast } = useToast();
  const categories = useCategoryOptions();
  const [adding, setAdding] = useState({ open: false, key: 0 });
  const { settings, mockTransactions, bankAccounts, goals, budgetCategories, recurrings, transactionFixes, dismissedSuggestions, hiddenSuggestionsFailed, unloaded } = useFinanceData();
  const { ledger, categoryLedger, exclusionsUnreliable } = useSpendingLedger();
  const everydayLedger = useEverydayLedger();
  const { nextPayday, currentMonth, spendingBudget, budgetFailed, daysRemainingInMonth, results } = useFinanceTotals();
  const today = toISODate(new Date());
  // One forecast for the page: the card, the Ask bar and the lists below share its bank matches.
  const balance = useBalanceForecast();
  const { forecast, payments } = balance;
  const noPayments = unloaded.includes('transactions');
  const noSetup = unloaded.includes('settings');
  // Without all three, a bill the bank has already taken would show as late or still to pay.
  const noBills = noPayments ? 'Payments did not load'
    : unloaded.includes('recurring_bills') ? 'Bills did not load'
    : !balance.ready ? 'Bills and payments did not refresh'
    : exclusionsUnreliable ? 'Transfers did not load' : null;
  // An empty account list or a missing payday would still add up to a figure, and a wrong one.
  const notReady = unloaded.includes('bank_accounts') ? 'Accounts did not load' : noSetup ? 'Your pay setup did not load' : noBills;
  const ready = notReady === null;
  const alerts = useFinanceAlerts(today, review);

  const safe = useMemo(
    () => (ready ? safeToSpendUntilPayday({ forecast, accounts: bankAccounts, today }) : null),
    [ready, forecast, bankAccounts, today],
  );
  const summary = useMemo(() => deriveFinanceChangeSummary(everydayLedger, today), [everydayLedger, today]);
  // Both read the whole ledger, and the alerts are a new list on every render, so they are kept apart from them.
  // Without the hidden list, a suggestion already dismissed would come back.
  const rebalance = useMemo(
    () => (hiddenSuggestionsFailed ? null : detectBudgetDrift(budgetCategories, categoryLedger, today, dismissedSuggestions)),
    [hiddenSuggestionsFailed, budgetCategories, categoryLedger, today, dismissedSuggestions],
  );
  const insights = useMemo(
    () => (hiddenSuggestionsFailed ? [] : deriveFinanceInsights(ledger, detectSubscriptionLifecycles(ledger, today).subscriptions, today, dismissedSuggestions)),
    [hiddenSuggestionsFailed, ledger, today, dismissedSuggestions],
  );
  const items = needsYou({ alerts, fixes: transactionFixes, rebalance, insights });
  const bills = useMemo(
    () => billsThisMonth(recurrings, currentMonth, settledBillIdsForCurrentMonth(
      recurrings, today, new Map([...payments].map(([id, payment]) => [id, payment.date] as const)),
    )),
    [recurrings, currentMonth, today, payments],
  );

  const kept = useMemo(() => keptMonths(toCashRows(categoryLedger), today), [categoryLedger, today]);

  const spent = summary.current.spending;
  const left = Math.round((spendingBudget - spent) * 100) / 100;
  // The forecast's payday first: it knows when this month's pay has already landed.
  const payDate = safe?.nextPayday ?? (nextPayday ? toISODate(nextPayday.date) : null);
  const pay = forecast.available === true && forecast.payModelled ? forecast.payPerPayday : results.netTakeHome / paydaysPerYear(settings.paydaySchedule);
  const payKnown = !noSetup && payDate !== null && pay > 0;

  const add = (payment: MockTransaction) => {
    onUpdateTransactions([payment, ...mockTransactions]);
    // An older payment is not among the recent ones, so nothing else here would show it was added.
    toast({ title: 'Payment added', description: `${payment.name}, ${signedGBP(-payment.amount, true)} on ${formatDayMonth(payment.date)}` });
  };

  return (
    // relative: the screen-reader words below are absolutely placed, and would otherwise stretch the page outside its scroller.
    <div className="relative flex min-w-0 flex-col gap-4 [container-type:inline-size]">
      <PageHead subtitle={null}>
        <Button type="button" onClick={() => setAdding(a => ({ open: true, key: a.key + 1 }))}>Add payment</Button>
      </PageHead>
      <AddPaymentSheet
        key={adding.key}
        open={adding.open}
        onOpenChange={open => setAdding(a => ({ ...a, open }))}
        onAdd={add}
        categories={categories}
        bankAccounts={bankAccounts}
        goals={goals}
      />
      <AskMoneyBar balance={{ ...balance, ready }} />

      {exclusionsUnreliable && (
        <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
          Transfers did not load, so spending may be wrong, and safe to spend and bills are not shown.
        </p>
      )}

      {/* The middle column comes first in the page, so a phone and a screen reader start with the two that matter most. */}
      <div className={cn(COLUMNS, 'grid items-start gap-4')}>
        <div className={cn(COLUMN, '[@container(min-width:48rem)]:row-span-2 [@container(min-width:64rem)]:row-span-1 [@container(min-width:64rem)]:col-start-2')}>
          <SafeToSpend
            safe={safe}
            today={today}
            unavailable={notReady ? `${notReady}, so there is no figure to trust yet.`
              : forecast.available === false && forecast.reason === 'unknown_balance' ? 'A current account has no balance to work from.'
              : 'Add a current account to see what is safe to spend.'}
          />
          <ComingUp forecast={forecast} notReady={notReady} bills={bills} noBills={noBills} today={today} busy={busy} onTogglePaid={toggleRecurringPaid} />
          <RecentPayments notLoaded={noPayments} />
        </div>

        <div className={cn(COLUMN, '[@container(min-width:64rem)]:col-start-3')}>
          <NeedsYou items={items} incomplete={unloaded.length > 0} />
          <TransferCard transfers={review.transfers} />
          <WhatChanged summary={summary} notLoaded={noPayments} />
        </div>

        <div className={cn(COLUMN, '[@container(min-width:48rem)]:col-start-2 [@container(min-width:64rem)]:col-start-1 [@container(min-width:64rem)]:row-start-1')}>
          {noPayments || !(spendingBudget > 0) ? (
            <Fact label={`Spent in ${monthName.format(new Date())}`} value={noPayments ? undefined : formatGBP(spent)}>
              {noPayments ? 'Payments did not load'
                : budgetFailed ? 'Budget did not load, so savings are included' : 'No spending budget set'}
            </Fact>
          ) : (
            <LeftToSpend
              left={left}
              spent={spent}
              budget={spendingBudget}
              detail={`${left < 0 ? 'over budget, ' : ''}${daysRemainingInMonth} ${daysRemainingInMonth === 1 ? 'day' : 'days'} left`}
            />
          )}
          <Fact label="Next pay" value={payKnown ? dayLabel(payDate) : undefined}>
            {noSetup ? 'Your pay setup did not load' : payKnown
              ? `${formatGBP(pay)} expected ${daysUntilText((epochDay(payDate) ?? 0) - (epochDay(today) ?? 0))}`
              : 'Set your salary and pay day in Income & tax'}
          </Fact>
          <Kept months={kept} notReady={noPayments ? 'Payments did not load' : exclusionsUnreliable ? 'Transfers did not load' : null} />
          <CardUse />
          <NetWorth today={today} />
        </div>
      </div>
    </div>
  );
}

/** One column on a phone, two on a tablet, three on a wide screen. */
const COLUMNS = 'grid-cols-[minmax(0,1fr)] [@container(min-width:48rem)]:grid-cols-[minmax(0,1fr)_19rem] [@container(min-width:48rem)]:grid-rows-[auto_1fr] [@container(min-width:64rem)]:grid-cols-[16rem_minmax(0,1fr)_17.5rem]';
/** On a phone the columns dissolve, and `-order-*` on three cards lifts what needs a decision above the lists. */
const COLUMN = 'contents [@container(min-width:48rem)]:flex min-w-0 flex-col gap-4';

const DOT = { critical: 'bg-destructive', warning: 'bg-chart-4', info: 'bg-muted-foreground' } as const;
const SAID = { critical: 'Urgent: ', warning: 'Check: ', info: '' } as const;
const SHOWN = 5;

function NeedsYou({ items, incomplete }: { items: NeedsYouItem[]; incomplete: boolean }) {
  const { dismissSuggestion } = useFinanceData();
  const [all, setAll] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = all ? items : items.slice(0, SHOWN);

  return (
    <section aria-label="Needs you" className={cn(CARD, '-order-2 flex min-w-0 flex-col gap-2 p-5')}>
      <div className="flex items-center justify-between gap-3">
        <h2 ref={heading} tabIndex={-1} className="text-base font-bold outline-none">Needs you</h2>
        {items.length > 0 && <span className="grid h-6 min-w-6 place-items-center rounded-full bg-muted px-2 text-xs font-bold tabular-nums">{items.length}</span>}
      </div>
      {items.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          {!incomplete && <Check className="size-4 shrink-0 text-positive" aria-hidden="true" />}
          {incomplete ? 'Suggestions may be missing until everything loads.' : 'All caught up.'}
        </p>
      ) : (
        <ul className="flex flex-col">
          {shown.map(item => (
            <li key={item.key} className="flex items-center gap-3 border-t border-border py-2 first:border-t-0">
              <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', DOT[item.severity])} />
              <span className="flex min-w-0 flex-1 flex-col text-sm [overflow-wrap:anywhere]">
                <span><span className="sr-only">{SAID[item.severity]}</span>{item.title}</span>
                <span className="text-xs text-muted-foreground">{item.detail}</span>
              </span>
              <span className="flex shrink-0 items-center">
                <Link to={item.to} aria-label={`${item.action}: ${item.title}`} className={LINK}>{item.action}</Link>
                {item.dismiss && (
                  <button
                    type="button"
                    aria-label={`Hide: ${item.title}`}
                    // The row goes with its button, so focus moves to the heading rather than to nothing.
                    onClick={() => { void dismissSuggestion(item.dismiss!); heading.current?.focus(); }}
                    className="-my-2 -mr-3 inline-grid size-11 place-items-center rounded-lg text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {items.length > SHOWN && (
        <button type="button" aria-expanded={all} onClick={() => setAll(v => !v)} className={cn(LINK, 'self-start')}>
          {all ? 'Show fewer' : `${items.length - SHOWN} more`}
        </button>
      )}
    </section>
  );
}

const changeTone = (change: number) => change < 0 ? 'text-positive' : change > 0 ? 'text-destructive' : 'text-muted-foreground';

function WhatChanged({ summary, notLoaded }: { summary: FinanceChangeSummary; notLoaded: boolean }) {
  const { top, rest } = topSpendingChanges(summary, 4);
  const rows = rest ? [...top, rest] : top;
  return (
    <section aria-label="What changed" className={cn(CARD, 'flex min-w-0 flex-col gap-2 p-5')}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-bold">What changed</h2>
        <Link to={pathForTab('cash-flow')} className={LINK}>Cash flow →</Link>
      </div>
      {notLoaded || rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{notLoaded ? 'Payments did not load.' : 'Nothing spent this month or last yet.'}</p>
      ) : !summary.hasComparison ? (
        <p className="text-sm text-muted-foreground">No payments for {summary.previousPeriod.label} to compare with. Import a statement for that month to see changes.</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs text-muted-foreground">
              <th scope="col" className="py-2 text-left font-normal">{summary.currentPeriod.label}</th>
              <th scope="col" className="py-2 pl-3 text-right font-normal">Now, and change</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <ChangeRow key={row.category} name={isUncategorisedTransaction(row) ? 'No category' : row.category} was={row.previous} now={row.current} change={row.change} tone={changeTone(row.change)} />
            ))}
          </tbody>
          <tfoot>
            <ChangeRow name="All spending" was={summary.previous.spending} now={summary.current.spending} change={summary.deltas.spending} />
          </tfoot>
        </table>
      )}
    </section>
  );
}

function ChangeRow({ name, was, now, change, tone }: { name: string; was: number; now: number; change: number; tone?: string }) {
  return (
    <tr className="border-t border-border align-top">
      <th scope="row" className="py-3 text-left font-normal">
        <span className="flex min-w-0 flex-col">
          <span className="font-bold [overflow-wrap:anywhere]">{name}</span>
          <span className="text-xs text-muted-foreground">was {formatGBP(was)}</span>
        </span>
      </th>
      <td className="whitespace-nowrap py-3 pl-3 text-right tabular-nums">
        <span className="flex flex-col">
          <span className="font-bold">{formatGBP(now)}</span>
          <span className={cn('text-xs', tone)}>{signedGBP(change, true)}</span>
        </span>
      </td>
    </tr>
  );
}

function RecentPayments({ notLoaded }: { notLoaded: boolean }) {
  const { mockTransactions, bankAccounts } = useFinanceData();
  const logos = useMerchantLogos();
  const rows = useMemo(() => newestTransactions(mockTransactions), [mockTransactions]);
  const accountById = useMemo(() => new Map(bankAccounts.map(a => [a.id, a])), [bankAccounts]);

  return (
    <section aria-label="Recent payments" className={cn(CARD, 'flex min-w-0 flex-col gap-2 p-5 sm:p-6 [container-type:inline-size]')}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-bold">Recent payments</h2>
        <Link to={pathForTab('transactions')} className={LINK}>All payments →</Link>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {notLoaded ? 'Payments did not load.' : 'No payments yet. Link a bank or import a statement and they show here.'}
        </p>
      ) : (
        <table className="w-full table-fixed text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th scope="col" className="py-2 font-normal">Payment</th>
              <th scope="col" className="hidden w-40 py-2 pl-3 font-normal [@container(min-width:38rem)]:table-cell">Category</th>
              <th scope="col" className="hidden w-28 py-2 pl-3 font-normal [@container(min-width:30rem)]:table-cell">Date</th>
              <th scope="col" className="w-24 py-2 pl-3 text-right font-normal [@container(min-width:30rem)]:w-28">Amount</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(tx => {
              const source = tx.merchant || tx.name;
              const account = accountById.get(tx.bankAccountId || tx.accountId || '')?.name;
              const day = dayLabel(tx.date.slice(0, 10));
              return (
                <tr key={tx.id} className="border-t border-border">
                  <th scope="row" className="py-1 text-left font-normal">
                    <Link
                      to={`${pathForTab('transactions')}?tx=${encodeURIComponent(tx.id)}`}
                      className="flex min-h-11 min-w-0 items-center gap-3 rounded-lg py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(hover:hover)_and_(pointer:fine)]:hover:underline underline-offset-4"
                    >
                      <MerchantAvatar merchant={tx.merchant} fallbackName={tx.name} category={tx.category} isIncome={tx.amount < 0} cachedLogo={source ? logos.get(resolveMerchant(source).slug) : undefined} className="size-9" />
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate font-bold">{canonicalMerchantName(source)}</span>
                        <span className="truncate text-xs text-muted-foreground">
                          <span className="[@container(min-width:30rem)]:hidden">{day}{account ? ' · ' : ''}</span>{account}
                        </span>
                      </span>
                    </Link>
                  </th>
                  <td className="hidden py-3 pl-3 [@container(min-width:38rem)]:table-cell">
                    <span className="inline-block max-w-full truncate rounded-full bg-muted px-2 py-1 align-middle text-xs font-bold text-muted-foreground">{isUncategorisedTransaction(tx) ? 'No category' : tx.category}</span>
                  </td>
                  <td className="hidden py-3 pl-3 [@container(min-width:30rem)]:table-cell">{day}</td>
                  <td className={cn('whitespace-nowrap py-3 pl-2 text-right tabular-nums', tx.amount < 0 && 'font-bold text-positive')}>
                    {tx.amount < 0 ? signedGBP(-tx.amount, true) : formatGBP(tx.amount)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

function NetWorth({ today }: { today: string }) {
  const { bankAccounts, debts, investmentHoldings, netWorthHistory, unloaded } = useFinanceData();
  const missing = unloaded.filter(table => ['bank_accounts', 'debts', 'investment_holdings'].includes(table));
  const parts = useMemo(() => netWorthParts(bankAccounts, debts, investmentHoldings), [bankAccounts, debts, investmentHoldings]);
  const change = useMemo(() => netWorthChangeSince(netWorthHistory, startOfMonth(today)), [netWorthHistory, today]);
  const loans = debts.filter(d => d.type !== 'student' && d.balance > 0);
  const rows: [string, number][] = [
    ['Cash', parts.cash],
    ['Investments', parts.investments],
    ['Pension', parts.pension],
    ['Cards', parts.cards],
    [loans.length === 1 ? loans[0].name : 'Loans', -parts.loans],
  ];

  return (
    <section aria-label="Net worth" className={cn(CARD, 'flex min-w-0 flex-col gap-2 p-5')}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-bold">Net worth</h2>
        <Link to={pathForTab('accounts')} className={LINK}>Open →</Link>
      </div>
      {missing.length > 0 ? (
        <p className="text-sm text-muted-foreground">Not loaded: {describeTables(missing)}. There is no total until they are.</p>
      ) : (
        <>
          <span className={cn(FIGURE, 'text-3xl')}>{signedGBP(parts.total)}</span>
          <dl className="text-sm">
            {rows.filter(([, amount], i) => i === 0 || amount !== 0).map(([label, amount]) => (
              <div key={label} className="flex justify-between gap-3 border-b border-border py-3">
                <dt className="min-w-0 truncate text-muted-foreground">{label}</dt>
                <dd className="shrink-0 font-bold tabular-nums">{signedGBP(amount)}</dd>
              </div>
            ))}
            {change.previous && (
              <div className="flex justify-between gap-3 py-3">
                <dt className="min-w-0 text-muted-foreground">
                  Since {formatDayMonth(change.previous.capturedOn)}
                  {parts.studentLoan > 0 && <span className="block text-xs">student loan included</span>}
                </dt>
                <dd className={cn('shrink-0 font-bold tabular-nums', change.absolute > 0 && 'text-positive', change.absolute < 0 && 'text-destructive')}>{signedGBP(change.absolute, true)}</dd>
              </div>
            )}
          </dl>
          {parts.studentLoan > 0 && <p className="text-xs text-muted-foreground">Student loan of {formatGBP(parts.studentLoan)} left out of the total.</p>}
        </>
      )}
    </section>
  );
}
