import { describe, expect, it } from 'vitest';
import { buildBudgets, datedBudgets, monthBudget, paymentMoves, readHistory, setBudget, type BudgetedCategory } from './budget-carry';

const spentBy = (months: Record<string, number>) => (month: string) => months[month] ?? 0;

describe('monthBudget', () => {
  const from = [{ from: '2026-12', amount: 300 }];
  it('takes overspending off the next month', () => {
    expect(monthBudget(from, '2027-01', spentBy({ '2026-12': 350 }))).toEqual({ amount: 300, carried: -50, total: 250 });
  });
  it('adds what was left', () => {
    expect(monthBudget(from, '2027-01', spentBy({ '2026-12': 280.1 }))).toEqual({ amount: 300, carried: 19.9, total: 319.9 });
  });
  it('keeps overspending until it is made up, across a year end', () => {
    const spent = spentBy({ '2026-12': 350, '2027-01': 300, '2027-02': 220 });
    expect(['2026-12', '2027-01', '2027-02', '2027-03'].map(m => monthBudget(from, m, spent).carried)).toEqual([0, -50, -50, 30]);
  });
  it('can leave less than nothing', () => {
    expect(monthBudget(from, '2027-01', spentBy({ '2026-12': 700 })).total).toBe(-100);
  });
  it('measures each month against the budget it had', () => {
    const history = [{ from: '2026-12', amount: 300 }, { from: '2027-02', amount: 200 }];
    const spent = spentBy({ '2026-12': 300, '2027-01': 310, '2027-02': 150 });
    expect(monthBudget(history, '2027-02', spent)).toEqual({ amount: 200, carried: -10, total: 190 });
    expect(monthBudget(history, '2027-03', spent)).toEqual({ amount: 200, carried: 40, total: 240 });
  });
  it('carries nothing from before it started, or through a month with no budget', () => {
    expect(monthBudget(from, '2026-11', spentBy({ '2026-10': 900 }))).toEqual({ amount: 300, carried: 0, total: 300 });
    const gap = [{ from: '2026-12', amount: 0 }, { from: '2027-01', amount: 100 }];
    expect(monthBudget(gap, '2027-01', spentBy({ '2026-12': 80 }))).toEqual({ amount: 100, carried: 0, total: 100 });
    expect(monthBudget(gap, '2026-12', spentBy({}))).toEqual({ amount: 0, carried: 0, total: 0 });
    expect(monthBudget([], '2027-01', spentBy({ '2026-12': 80 })).total).toBe(0);
  });
  it('adds pence without drifting', () => {
    expect(monthBudget([{ from: '2026-10', amount: 0.3 }], '2027-01', spentBy({ '2026-10': 0.1, '2026-11': 0.2, '2026-12': 0.1 })).carried).toBe(0.5);
  });
});

describe('setBudget', () => {
  it('replaces this month, adds a later one, and says nothing twice', () => {
    expect(setBudget([], '2026-12', 300)).toEqual([{ from: '2026-12', amount: 300 }]);
    expect(setBudget([{ from: '2026-12', amount: 300 }], '2026-12', 350)).toEqual([{ from: '2026-12', amount: 350 }]);
    expect(setBudget([{ from: '2026-12', amount: 300 }], '2027-01', 300)).toEqual([{ from: '2026-12', amount: 300 }]);
    expect(setBudget([{ from: '2026-12', amount: 300 }, { from: '2027-01', amount: 350 }], '2027-01', 300)).toEqual([{ from: '2026-12', amount: 300 }]);
  });
});

describe('readHistory', () => {
  it('keeps only months with an amount, oldest first', () => {
    const good = [{ from: '2027-01', amount: 5 }, { from: '2026-12', amount: 0 }];
    expect(readHistory([...good, null, 'x', { from: '2026-13', amount: 1 }, { from: '0001-01', amount: 1 }, { from: '2026-11', amount: -1 }, { from: '2026-11', amount: '3' }]))
      .toEqual([{ from: '2026-12', amount: 0 }, { from: '2027-01', amount: 5 }]);
    for (const bad of [null, undefined, {}, 'x', 3]) expect(readHistory(bad)).toEqual([]);
  });
});

