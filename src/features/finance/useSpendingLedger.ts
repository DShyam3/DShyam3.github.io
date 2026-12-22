/**
 * The ledger every income and spending figure is summed from.
 *
 * Money moved between the owner's own accounts is neither income nor
 * spending, so confirmed transfers drop out here: both legs of a confirmed
 * pair, and single legs whose other side sits in an account not tracked
 * here. Each surface used to decide this for itself, and only Cash Flow did,
 * so the same month could show two different spending totals depending on
 * where you looked.
 *
 * Only figures read from this. Lists of transactions keep every row -- a
 * transfer still happened, it just was not spending.
 */

import { useMemo } from 'react';
import { withoutSavings } from '@/lib/finance/savings-payments';
import { useFinanceData } from './FinanceDataContext';
import type { MockTransaction } from './finance-types';

export function useSpendingLedger(): {
  ledger: MockTransaction[];
  /** The same money, with a split payment as its parts: what every figure by category reads. */
  categoryLedger: (MockTransaction & { partOf?: string })[];
  /** True when the exclusions could not load, so totals may count transfers. */
  exclusionsUnreliable: boolean;
} {
  const { spendingLedger, categoryLedger, transferExclusionsFailed } = useFinanceData();

  return { ledger: spendingLedger, categoryLedger, exclusionsUnreliable: transferExclusionsFailed };
}

/** The spending ledger less money put into savings: what to measure against the needs and wants budget. */
export function useEverydayLedger(): MockTransaction[] {
  const { categoryLedger, budgetCategories } = useFinanceData();
  return useMemo(() => withoutSavings(categoryLedger, budgetCategories), [categoryLedger, budgetCategories]);
}
