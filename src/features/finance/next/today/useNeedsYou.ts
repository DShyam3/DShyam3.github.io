import { useMemo } from 'react';
import { detectBudgetDrift } from '@/lib/finance';
import { monthlyCashFlow } from '@/lib/finance/cash-flow';
import { dateReminders } from '@/lib/finance/date-reminders';
import { addMonths } from '@/lib/finance/dates';
import { deriveFinanceInsights } from '@/lib/finance/insights';
import { billsToAsk } from '@/lib/finance/month-money';
import { payInReminders } from '@/lib/finance/pay-in-waiver';
import { detectSubscriptionLifecycles } from '@/lib/finance/subscription-lifecycle';
import { useFinanceData } from '../../FinanceDataContext';
import type { TrueLayerConnection } from '../../finance-types';
import { useFinanceAlerts } from '../../useFinanceAlerts';
import { useSpendingLedger } from '../../useSpendingLedger';
import { banksBehind, banksShortOf, lastPayments } from '../accounts/accounts-model';
import { toCashRows } from '../spending/cash-flow-model';
import type { ReviewLists } from '../spending/useReviewLists';
import { monthReady, needsYou } from './needs-you';
import type { useSafeToSpend } from './useSafeToSpend';

/** What Finance wants decided, and the bills it asks about. Its own Today and the site's read this one list. `connections` is undefined while not known. */
export function useNeedsYou(review: ReviewLists, connections: readonly TrueLayerConnection[] | undefined, { forecast, today, notReady }: ReturnType<typeof useSafeToSpend>) {
  const { bankAccounts, budgetCategories, recurrings, memberships, debts, mockTransactions, transactionFixes, dismissedSuggestions, hiddenSuggestionsFailed, unloaded } = useFinanceData();
  const { ledger, categoryLedger, exclusionsUnreliable } = useSpendingLedger();
  const asksBills = notReady === null && forecast.available === true;
  const alerts = useFinanceAlerts(today, review);
  const asks = asksBills ? billsToAsk(forecast, today) : [];
  // With no list of what was put off, one already dismissed would come back.
  const dates = hiddenSuggestionsFailed ? [] : dateReminders({
    memberships: unloaded.includes('memberships') ? [] : memberships,
    accounts: unloaded.includes('bank_accounts') ? [] : bankAccounts,
    debts: unloaded.includes('debts') ? [] : debts,
  }, today)
    // A bill of the same name being asked about today says it already.
    .filter(date => date.kind === 'rate' || !asks.some(ask => recurrings.some(bill => bill.id === ask.billId && bill.name.trim().toLowerCase() === date.name.trim().toLowerCase())));

  // These read the whole ledger, and the alerts are a new list on every render, so they are kept apart from them.
  // Without the hidden list, a suggestion already dismissed would come back. Budgets hides its card too while own transfers may be counted as spending.
  const rebalance = useMemo(
    () => (hiddenSuggestionsFailed || exclusionsUnreliable ? null : detectBudgetDrift(budgetCategories, categoryLedger, today, dismissedSuggestions)),
    [hiddenSuggestionsFailed, exclusionsUnreliable, budgetCategories, categoryLedger, today, dismissedSuggestions],
  );
  const insights = useMemo(
    () => (hiddenSuggestionsFailed ? [] : deriveFinanceInsights(ledger, detectSubscriptionLifecycles(ledger, today).subscriptions, today, dismissedSuggestions)),
    [hiddenSuggestionsFailed, ledger, today, dismissedSuggestions],
  );

  const thisMonth = today.slice(0, 7);
  const lastMonth = addMonths(thisMonth, -1);
  // Own transfers counted as spending would make a wrong month of it.
  const cash = useMemo(
    () => (hiddenSuggestionsFailed || exclusionsUnreliable ? [] : monthlyCashFlow(toCashRows(categoryLedger), addMonths(thisMonth, -13), lastMonth, thisMonth)),
    [hiddenSuggestionsFailed, exclusionsUnreliable, categoryLedger, thisMonth, lastMonth],
  );
  // With the banks or the accounts not known, a month missing payments would be called ready.
  const short = useMemo(
    () => (connections && notReady === null ? banksShortOf(lastMonth, connections, bankAccounts, lastPayments(mockTransactions, today)) : null),
    [connections, notReady, lastMonth, bankAccounts, mockTransactions, today],
  );
  const payIns = useMemo(
    () => (unloaded.includes('bank_accounts') || unloaded.includes('transactions')
      ? []
      : payInReminders(bankAccounts, mockTransactions, today)),
    [unloaded, bankAccounts, mockTransactions, today],
  );

  return { asks, items: needsYou({ alerts, dates, payIns, dismissed: dismissedSuggestions, fixes: transactionFixes, rebalance, insights, asksBills, today, behind: banksBehind(connections ?? [], bankAccounts, Date.now()), month: short && monthReady(cash, short, today), forecast: notReady === null ? forecast : null }) };
}
