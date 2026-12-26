import { describe, expect, it } from 'vitest';
import { buildBudgets } from '@/lib/finance/budget-carry';
import { monthlyCashFlow } from '@/lib/finance/cash-flow';
import { applyTransactionSplits } from '@/lib/finance/tx-splits';
import type { BudgetCategory, MockTransaction } from '../../finance-types';
import { toCashRows } from './cash-flow-model';
import { carryText, categoryGroups, changeText, groupPick, justThis, leftText, samePick, spendingView, spends, spentByYear, type Picked } from './spending-model';

const tx = (id: string, date: string, name: string, amount: number, category: string): MockTransaction => ({ id, date, name, amount, category, isReviewed: true });
const item = (name: string) => ({ id: name, name, budgeted: 0, spent: 0 });
const categories: BudgetCategory[] = [
  { id: 'food', name: 'Food', budgeted: 300, group: 'needs', items: [item('Groceries'), item('Eating out')], history: [{ from: '2026-11', amount: 300 }] },
  { id: 'fun', name: 'Fun', budgeted: 50, group: 'wants', items: [], history: [{ from: '2026-11', amount: 50 }] },
  { id: 'pots', name: 'Pots', budgeted: 0, group: 'savings', items: [item('ISA')] },
];
const ledger = applyTransactionSplits([
  tx('a', '2026-12-02', 'Greenleaf Market', 40.1, 'Groceries'),
  tx('b', '2026-12-05', 'Greenleaf Market', 60, 'Groceries'),
  tx('c', '2026-12-06', 'Kiln Cafe', 12.5, 'eating out'),
  tx('d', '2026-12-07', 'Paper Lantern', 20, 'Gifts'),
  tx('e', '2026-12-08', 'Fund House', 200, 'ISA'),
  tx('f', '2026-11-10', 'Greenleaf Market', 350, 'Food'),
  tx('g', '2026-12-29', 'Kiln Cafe', 99, 'Eating out'),
  tx('h', '2026-12-01', 'Northfield Ltd', -2000, 'Income'),
  tx('i', '2026-12-03', 'Corner Pantry', 7, ''),
], new Map([['b', [{ category: 'Groceries', amount: 45 }, { category: 'Fun', amount: 15 }]]]));
const budgets = buildBudgets(categories, c => c.budgeted, ledger, '2026-12-22');
const rows = spends(ledger, budgets, '2026-12-22');
const DECEMBER: Picked = { from: '2026-12-01', to: '2026-12-31', category: null, shop: null, within: null };
const view = (more: Partial<Picked> = {}) => spendingView(rows, { ...DECEMBER, ...more });
const groups = (more: Partial<Picked> = {}, month: string | null = '2026-12') => categoryGroups(view(more), categories, budgets, month);

describe('spendingView', () => {
  it('adds a month up without income, payments dated ahead or money put away', () => {
    expect([view().total, view().payments]).toEqual([139.6, 5]);
    expect([...view().months]).toEqual([['2026-12', 139.6], ['2026-11', 350]]);
  });
  it('is Out on Cash flow, with money put away counted apart', () => {
    const [december] = monthlyCashFlow(toCashRows(ledger.filter(row => row.date <= '2026-12-22')), '2026-12', '2026-12', '2026-12');
    expect(december!.spend).toBeCloseTo(view().total + groups().find(g => g.key === 'savings')!.spent, 10);
  });
  it('lists shops biggest first, and counts a split payment whole', () => {
    expect(view().shops.map(s => [s.slug, s.amount])).toEqual([['greenleaf-market', 100.1], ['paper-lantern', 20], ['kiln-cafe', 12.5], ['corner-pantry', 7]]);
  });
  it('narrows the months and shops to a category, and only that part of a split payment', () => {
    const groceries = view({ category: justThis('Groceries') });
    expect([groceries.total, groceries.shops.map(s => s.amount), [...groceries.months]]).toEqual([85.1, [85.1], [['2026-12', 85.1]]]);
    // The category list still offers the others.
    expect(groceries.categories.size).toBe(view().categories.size);
  });
  it('narrows the months and categories to a shop, and still offers the other shops', () => {
    const market = view({ shop: 'greenleaf-market' });
    expect([market.total, [...market.months.values()], [...market.categories.keys()]]).toEqual([100.1, [100.1, 350], ['groceries', 'fun']]);
    expect(market.shops).toHaveLength(4);
  });
  it('shows money put away once it is picked', () => expect(view({ category: { label: 'Pots', names: ['pots', 'isa'] } }).total).toBe(200));
  it('follows a search, by payment', () => expect(view({ within: new Set(['b']) }).total).toBe(60));
  it('takes any dates', () => expect(view({ from: null, to: '2026-12-02' }).total).toBe(390.1));
});

