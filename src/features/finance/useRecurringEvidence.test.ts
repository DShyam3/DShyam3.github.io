import { describe, expect, it, vi } from 'vitest';

vi.mock('./FinanceDataContext', () => ({ useFinanceData: vi.fn() }));

import type { MockTransaction, RecurringBill } from './finance-types';
import { matchBills } from './useRecurringEvidence';

describe('matchBills', () => {
  const bills = [] as RecurringBill[];
  const ledger = [] as MockTransaction[];

  it('answers from the last match only while the rows, the bills and the day are the same', () => {
    const first = matchBills(ledger, bills, '2026-12-14');
    expect(matchBills(ledger, bills, '2026-12-14')).toBe(first);
    expect(matchBills(ledger, bills, '2026-12-15')).not.toBe(first);
    expect(matchBills(ledger, [...bills], '2026-12-15')).not.toBe(first);
    expect(matchBills([...ledger], bills, '2026-12-14')).not.toBe(first);
  });
});
