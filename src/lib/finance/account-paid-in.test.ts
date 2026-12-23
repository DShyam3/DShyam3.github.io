import { describe, expect, it } from 'vitest';
import { paidIn } from './account-paid-in';
import { summarizeAccountSpend } from './account-spend';
import type { MockTransaction } from './types';

const tx = (id: string, date: string, amount: number, bankAccountId = 'saver'): MockTransaction =>
  ({ id, date, amount, bankAccountId, name: id, category: '', isReviewed: true });

const rows = [
  tx('interest-oct', '2026-10-31', -4.1),
  tx('move-in', '2026-10-05', -300),
  tx('interest-dec', '2026-12-01', -4.2),
  tx('employer', '2026-12-20', -150.25),
  tx('taken-out', '2026-12-21', 80),
  tx('elsewhere', '2026-12-22', -999, 'other'),
];
const total = (own: ReadonlySet<string>) => summarizeAccountSpend(paidIn(rows, 'saver', own), { today: new Date(2026, 11, 23) });

describe('paidIn', () => {
  it('totals each month from the first money in to today, without the owner\'s own transfers', () => {
    const summary = total(new Set(['move-in']));
    expect(summary.monthly.map(m => [m.key, m.spend])).toEqual([['2026-10', 4.1], ['2026-11', 0], ['2026-12', 154.45]]);
    expect(summary.allTimeSpend).toBe(158.55);
  });

  it('counts a payment in that is not one of the owner\'s own', () => {
    expect(total(new Set()).monthly[0]).toMatchObject({ key: '2026-10', spend: 304.1, txCount: 2 });
  });

  it('is empty when only own transfers came in, and leaves the rows as they were', () => {
    expect(paidIn(rows, 'saver', new Set(['interest-oct', 'move-in', 'interest-dec', 'employer']))).toEqual([]);
    expect(rows[0]!.amount).toBe(-4.1);
  });

  it('reads an account named by the older field', () => {
    expect(paidIn([{ ...tx('a', '2026-12-01', -5), bankAccountId: undefined, accountId: 'saver' }], 'saver', new Set())).toHaveLength(1);
  });
});
