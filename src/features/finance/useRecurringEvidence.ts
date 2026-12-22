/**
 * The bank payments matching each recurring bill, newest first, keyed by bill id.
 *
 * One implementation for the Recurrings tab (and its calendar) and for the
 * forecast, so the two never disagree about which bills the bank shows as
 * paid. Empty while recurring data loads, and while transfers fail to load: a
 * transfer left in the ledger could otherwise be read as a bill payment.
 *
 * `recurringPayments` scans the whole ledger once per bill, so callers
 * pass `enabled` and it runs only for the view that shows it.
 */

import { useMemo } from 'react';
import { toISODate } from '@/lib/finance/dates';
import { recurringPayments } from '@/lib/finance/recurring-detection';
import { useFinanceData } from './FinanceDataContext';
import { useSpendingLedger } from './useSpendingLedger';
import type { MockTransaction } from './finance-types';

export function useRecurringEvidence(enabled: boolean): ReadonlyMap<string, readonly MockTransaction[]> {
  const { allRecurrings, recurringDataReady } = useFinanceData();
  const { ledger, exclusionsUnreliable } = useSpendingLedger();
  const today = toISODate(new Date());

  return useMemo(
    () => new Map((enabled && recurringDataReady && !exclusionsUnreliable ? allRecurrings : []).flatMap(bill => {
      const payments = recurringPayments(ledger, bill, today);
      return payments.length > 0 ? [[bill.id, payments] as const] : [];
    })),
    [enabled, recurringDataReady, exclusionsUnreliable, allRecurrings, ledger, today],
  );
}
