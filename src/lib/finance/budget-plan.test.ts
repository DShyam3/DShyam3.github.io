import { describe, expect, it } from 'vitest';
import { buildBudgets, datedBudgets } from './budget-carry';
import { addPounds, spareOfPay, stepBudget, triedBudget } from './budget-plan';

const spent = (by: Record<string, number>) => (month: string) => by[month] ?? 0;

describe('triedBudget', () => {
  const history = [{ from: '2026-11', amount: 300 }];
  const food = spent({ '2026-11': 320, '2026-12': 209.37 });

  it('moves this month by the change and leaves what came over alone', () => {
    expect(triedBudget(history, '2026-12', 300, food)).toEqual({ amount: 300, carried: -20, total: 280, left: 70.63 });
    expect(triedBudget(history, '2026-12', 320, food)).toEqual({ amount: 320, carried: -20, total: 300, left: 90.63 });
  });
  it('carries nothing into a month with no budget, and brings it back when one is typed again', () => {
    const cleared = [{ from: '2026-11', amount: 300 }, { from: '2026-12', amount: 0 }];
    expect(triedBudget(cleared, '2026-12', 0, food)).toEqual({ amount: 0, carried: 0, total: 0, left: -209.37 });
    expect(triedBudget(cleared, '2026-12', 320, food).left).toBe(90.63);
  });
  it('is what the page shows once it is saved', () => {
    const before = [{ id: 'food', name: 'Food', group: 'needs' as const, items: [], budgeted: 300, history }];
    const ledger = [{ date: '2026-11-08', amount: 320, category: 'Food' }, { date: '2026-12-08', amount: 209.37, category: 'Food' }];
    const saved = datedBudgets(before, [{ ...before[0]!, budgeted: 320 }], ledger, '2026-12-23');
    const budgets = buildBudgets(saved, c => c.budgeted, ledger, '2026-12-23');
    const { left, ...budget } = triedBudget(history, '2026-12', 320, m => budgets.spent('food', m));
    expect(budgets.of('food', '2026-12')).toEqual(budget);
    expect(left).toBe(addPounds(budget.total, -budgets.spent('food', '2026-12')));
  });
});

describe('stepBudget', () => {
  it('goes to the next round amount, and never under nought', () => {
    expect([stepBudget(283.5, 1), stepBudget(283.5, -1), stepBudget(280, 1), stepBudget(280, -1)]).toEqual([290, 280, 290, 270]);
    expect([stepBudget(95, 1), stepBudget(100, 1), stepBudget(100, -1), stepBudget(12, -1), stepBudget(0, -1)]).toEqual([100, 110, 95, 10, 0]);
  });
});

describe('addPounds', () => {
  it('does not drift', () => {
    expect(addPounds(0.1, 0.2, -0.3)).toBe(0);
    expect(addPounds()).toBe(0);
  });
});

describe('spareOfPay', () => {
  it('is pay less every budget, and can be short', () => {
    expect(spareOfPay(2400.004, 2100.5)).toBe(299.5);
    expect(spareOfPay(2000, 2100.5)).toBe(-100.5);
  });
  it('is not a figure when no pay is known', () => {
    expect(spareOfPay(0, 2100.5)).toBeNull();
  });
});
