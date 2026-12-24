import { describe, expect, it } from 'vitest';
import { billsThisMonth, currentTaxYear, isPetsCategory, makeBudgetMath } from './finance-defaults';
import type { RecurringBill } from './finance-types';
import type { BudgetCategory } from './finance-types';

const cat = (name: string): BudgetCategory => ({
  id: 'c1',
  name,
  group: 'needs',
  budgeted: 0,
  items: [],
});

describe('isPetsCategory', () => {
  it('does not match whole words that merely contain "cat" as a substring', () => {
    expect(isPetsCategory(cat('Education'))).toBe(false);
    expect(isPetsCategory(cat('Vacation'))).toBe(false);
    expect(isPetsCategory(cat('Communication'))).toBe(false);
  });

  it('matches pet-related categories, singular and plural', () => {
    expect(isPetsCategory(cat('Pet'))).toBe(true);
    expect(isPetsCategory(cat('Pets'))).toBe(true);
    expect(isPetsCategory(cat('Dog walking'))).toBe(true);
    expect(isPetsCategory(cat('Cat food'))).toBe(true);
    expect(isPetsCategory(cat('Vet bills'))).toBe(true);
  });
});

// Local-time constructors on purpose: an ISO string parses as UTC midnight,
// which is the previous day west of Greenwich and hid a boundary bug in CI.
describe('currentTaxYear', () => {
  it('is the year before 6 April', () => {
    expect(currentTaxYear(new Date(2027, 3, 5))).toBe(2026);
  });

  it('is the year itself from 6 April', () => {
    expect(currentTaxYear(new Date(2027, 3, 6))).toBe(2027);
  });
});

describe('billsThisMonth', () => {
  const bill = (over: Partial<RecurringBill>) =>
    ({ id: 'b', name: 'Bill', amount: 10, dueDate: 1, isPaid: false, frequency: 'monthly', ...over }) as RecurringBill;

  it('counts a bill once as paid, whether ticked or seen in the bank', () => {
    expect(billsThisMonth([
      bill({ id: 'rent', amount: 900.1, isPaid: true }),
      bill({ id: 'phone', amount: 14.2 }),
      bill({ id: 'broadband', amount: 32.3 }),
    ], 12, new Set(['phone', 'rent']))).toEqual({ total: 946.6, paid: 914.3, left: 32.3, count: 3, paidCount: 2 });
  });

  it('counts an annual bill last paid a year ago as still to pay', () => {
    expect(billsThisMonth([
      bill({ id: 'insurance', amount: 300, frequency: 'annually', dueDate: 28, dueMonth: 12, isPaid: true, lastPaidDate: '2025-12-28' }),
    ], 12, new Set())).toEqual({ total: 300, paid: 0, left: 300, count: 1, paidCount: 0 });
  });

  it('counts a weekly bill for each of its weeks', () => {
    expect(billsThisMonth([bill({ id: 'cleaner', amount: 30.1, frequency: 'weekly' })], 12, new Set(['cleaner']), new Map([['cleaner', { paid: 3, left: 2 }]])))
      .toEqual({ total: 150.5, paid: 90.3, left: 60.2, count: 1, paidCount: 0 });
  });

  it('leaves out stopped bills and those not due this month', () => {
    expect(billsThisMonth([
      bill({ id: 'old', status: 'inactive' }),
      bill({ id: 'yearly', frequency: 'annually', dueMonth: 3 }),
    ], 12, new Set())).toEqual({ total: 0, paid: 0, left: 0, count: 0, paidCount: 0 });
  });
});

describe('getCategoryBudget', () => {
  it('counts a savings line the old Budget page kept under spent', () => {
    const line = (id: string, budgeted: number, spent: number) => ({ id, name: id, budgeted, spent });
    const savings: BudgetCategory = { id: 's', name: 'Savings', group: 'savings', budgeted: 0, items: [line('Rainy day', 200, 200), line('ISA', 0, 150)] };
    expect(makeBudgetMath([], []).getCategoryBudget(savings)).toBe(350);
  });

  it('lists a ready-made savings line only once it is used', () => {
    const line = (id: string, more = {}) => ({ id, name: 'Cash ISA', budgeted: 0, spent: 0, ...more });
    const savings: BudgetCategory = { id: 's', name: 'Savings', group: 'savings', budgeted: 0, items: [] };
    const listed = (item: ReturnType<typeof line>, bills: RecurringBill[] = []) => makeBudgetMath([], bills).isItemActive(item, savings);
    expect([line('item_cash_isa'), line('item_cash_isa__p1')].map(item => listed(item))).toEqual([false, false]);
    expect([line('item_cash_isa', { budgeted: 50 }), line('item_cash_isa', { linkedAccountId: 'a' }), line('item_1798067194980')].map(item => listed(item))).toEqual([true, true, true]);
    expect(listed(line('item_cash_isa__p1'), [{ linkedBudgetItemId: 'item_cash_isa__p1' } as RecurringBill])).toBe(true);
  });

  it('leaves the amount to a goal of the same name while the goal gets money', () => {
    const line = (name: string, budgeted: number) => ({ id: name, name, budgeted, spent: budgeted });
    const savings: BudgetCategory = { id: 's', name: 'Savings', group: 'savings', budgeted: 0, items: [line('Holiday ', 200), line('ISA', 150)] };
    const math = (status: 'active' | 'archived', monthlyContribution = 50, currentAmount = 0) =>
      makeBudgetMath([], [], [{ id: 'g', name: 'holiday', status, targetAmount: 1000, currentAmount, monthlyContribution }]);
    expect(math('active').getCategoryBudget(savings)).toBe(150);
    expect(math('active').isItemActive(savings.items[0]!, savings)).toBe(false);
    expect(math('active').isItemActive(savings.items[0]!, { ...savings, group: 'wants' })).toBe(true);
    expect(math('archived').getCategoryBudget(savings)).toBe(350);
    // A goal with nothing going in, or already full, holds no amount, so the line's own still counts.
    expect(math('active', 0).getCategoryBudget(savings)).toBe(350);
    expect(math('active', 50, 1000).getCategoryBudget(savings)).toBe(350);
    // The category is the goal, whatever its lines are called.
    expect(math('active').getCategoryBudget({ ...savings, name: 'Holiday' })).toBe(0);
    expect(math('archived').getCategoryBudget({ ...savings, name: 'Holiday' })).toBe(350);
  });
});
