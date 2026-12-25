/**
 * The bank payments matching each recurring bill, newest first, keyed by bill id.
 *
 * One implementation for the Recurrings tab (and its calendar) and for the
 * forecast, so the two never disagree about which bills the bank shows as
 * paid. Empty while recurring data loads, and while transfers fail to load: a
 * transfer left in the ledger could otherwise be read as a bill payment.
 *
 * `recurringPayments` scans the whole ledger once per bill, so the last answer for
 * a ledger is kept for every caller (a page and the card over it both ask), and callers
 * pass `enabled` and it runs only for the view that shows it.
 */

import { useMemo } from 'react';
import { toISODate } from '@/lib/finance/dates';
import { recurringPayments } from '@/lib/finance/recurring-detection';
import { useFinanceData } from './FinanceDataContext';
import { useSpendingLedger } from './useSpendingLedger';
import type { MockTransaction, RecurringBill } from './finance-types';

type Evidence = ReadonlyMap<string, readonly MockTransaction[]>;
const matched = new WeakMap<readonly MockTransaction[], { bills: readonly RecurringBill[]; today: string; evidence: Evidence }>();

/** The payments that match each bill, worked out once for the same rows and day. */
export function matchBills(ledger: readonly MockTransaction[], bills: readonly RecurringBill[], today: string): Evidence {
  const last = matched.get(ledger);
  if (last && last.bills === bills && last.today === today) return last.evidence;
  const evidence = new Map(bills.flatMap(bill => {
    const payments = recurringPayments(ledger, bill, today);
    return payments.length > 0 ? [[bill.id, payments] as const] : [];
  }));
  matched.set(ledger, { bills, today, evidence });
  return evidence;
}

const NONE: Evidence = new Map();

export function useRecurringEvidence(enabled: boolean): Evidence {
  const { allRecurrings, recurringDataReady } = useFinanceData();
  const { ledger, exclusionsUnreliable } = useSpendingLedger();
  const today = toISODate(new Date());

  return useMemo(
    () => (enabled && recurringDataReady && !exclusionsUnreliable ? matchBills(ledger, allRecurrings, today) : NONE),
    [enabled, recurringDataReady, exclusionsUnreliable, allRecurrings, ledger, today],
  );
}
