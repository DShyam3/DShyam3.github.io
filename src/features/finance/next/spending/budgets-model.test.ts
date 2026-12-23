import { describe, expect, it } from 'vitest';
import { buildBudgets, datedBudgets } from '@/lib/finance/budget-carry';
import type { BudgetCategory, MockTransaction } from '../../finance-types';
import { amountIn, asTyped, effectOf, glance, inOrder, lineAmount, pounds, signed, withCategory, withLine } from './budgets-model';

const food: BudgetCategory = { id: 'food', name: 'Food', budgeted: 300, group: 'needs', items: [{ id: 'g', name: 'Groceries', budgeted: 0, spent: 250 }], history: [{ from: '2026-11', amount: 300 }] };
const pots: BudgetCategory = { id: 'pots', name: 'Pots', budgeted: 0, group: 'savings', items: [] };
const paid = (id: string, date: string, category: string, amount: number): MockTransaction => ({ id, date, name: 'Corner Pantry', amount, category, isReviewed: true });

describe('changing the list', () => {
  it('renames without touching the amount, which may have changed since the form opened', () => {
    const [next] = withCategory([{ ...food, budgeted: 320 }], food, { name: 'Food shop', group: 'needs', emoji: '🥕' });
    expect(next).toMatchObject({ id: 'food', name: 'Food shop', budgeted: 320, items: food.items });
  });
  it('adds one with the amount typed, or nothing', () => {
    expect(withCategory([food], null, { name: 'Pets', group: 'needs', budgeted: 40 })[1]).toMatchObject({ name: 'Pets', budgeted: 40, items: [] });
    expect(withCategory([food], null, { name: 'Pets', group: 'needs' })[1]!.budgeted).toBe(0);
  });
  it('keeps a usual cost apart from a budget, except for money put away', () => {
    const line = (category: BudgetCategory) => withLine([category], category, null, { name: 'New' }, 50)[0]!.items.at(-1)!;
    expect([line(food).budgeted, lineAmount(line(food), 'needs')]).toEqual([0, 50]);
    expect([line(pots).budgeted, lineAmount(line(pots), 'savings')]).toEqual([50, 50]);
  });
});

describe('effectOf', () => {
  const ledger = [paid('a', '2026-11-05', 'Food', 320), paid('b', '2026-12-05', 'Food', 60)];
  const all = [food, pots];
  const data = {
    budgetCategories: all,
    budgets: buildBudgets(all, c => c.budgeted, ledger, '2026-12-23'),
    categoryLedger: ledger,
    datedBudget: (next: BudgetCategory[]) => datedBudgets(all, next, ledger, '2026-12-23'),
  };
  it('says which payments a new name leaves behind, and that the months before go too', () => {
    expect(effectOf(data, withCategory(all, food, { name: 'Food shop', group: 'needs' }), '2026-12'))
      .toBe('2 payments will stop counting in Food shop. What earlier months left or overspent in Food shop will no longer count.');
  });
  it('says nothing when no payment moves', () => {
    expect(effectOf(data, withCategory(all, food, { name: 'Food', group: 'wants' }), '2026-12')).toBe('');
  });
});

describe('inOrder', () => {
  const row = (id: string, saved: number, spent: number, tried = saved) => ({ id, was: { amount: saved }, budget: { amount: tried }, spent });
  const ids = (rows: { id: string }[]) => inOrder(rows as ReturnType<typeof row>[]).map(r => r.id);
  it('puts budgets first, then spending with none, then empty ones, and keeps the order within each', () => {
    expect(ids([row('empty', 0, 0), row('climbing', 0, 45), row('house', 950, 0), row('pets', 0, 0), row('food', 300, 210), row('gifts', 0, 5)]))
      .toEqual(['house', 'food', 'climbing', 'gifts', 'empty', 'pets']);
  });
  it('does not move a row while an amount is only being tried', () => {
    expect(ids([row('food', 300, 210, 0), row('climbing', 0, 45, 50)])).toEqual(['food', 'climbing']);
  });
});

describe('amounts', () => {
  it('reads what is typed', () => {
    expect(['', '£1,250.50', '12.345', 'ten'].map(amountIn)).toEqual([0, 1250.5, null, null]);
    expect([280, 283.5].map(asTyped)).toEqual(['280', '283.50']);
  });
  it('rounds at a glance, but never to a false nought', () => {
    expect([70.63, -75.25, 0.4, 0, 1999.6].map(glance)).toEqual(['£71', '£75', '£0.40', '£0', '£2,000']);
    expect([signed(-20, glance), signed(40, glance), pounds(-5), pounds(5)]).toEqual(['−£20', '+£40', '−£5.00', '£5.00']);
  });
});
