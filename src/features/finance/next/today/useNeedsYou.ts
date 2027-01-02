import { useMemo } from 'react';
import { detectBudgetDrift } from '@/lib/finance';
import { dateReminders } from '@/lib/finance/date-reminders';
import { deriveFinanceInsights } from '@/lib/finance/insights';
import { billsToAsk } from '@/lib/finance/month-money';
import { detectSubscriptionLifecycles } from '@/lib/finance/subscription-lifecycle';
import { useFinanceData } from '../../FinanceDataContext';
import type { TrueLayerConnection } from '../../finance-types';
import { useFinanceAlerts } from '../../useFinanceAlerts';
import { useSpendingLedger } from '../../useSpendingLedger';
import { banksBehind } from '../accounts/accounts-model';
import type { ReviewLists } from '../spending/useReviewLists';
import { needsYou } from './needs-you';
import type { useSafeToSpend } from './useSafeToSpend';

/** What Finance wants decided, and the bills it asks about. Its own Today and the site's read this one list. */
export function useNeedsYou(review: ReviewLists, connections: readonly TrueLayerConnection[], { forecast, today, notReady }: ReturnType<typeof useSafeToSpend>) {
  const { bankAccounts, budgetCategories, recurrings, memberships, debts, transactionFixes, dismissedSuggestions, hiddenSuggestionsFailed, unloaded } = useFinanceData();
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

  return { asks, items: needsYou({ alerts, dates, dismissed: dismissedSuggestions, fixes: transactionFixes, rebalance, insights, asksBills, today, behind: banksBehind(connections, bankAccounts, Date.now()), forecast: notReady === null ? forecast : null }) };
}
