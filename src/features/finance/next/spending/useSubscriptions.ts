import { useMemo } from 'react';
import { toISODate } from '@/lib/finance/dates';
import type { RecurringCandidate } from '@/lib/finance/recurring-detection';
import { subscriptionsOf, type Subscription } from '@/lib/finance/subscriptions';
import type { MockTransaction, RecurringBill } from '@/lib/finance/types';
import { useFinanceData } from '../../FinanceDataContext';
import { useSpendingLedger } from '../../useSpendingLedger';

/** Every subscription, saved or found. Bills and Subscriptions both read this, so their totals are one figure. */
export function useSubscriptions(
  bills: readonly RecurringBill[],
  paidByBill: ReadonlyMap<string, readonly MockTransaction[]>,
  candidates: readonly RecurringCandidate[],
  /** Suggestions that look like a saved bill under a new name: Bills joins those. */
  likeBill: ReadonlyMap<string, RecurringBill>,
): Subscription[] {
  const { mockTransactions, transferExcludedIds } = useFinanceData();
  const { ledger } = useSpendingLedger();
  const today = toISODate(new Date());
  return useMemo(() => subscriptionsOf({
    bills, paidByBill, candidates, likeBill, ledger, today,
    all: mockTransactions.filter(row => !transferExcludedIds.has(row.id)),
  }), [bills, paidByBill, candidates, likeBill, ledger, mockTransactions, transferExcludedIds, today]);
}
