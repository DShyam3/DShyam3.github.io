import { describe, expect, it } from 'vitest';
import type { BankAccount, MockTransaction } from '../../finance-types';
import {
  axisStep, filterPayments, guessedCategories, monthRange, needsCategory, paymentDays, paymentMonths, paymentsCsv,
  refundChoices, shopYear, spentInMonth, wholeMonth, type PaymentFilter,
} from './activity-model';

const tx = (id: string, date: string, amount: number, rest: Partial<MockTransaction> = {}): MockTransaction => ({
  id, date, amount, name: 'Greenleaf Market', category: 'Groceries', isReviewed: true, ...rest,
});
const ALL: PaymentFilter = { query: '', category: null, account: null, from: null, to: null, kind: 'all', sort: 'newest' };
const none = new Set<string>();
const noSplits = new Map();
const ids = (rows: readonly MockTransaction[]) => rows.map(row => row.id);

describe('filterPayments', () => {
  const rows = [
    tx('a', '2026-12-01', 64.2),
    tx('b', '2026-12-20', 20, { name: 'Thread & Loom', category: 'Shopping', bankAccountId: 'card' }),
    tx('c', '2026-11-30', -30, { name: 'Interest', category: 'Income', accountId: 'card' }),
    tx('d', '2026-12-05', 200, { name: 'To savings', category: '' }),
    tx('e', '2026-12-06', 9, { name: 'Otter Tickets', category: 'General', notes: 'Gig' }),
  ];
  const splits = new Map([['a', [{ category: 'Groceries', amount: 41.7 }, { category: 'Home', amount: 22.5 }]]]);
  const own = new Set(['d']);
  const run = (filter: Partial<PaymentFilter>) => ids(filterPayments(rows, { ...ALL, ...filter }, splits, own, new Map([['e', 'Fun']])));

  it('shows everything, newest first', () => expect(run({})).toEqual(['b', 'e', 'd', 'a', 'c']));
  it('keeps both ends of a range', () => expect(run({ from: '2026-12-01', to: '2026-12-05' })).toEqual(['d', 'a']));
  it('finds a split payment once, under each of its parts', () => {
    expect(run({ category: 'Groceries' })).toEqual(['a']);
    expect(run({ category: 'Home' })).toEqual(['a']);
    expect(run({ query: 'home' })).toEqual(['a']);
  });
  it('finds a payment under the category it counts in, guessed or blank', () => {
    expect(run({ category: 'Fun' })).toEqual(['e']);
    expect(run({ category: 'General' })).toEqual([]);
    expect(run({ category: 'Other' })).toEqual(['d']);
  });
  it('searches names, notes and amounts', () => {
    expect(run({ query: 'gig' })).toEqual(['e']);
    expect(run({ query: '£64.2' })).toEqual(['a']);
    expect(run({ query: '20' })).toEqual(['b', 'd']);
  });
  it('finds a shop by the tidied name shown on screen', () => {
    expect(run({ query: 'thread loom' })).toEqual(['b']);
  });
  it('matches an account by either id', () => expect(run({ account: 'card' })).toEqual(['b', 'c']));
  it('leaves own money out of in and out, and out of what needs a category', () => {
    expect(run({ kind: 'out' })).toEqual(['b', 'e', 'a']);
    expect(run({ kind: 'in' })).toEqual(['c']);
    expect(run({ kind: 'own' })).toEqual(['d']);
    expect(run({ kind: 'no-category' })).toEqual(['e']);
  });
  it('sorts by size whichever way the money went', () => {
    expect(run({ sort: 'largest' })).toEqual(['d', 'a', 'c', 'b', 'e']);
    expect(run({ sort: 'oldest' })).toEqual(['c', 'a', 'd', 'e', 'b']);
  });
  it('asks nothing of a split payment with no category of its own', () => {
    expect(needsCategory(tx('a', '2026-12-01', 5, { category: '' }), splits, none)).toBe(false);
  });
});

