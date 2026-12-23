import { describe, expect, it } from 'vitest';
import { buildBudgets } from './budget-carry';
import { budgetYear, costAMonth, costAYear, costEachTime, lineSoFar } from './budget-year';

const paid = (date: string, category: string, amount: number) => ({ date, category, amount });

describe('a cost that comes round', () => {
  it('spreads £30 every 8 weeks over the year and the month', () => {
    expect(costAMonth(30, 8)).toBe(16.25);
    expect(costAYear(costAMonth(30, 8))).toBe(195);
    expect(costAYear(costAMonth(30, 4))).toBe(390);
  });
  it('counts 52 weeks as once a year, 13 as four times, and none as every month', () => {
    expect([[60, 52], [60, 13], [60, undefined]].map(([each, weeks]) => costAYear(costAMonth(each!, weeks)))).toEqual([60, 240, 720]);
  });
  it('gives back the amount typed from the cost a month, for every number of weeks', () => {
    for (let weeks = 1; weeks <= 52; weeks++) for (const each of [0.01, 7.99, 30, 35, 1234.56]) expect(costEachTime(costAMonth(each, weeks), weeks)).toBe(each);
    expect(costEachTime(25)).toBe(25);
  });
});

describe('budgetYear', () => {
  const hair = { id: 'hair', name: 'Hair', group: 'wants' as const, items: [{ name: 'Haircut' }], history: [{ from: '2026-06', amount: 10 }, { from: '2026-10', amount: 20.1 }] };
  const budgets = buildBudgets([hair], () => 20.1, [paid('2025-12-30', 'Hair', 99), paid('2026-02-03', 'Haircut', 30), paid('2026-11-03', 'Hair', 30.1), paid('2026-12-30', 'Hair', 5)], '2026-12-23');
  it('adds up each month at the budget it had, and only what was paid that year', () => {
    const year = budgetYear(budgets, 'hair', '2026');
    // Nine months at £10, the ones before the first budget with it, then three at £20.10.
    expect(year).toMatchObject({ amount: 150.3, spent: 60.1, left: 90.2 });
    expect([year.months[1], year.months[9]]).toEqual([{ month: '2026-02', limit: 10, spent: 30 }, { month: '2026-10', limit: 20.1, spent: 0 }]);
  });
  it('plans a year to come at the budget there is now, with nothing spent', () => {
    expect(budgetYear(budgets, 'hair', '2027')).toMatchObject({ amount: 241.2, spent: 0, left: 241.2 });
  });
});

describe('lineSoFar', () => {
  const ledger = [paid('2025-12-20', 'Haircut', 28), paid('2026-10-01', 'haircut ', 30), paid('2026-11-26', 'Haircut', 32.5), paid('2026-11-27', 'Hair', 80), paid('2026-12-02', 'Haircut', -5), paid('2027-01-05', 'Haircut', 30)];
  it('counts this year’s payments under the name, and dates the next from the last', () => {
    expect(lineSoFar('Haircut', 8, ledger, '2026-12-23')).toEqual({ times: 2, spent: 62.5, next: '2027-01-21' });
  });
  it('has nothing to date the next from before the first, or for a monthly cost', () => {
    expect(lineSoFar('Dentist', 26, ledger, '2026-12-23')).toEqual({ times: 0, spent: 0, next: null });
    expect(lineSoFar('Haircut', undefined, ledger, '2026-12-23').next).toBeNull();
  });
});