describe('buildBudgets', () => {
  const categories: (BudgetedCategory & { budget: number })[] = [
    { id: 'food', name: 'Food', group: 'needs', items: [{ name: 'Groceries' }, { name: 'Holiday' }], budget: 300, history: [{ from: '2026-11', amount: 300 }] },
    { id: 'fun', name: 'Fun', group: 'wants', items: [{ name: 'groceries' }, { name: '' }], budget: 50, history: [{ from: '2026-11', amount: 50 }] },
    { id: 'pots', name: 'Pots', group: 'savings', items: [{ name: 'Holiday' }, { name: 'ISA' }], budget: 200, history: [{ from: '2026-11', amount: 200 }] },
  ];
  const ledger = [
    { date: '2026-11-03', amount: 340, category: ' groceries ' },
    { date: '2026-11-09', amount: 20, category: 'Fun' },
    { date: '2026-11-12', amount: 500, category: 'ISA' },
    { date: '2026-12-01', amount: 60, category: 'Food' },
    { date: '2026-12-29', amount: 999, category: 'Food' },
    { date: '2026-12-02', amount: -40, category: 'Food' },
    { date: '2026-12-02', amount: 7, category: '' },
  ];
  const budgets = buildBudgets(categories, c => c.budget, ledger, '2026-12-22');

  it('gives every name to one category, spending before savings', () => {
    expect([budgets.ownerOf('GROCERIES'), budgets.ownerOf('Holiday'), budgets.ownerOf('ISA'), budgets.ownerOf(''), budgets.ownerOf('Rent')]).toEqual(['food', 'food', 'pots', undefined, undefined]);
    expect(budgets.namesOf('fun')).toEqual(['fun']);
  });
  it('counts what has been spent, not refunds or payments dated ahead', () => {
    expect([budgets.spent('food', '2026-12'), budgets.spent('food', '2026-11')]).toEqual([60, 340]);
  });
  it('carries needs and wants, and never savings', () => {
    expect(budgets.of('food', '2026-12')).toEqual({ amount: 300, carried: -40, total: 260 });
    expect(budgets.of('pots', '2026-12')).toEqual({ amount: 200, carried: 0, total: 200 });
    expect(budgets.spending('2026-12')).toEqual({ amount: 350, carried: -10, total: 340, spent: 60 });
    expect(budgets.of('gone', '2026-12').total).toBe(0);
  });
  it('starts this month for a category with no history', () => {
    const fresh = buildBudgets([{ ...categories[0]!, history: undefined }], c => c.budget, ledger, '2026-12-22');
    expect(fresh.of('food', '2026-12')).toEqual({ amount: 300, carried: 0, total: 300 });
  });
  it('counts a payment with no category under Other, in every month', () => {
    const other = buildBudgets([{ id: 'other', name: 'Other', group: 'wants', items: [], history: [{ from: '2026-12', amount: 50 }] }], () => 50,
      [{ date: '2026-12-05', amount: 80, category: ' ' }], '2027-01-10');
    expect([other.spent('other', '2026-12'), other.of('other', '2027-01').carried]).toEqual([80, -30]);
  });
  it('leaves spending with no budget out of what the budgets came to', () => {
    const rows = [{ date: '2026-12-05', amount: 250, category: 'Food' }, { date: '2026-12-06', amount: 200, category: 'Gifts' }, { date: '2026-12-07', amount: 30, category: 'Pets' }];
    const set = [{ id: 'food', name: 'Food', items: [], history: [{ from: '2026-12', amount: 300 }] }, { id: 'pets', name: 'Pets', items: [], history: [{ from: '2026-12', amount: 0 }] }];
    const all = buildBudgets(set, c => (c.id === 'food' ? 300 : 0), rows, '2027-01-10');
    expect(all.spending('2026-12')).toEqual({ amount: 300, carried: 0, total: 300, spent: 250 });
    expect(all.spending('2027-01')).toEqual({ amount: 300, carried: 50, total: 350, spent: 0 });
  });
  it('does not promise a month ahead what this one has yet to spend', () => {
    expect(budgets.of('food', '2027-01')).toEqual({ amount: 300, carried: 0, total: 300 });
  });
});