describe('months', () => {
  it('lists them newest first, once each', () => {
    expect(paymentMonths([{ date: '2025-12-31' }, { date: '2026-01-02' }, { date: '2026-01-05' }])).toEqual(['2026-01', '2025-12']);
  });
  it('knows a whole month from any other range', () => {
    expect(monthRange('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(wholeMonth('2026-12-01', '2026-12-31')).toBe('2026-12');
    expect(wholeMonth('2026-12-01', '2026-12-30')).toBeNull();
    expect(wholeMonth(null, null)).toBeNull();
  });
  it('sums a month as Cash flow does: a refund comes off, pay does not', () => {
    const ledger = [
      tx('a', '2026-12-01', 50), tx('b', '2026-12-02', -10), tx('c', '2026-12-03', -2000, { category: 'Income', name: 'Pay' }), tx('d', '2026-11-03', 9),
    ];
    expect(spentInMonth(ledger, '2026-12', '2026-12')).toBe(spentInMonth(ledger.slice(0, 2), '2026-12', '2026-12'));
    expect(spentInMonth([], '2026-12', '2026-12')).toBe(0);
  });
});

describe('paymentDays', () => {
  it('groups by day and leaves out money that is not spending', () => {
    const rows = [tx('a', '2026-12-18', 12.8), tx('b', '2026-12-18', 200), tx('c', '2026-12-15', -29.6)];
    const days = paymentDays(rows, new Map([['a', 12.8], ['c', -29.6]]));
    expect(days.map(day => [day.date, ids(day.rows), day.spent])).toEqual([['2026-12-18', ['a', 'b'], 12.8], ['2026-12-15', ['c'], 0]]);
    expect(paymentDays([], new Map())).toEqual([]);
  });

  it('totals the whole of a day it can only list part of', () => {
    const rows = [tx('a', '2026-12-18', 1), tx('b', '2026-12-17', 2), tx('c', '2026-12-17', 3), tx('d', '2026-12-16', 4)];
    const days = paymentDays(rows, new Map(rows.map(row => [row.id, row.amount])), 2);
    expect(days.map(day => [ids(day.rows), day.spent])).toEqual([[['a'], 1], [['b'], 5]]);
  });
});

describe('guessedCategories', () => {
  it('names only payments nobody filed', () => {
    const raw = [tx('a', '2026-12-01', 5, { category: '' }), tx('b', '2026-12-01', 5), tx('c', '2026-12-01', 5, { category: 'General' })];
    const ledger = [{ ...raw[0]!, category: 'Fun' }, raw[1]!, raw[2]!];
    expect([...guessedCategories(raw, ledger)]).toEqual([['a', 'Fun']]);
  });
});

describe('shopYear', () => {
  it("counts the shop's payments in the payment's own year", () => {
    const paid = tx('a', '2026-12-20', 64.2);
    const year = shopYear([paid, tx('b', '2026-01-03', 10.1), tx('c', '2025-12-20', 99), tx('d', '2026-02-01', -5), tx('e', '2026-02-01', 7, { name: 'Otter Tickets' })], paid);
    expect(year).toMatchObject({ year: 2026, visits: 2, spent: 74.3 });
    expect(year.months[0]).toBe(10.1);
    expect(year.months[11]).toBe(64.2);
  });
  it('steps its axis in round numbers', () => {
    expect([0, 7, 64.2, 216, 1234].map(axisStep)).toEqual([1, 5, 50, 150, 1000]);
  });
});

describe('refundChoices', () => {
  it('offers later money in, up to the amount paid, the same shop first', () => {
    const paid = tx('a', '2026-10-01', 50);
    const rows = [
      paid, tx('other', '2026-10-02', -20, { name: 'A Friend' }), tx('same', '2026-10-09', -50), tx('early', '2026-09-30', -50),
      tx('late', '2026-12-15', -50), tx('big', '2026-10-03', -50.01), tx('taken', '2026-10-03', -5),
    ];
    expect(ids(refundChoices(paid, rows, [], new Set(['taken'])))).toEqual(['same', 'other']);
    expect(refundChoices(tx('in', '2026-10-01', -5), rows, [], none)).toEqual([]);
  });

  it('offers no more than what has not come back yet', () => {
    const paid = tx('a', '2026-10-01', 100);
    const rows = [paid, tx('first', '2026-10-02', -80), tx('fits', '2026-10-04', -20), tx('over', '2026-10-05', -20.01)];
    const matched = [{ parentTransactionId: 'a', inflowTransactionId: 'first' }];
    expect(ids(refundChoices(paid, rows, matched, none))).toEqual(['fits']);
  });
});

describe('paymentsCsv', () => {
  it('writes one line for a split payment, with its parts', () => {
    const row = tx('a', '2026-12-01', 64.2, { name: 'Green "leaf", Market', accountId: 'x' });
    const splits = new Map([['a', [{ category: 'Groceries', amount: 41.7 }, { category: 'Home', amount: 22.5 }]]]);
    expect(paymentsCsv([row], splits, [{ id: 'x', name: 'Everyday' } as BankAccount], []).split('\n')[1])
      .toBe('a,2026-12-01,"Green ""leaf"", Market","Groceries 41.70; Home 22.50",64.20,"Everyday","","",""');
    expect(paymentsCsv([], noSplits, [], [])).toBe('ID,Date,Name,Category,Amount,Account,Goal,Notes,Tags');
  });
});
