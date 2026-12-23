import { describe, expect, it } from 'vitest';
import { withoutSavings } from './savings-payments';

const budgets = [
  { name: 'Food', group: 'needs' as const, items: [{ name: 'Groceries' }] },
  { name: 'Holidays', group: 'wants' as const, items: [{ name: 'Short term' }] },
  { name: 'Savings', group: 'savings' as const, items: [{ name: 'Lifetime ISA' }, { name: 'Short term' }] },
];
const left = (rows: { category?: string | null; amount: number }[]) => withoutSavings(rows, budgets).map(r => r.amount);

describe('withoutSavings', () => {
  it('leaves out payments filed under a savings budget or one of its lines', () => {
    expect(left([
      { category: 'Lifetime ISA', amount: 400 },
      { category: ' savings ', amount: 50 },
      { category: 'Groceries', amount: 30 },
      { category: null, amount: 7 },
      { amount: 8 },
    ])).toEqual([30, 7, 8]);
  });

  it('keeps money in, and a name a spending budget uses too', () => {
    expect(left([{ category: 'Savings', amount: -20 }, { category: 'Short term', amount: 9 }])).toEqual([-20, 9]);
  });

  it('keeps uncategorised payments when a savings line has no name yet', () => {
    expect(withoutSavings([{ category: null, amount: 5 }], [{ name: 'Savings', group: 'savings', items: [{ name: ' ' }] }])).toHaveLength(1);
  });

  it('takes a payment with no category for Other, as the budgets do', () => {
    expect(withoutSavings([{ category: null, amount: 5 }], [{ name: 'Pots', group: 'savings', items: [{ name: 'Other' }] }])).toEqual([]);
  });

  it('keeps everything when no budget has loaded', () => {
    expect(withoutSavings([{ category: 'Savings', amount: 5 }], [])).toHaveLength(1);
  });
});
