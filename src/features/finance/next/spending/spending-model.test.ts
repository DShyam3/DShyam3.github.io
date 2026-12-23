import { describe, expect, it } from 'vitest';
import { buildBudgets } from '@/lib/finance/budget-carry';
import { monthlyCashFlow } from '@/lib/finance/cash-flow';
import { applyTransactionSplits } from '@/lib/finance/tx-splits';
import type { BudgetCategory, MockTransaction } from '../../finance-types';
import { toCashRows } from './cash-flow-model';
import { carryText, categoryGroups, justThis, leftText, samePick, spendingView, spends, type Picked } from './spending-model';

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