describe('categoryGroups', () => {
  it('adds up to the total, with money put away kept apart', () => {
    const list = groups();
    expect(list.map(g => [g.key, g.spent, g.share])).toEqual([['needs', 97.6, 70], ['wants', 15, 11], ['none', 27, 19], ['savings', 200, null]]);
    expect(list.filter(g => g.key !== 'savings').reduce((sum, g) => sum + g.spent, 0)).toBeCloseTo(view().total, 10);
  });
  it('takes last month’s overspending off this month’s budget', () => {
    const [food] = groups()[0]!.rows;
    expect(food).toMatchObject({ name: 'Food', spent: 97.6, budget: { amount: 300, carried: -50, total: 250 } });
    expect(food!.lines.map(l => [l.name, l.spent])).toEqual([['Groceries', 85.1], ['eating out', 12.5]]);
    expect([leftText(food!.spent, food!.budget!), carryText(food!.budget!)]).toEqual(['£152.40 left of £250.00', '£300.00 a month, less £50.00 overspent before']);
  });
  it('has no budgets over dates that are not one month', () => expect(groups({}, null).flatMap(g => g.rows).every(r => r.budget === null)).toBe(true));
  it('keeps a budget nothing was spent from', () => {
    expect(categoryGroups(view({ within: new Set() }), categories, budgets, '2026-12').flatMap(g => g.rows).map(r => [r.name, r.spent])).toEqual([['Food', 0], ['Fun', 0]]);
  });
});

describe('words', () => {
  it('says how far over, with nothing left to measure against', () => {
    expect(leftText(60, { amount: 300, carried: 0, total: 50 })).toBe('£10.00 over £50.00');
    expect(leftText(60, { amount: 300, carried: -400, total: -100 })).toBe('£160.00 over');
    expect(leftText(50, { amount: 50, carried: 0, total: 50 })).toBe('£0.00 left of £50.00');
  });
  it('says what was left over, and nothing when nothing was', () => {
    expect(carryText({ amount: 50, carried: 30, total: 80 })).toBe('£50.00 a month, plus £30.00 left over');
    expect(carryText({ amount: 50, carried: 0, total: 50 })).toBeNull();
  });
  it('knows a pick again whatever order its names are in', () => {
    expect(samePick({ label: 'Food', names: ['a', 'b'] }, { label: 'Food', names: ['b', 'a'] })).toBe(true);
    expect(samePick(justThis('a'), { label: 'Food', names: ['a', 'b'] })).toBe(false);
    expect(samePick(null, justThis('a'))).toBe(false);
  });
});

describe('spentByYear', () => {
  const months = new Map([['2024-11', 90], ['2024-12', 110], ['2026-01', 0.1], ['2026-02', 0.2]]);
  it('adds each year up, newest first, over the months there are records for', () => {
    expect(spentByYear(months, '2024-11', '2026-02')).toEqual([
      { year: '2026', total: 0.3, aMonth: 0.15 },
      { year: '2025', total: 0, aMonth: 0 },
      { year: '2024', total: 200, aMonth: 100 },
    ]);
  });
  it('averages a part year at both ends', () => expect(spentByYear(new Map([['2026-04', 30]]), '2026-04', '2026-06')).toEqual([{ year: '2026', total: 30, aMonth: 10 }]));
  it('agrees with the page for the same year', () => {
    const year = view({ from: '2026-01-01', to: '2026-12-31' });
    expect(spentByYear(year.months, '2026-11', '2026-12')[0]!.total).toBe(year.total);
  });
  it('is empty when the records only start later', () => expect(spentByYear(new Map(), '2027-01', '2026-12')).toEqual([]));
});

describe('changeText', () => {
  it('says how much, and the share of it', () => {
    expect(changeText(106, 100, 'in 2025')).toBe('£6.00 (6%) more than in 2025');
    expect(changeText(50, 100, 'in 2025')).toBe('£50.00 (50%) less than in 2025');
    expect(changeText(100.1, 100, 'in 2025')).toBe('£0.10 (<1%) more than in 2025');
  });
  it('says so when nothing changed, and nothing when there is nothing to measure against', () => {
    expect(changeText(100, 100, 'in 2025')).toBe('The same as in 2025');
    expect([changeText(100, 0, 'in 2025'), changeText(100, -5, 'in 2025')]).toEqual([null, null]);
  });
});

describe('groupPick', () => {
  it('takes everything in a few categories, each name once, however they are ordered', () => {
    const needs = groupPick('Needs', [{ label: 'Food', names: ['food', 'groceries'] }, { label: 'Home', names: ['home', 'food'] }]);
    expect(needs).toEqual({ label: 'Needs', names: ['food', 'groceries', 'home'] });
    expect(samePick(needs, groupPick('Needs', [{ label: 'Home', names: ['home', 'food'] }, { label: 'Food', names: ['groceries'] }]))).toBe(true);
  });
});
