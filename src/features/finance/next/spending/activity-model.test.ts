import { describe, expect, it } from 'vitest';
import type { BankAccount, MockTransaction } from '../../finance-types';
import {
  filterAddress, filterPayments, guessedCategories, monthRange, needsCategory, paymentDays, paymentMonths, paymentRows,
  refundChoices, shopId, wholeMonth, wholeYear, yearRange, type PaymentFilter,
} from './activity-model';
import { justThis } from './spending-model';

const tx = (id: string, date: string, amount: number, rest: Partial<MockTransaction> = {}): MockTransaction => ({
  id, date, amount, name: 'Greenleaf Market', category: 'Groceries', isReviewed: true, ...rest,
});
const ALL: PaymentFilter = { query: '', category: null, shop: null, account: null, from: null, to: null, kind: 'all', sort: 'newest' };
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
  it('finds one shop whose name has no Latin letters, and not the others', () => {
    const foreign = [tx('x', '2026-12-01', 5, { name: '東京' }), tx('y', '2026-12-02', 6, { name: '大阪' }), tx('z', '2026-12-03', 7, { name: '1234' })];
    const found = (filter: Partial<PaymentFilter>) => ids(filterPayments(foreign, { ...ALL, ...filter }, noSplits, none, new Map()));
    expect([found({ shop: shopId('東京') }), found({ query: '1234' })]).toEqual([['x'], ['z']]);
  });
  it('keeps both ends of a range', () => expect(run({ from: '2026-12-01', to: '2026-12-05' })).toEqual(['d', 'a']));
  it('finds a split payment once, under each of its parts', () => {
    expect(run({ category: justThis('Groceries') })).toEqual(['a']);
    expect(run({ category: justThis('Home') })).toEqual(['a']);
    expect(run({ query: 'home' })).toEqual(['a']);
  });
  it('finds a payment under the category it counts in, guessed or blank', () => {
    expect(run({ category: justThis('Fun') })).toEqual(['e']);
    expect(run({ category: justThis('General') })).toEqual([]);
    expect(run({ category: justThis('Other') })).toEqual(['d']);
  });
  it('searches names, notes and amounts', () => {
    expect(run({ query: 'gig' })).toEqual(['e']);
    expect(run({ query: '£64.2' })).toEqual(['a']);
    expect(run({ query: '20' })).toEqual(['b', 'd']);
  });
  it('finds a shop by the tidied name shown on screen', () => {
    expect(run({ query: 'thread loom' })).toEqual(['b']);
  });
  it('keeps one shop, and every name of a category', () => {
    expect(run({ shop: 'thread-loom' })).toEqual(['b']);
    expect(run({ category: { label: 'Home', names: ['home', 'shopping'] } })).toEqual(['b', 'a']);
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
  it('knows a whole year from any other range', () => {
    expect(wholeYear(...(Object.values(yearRange('2026')) as [string, string]))).toBe('2026');
    expect(wholeYear('2025-01-01', '2026-12-31')).toBeNull();
    expect(wholeYear('2026-01-01', '2026-12-30')).toBeNull();
    expect(wholeYear(null, '2026-12-31')).toBeNull();
  });
});

describe('filterAddress', () => {
  const start: PaymentFilter = { ...ALL, ...monthRange('2026-12') };
  const of = (next: Partial<PaymentFilter>, group?: string) => filterAddress({ ...start, ...next }, start, group);

  it('leaves out the view the page opens with, and everything that is words', () => {
    expect(of({})).toEqual({});
    expect(of({ query: 'words', shop: 'a-shop', category: justThis('Words') })).toEqual({});
  });
  it('holds ids, choices and dates, with every month as two empty dates', () => {
    expect(of({ account: 'card', sort: 'largest' }, 'b1')).toEqual({ group: 'b1', account: 'card', sort: 'largest' });
    expect(of({ from: null, to: null })).toEqual({ from: '', to: '' });
    expect(of(monthRange('2026-11'))).toEqual({ from: '2026-11-01', to: '2026-11-30' });
  });
  it('gives the dates with a kind, which alone would mean every month', () => {
    expect(of({ kind: 'in' })).toEqual({ kind: 'in', from: '2026-12-01', to: '2026-12-31' });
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

describe('paymentRows', () => {
  it('writes one row for a split payment, with its parts', () => {
    const row = tx('a', '2026-12-01', 64.2, { name: 'Green "leaf", Market', accountId: 'x' });
    const splits = new Map([['a', [{ category: 'Groceries', amount: 41.7 }, { category: 'Home', amount: 22.5 }]]]);
    expect(paymentRows([row], splits, [{ id: 'x', name: 'Everyday' } as BankAccount], [])[1])
      .toEqual(['2026-12-01', 'Green "leaf", Market', 'Groceries 41.70; Home 22.50', 64.2, 'Everyday', '', '', '', 'a']);
    expect(paymentRows([], noSplits, [], [])).toHaveLength(1);
  });
});