describe('datedBudgets', () => {
  const food = { id: 'food', name: 'Food', group: 'needs' as const, budgeted: 300, items: [{ name: 'Groceries' }], history: [{ from: '2026-12', amount: 300 }] };
  const fun = { id: 'fun', name: 'Fun', group: 'wants' as const, budgeted: 50, items: [], history: [{ from: '2026-12', amount: 50 }] };
  const ledger = [
    { date: '2026-12-05', amount: 200, category: 'Food' }, { date: '2027-01-05', amount: 120, category: 'Groceries' },
    { date: '2027-01-09', amount: 45, category: 'Cinema' }, { date: '2027-03-01', amount: 5, category: 'Snacks' },
  ];
  const TODAY = '2027-03-10';
  const after = (next: Partial<typeof food>, rows: typeof ledger | null = ledger) => datedBudgets([food, fun], [{ ...food, ...next }, fun], rows, TODAY);

  it('remembers a new amount from this month on, and leaves what did not change as it was', () => {
    const [changed, same] = after({ budgeted: 350 });
    expect(changed!.history).toEqual([{ from: '2026-12', amount: 300 }, { from: '2027-03', amount: 350 }]);
    expect(same).toBe(fun);
  });
  it('keeps two changes made months apart without a reload', () => {
    const [first] = datedBudgets([food], [{ ...food, budgeted: 350 }], ledger, '2027-01-20');
    const [second] = datedBudgets([first!], [{ ...first!, budgeted: 400 }], ledger, '2027-02-02');
    expect(second!.history).toEqual([{ from: '2026-12', amount: 300 }, { from: '2027-01', amount: 350 }, { from: '2027-02', amount: 400 }]);
  });
  it('starts again when a new name leaves its payments behind, so they do not read as money left', () => {
    const renamed = after({ name: 'Food & drink' });
    expect(renamed[0]!.history).toEqual([{ from: '2027-03', amount: 300 }]);
    expect(buildBudgets(renamed, c => c.budgeted, ledger, TODAY).of('food', '2027-03')).toEqual({ amount: 300, carried: 0, total: 300 });
  });
  it('starts again when a line with payments goes, or one arrives', () => {
    expect(after({ items: [] })[0]!.history).toEqual([{ from: '2027-03', amount: 300 }]);
    expect(after({ items: [...food.items, { name: 'Cinema' }] })[0]!.history).toEqual([{ from: '2027-03', amount: 300 }]);
  });
  it('does not start again for a line with nothing earlier in it, or a change of spelling', () => {
    expect(after({ items: [...food.items, { name: 'Bakery' }, { name: 'Snacks' }] })[0]!.history).toEqual(food.history);
    expect(after({ name: ' FOOD ' })[0]!.history).toEqual(food.history);
  });
  it('starts another category again when this one takes its payments', () => {
    const both = datedBudgets([food, fun], [food, { ...fun, name: 'Groceries' }], ledger, TODAY);
    expect(both.map(c => c.history)).toEqual([[{ from: '2027-03', amount: 300 }], [{ from: '2027-03', amount: 50 }]]);
  });
  it('starts again when money put away becomes money to spend', () => {
    const pots: BudgetedCategory & { budgeted: number } = { ...fun, group: 'savings' };
    expect(datedBudgets([pots], [{ ...pots, group: 'wants' }], ledger, TODAY)[0]!.history).toEqual([{ from: '2027-03', amount: 50 }]);
  });
  it('goes by the names when the payments did not load', () => {
    expect(after({ items: [] }, null)[0]!.history).toEqual([{ from: '2027-03', amount: 300 }]);
    expect(after({ budgeted: 350 }, null)[0]!.history).toHaveLength(2);
  });
  it('dates one that never was, or its carry would start afresh every month', () => {
    const [, gym] = datedBudgets([food, { ...fun, history: [] }], [{ ...food, budgeted: 350 }, { ...fun, history: [] }], ledger, TODAY);
    expect(gym!.history).toEqual([{ from: '2027-03', amount: 50 }]);
  });
  it('dates a new category from this month', () => {
    expect(datedBudgets([], [{ ...food, history: undefined }], ledger, TODAY)[0]!.history).toEqual([{ from: '2027-03', amount: 300 }]);
  });
});

describe('savings a goal holds', () => {
  const savings = { id: 's', name: 'Savings', group: 'savings' as const, items: [{ name: 'Holiday' }, { name: 'ISA' }] };
  const paid = [{ date: '2026-12-02', amount: 200, category: 'Holiday' }, { date: '2026-12-03', amount: 40, category: 'ISA' }];
  const built = (held?: ReadonlySet<string>) => buildBudgets([savings], () => 150, paid, '2026-12-23', held);
  it('leaves what is paid into the goal out of the other lines', () => {
    expect(built().spent('s', '2026-12')).toBe(240);
    expect(built(new Set(['holiday'])).spent('s', '2026-12')).toBe(40);
    // It is still filed there, so it does not turn into spending with no budget.
    expect(built(new Set(['holiday'])).ownerOf('Holiday')).toBe('s');
  });
  it('still counts spending filed under a goal’s name', () => {
    const wants = { ...savings, group: 'wants' as const };
    expect(buildBudgets([wants], () => 150, paid, '2026-12-23', new Set(['holiday'])).spent('s', '2026-12')).toBe(240);
  });
});

describe('paymentMoves', () => {
  const food = { id: 'food', name: 'Food', items: [{ name: 'Groceries' }] };
  const other = { id: 'other', name: 'Other', items: [] };
  const rows = [
    { id: 'a', amount: 20, category: 'Groceries' }, { id: 'b1', partOf: 'b', amount: 5, category: 'groceries' }, { id: 'b2', partOf: 'b', amount: 6, category: 'Groceries' },
    { id: 'c', amount: 9, category: 'Food' }, { id: 'd', amount: -9, category: 'Groceries' }, { id: 'e', amount: 3, category: ' ' },
  ];
  it('says what a new name leaves behind, a split payment once', () => {
    expect(paymentMoves([food], [{ ...food, items: [{ name: 'Supermarkets' }] }], rows)).toEqual([{ from: 'food', to: undefined, payments: 2 }]);
  });
  it('says when a category takes payments from another’s line', () => {
    expect(paymentMoves([food], [food, { id: 'shop', name: 'Groceries', items: [] }], rows)).toEqual([{ from: 'food', to: 'shop', payments: 2 }]);
  });
  it('counts payments with no category as Other', () => {
    expect(paymentMoves([other], [], rows)).toEqual([{ from: 'other', to: undefined, payments: 1 }]);
  });
  it('is empty when no payment changes hands', () => {
    expect(paymentMoves([food], [{ ...food, name: 'FOOD ', items: [...food.items, { name: 'Bakery' }] }], rows)).toEqual([]);
  });
});
