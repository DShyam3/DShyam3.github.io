import { describe, expect, it } from 'vitest';
import {
  applyTransactionSplits,
  liveSplits,
  MAX_SPLIT_PARTS,
  MIN_SPLIT_PARTS,
  splitEvenly,
  splitLeftOver,
  splitProblem,
  type SplitPart,
  type StoredSplitPart,
} from './tx-splits';

const pence = (rows: readonly { amount: number }[]) =>
  rows.reduce((sum, row) => sum + Math.round(row.amount * 100), 0);

const parts = (...amounts: number[]): SplitPart[] =>
  amounts.map((amount, i) => ({ category: `Category ${i + 1}`, amount }));

const stored = (transactionId: string, ...amounts: number[]): StoredSplitPart[] =>
  parts(...amounts).map((part, position) => ({ ...part, transactionId, position }));

const row = (id: string, amount: number) => ({ id, amount, category: 'Shopping', name: 'Fernbrook Stores' });

describe('splitLeftOver', () => {
  it('is exact in pence', () => {
    expect(splitLeftOver(0.3, parts(0.1, 0.2))).toBe(0);
  });

  it('is negative when the parts come to too much', () => {
    expect(splitLeftOver(10, parts(8, 3.5))).toBe(-1.5);
  });

  it('gives the whole total with no parts, and treats non-finite amounts as 0', () => {
    expect(splitLeftOver(10, [])).toBe(10);
    expect(splitLeftOver(10, parts(Number.NaN, Number.POSITIVE_INFINITY, 4))).toBe(6);
  });
});

describe('splitProblem', () => {
  it('accepts a split that adds up, at both part limits', () => {
    expect(splitProblem(64.2, parts(41.7, 22.5))).toBeNull();
    expect(splitProblem(0.3, parts(0.1, 0.2))).toBeNull();
    expect(splitProblem(MAX_SPLIT_PARTS, parts(...Array<number>(MAX_SPLIT_PARTS).fill(1)))).toBeNull();
    expect(MIN_SPLIT_PARTS).toBe(2);
  });

  it('refuses money in and zero before anything else', () => {
    expect(splitProblem(-10, [])).toBe('Only money out can be split.');
    expect(splitProblem(0, parts(1, 1))).toBe('Only money out can be split.');
    expect(splitProblem(Number.NaN, parts(1, 1))).toBe('Only money out can be split.');
  });

  it('checks the number of parts', () => {
    expect(splitProblem(10, [])).toBe('Add at least two parts.');
    expect(splitProblem(10, parts(10))).toBe('Add at least two parts.');
    expect(splitProblem(21, parts(...Array<number>(21).fill(1)))).toBe('Use 20 parts or fewer.');
  });

  it('asks for a category before an amount', () => {
    expect(splitProblem(10, [{ category: '  ', amount: 0 }, ...parts(5)])).toBe('Pick a category for every part.');
  });

  it.each([0, -5, Number.NaN, Number.POSITIVE_INFINITY, 1.005, 0.000000001])('refuses a part of %s', amount => {
    expect(splitProblem(10, parts(amount, 5))).toBe('Give every part an amount.');
  });

  it('says how far out the parts are', () => {
    expect(splitProblem(10, parts(4, 5.99))).toBe('£0.01 is left over.');
    expect(splitProblem(10, parts(8, 3.5))).toBe('The parts are £1.50 too much.');
    expect(splitProblem(2000, parts(1, 1))).toBe('£1,998.00 is left over.');
  });
});

describe('splitEvenly', () => {
  it('gives the odd pennies to the earlier parts', () => {
    expect(splitEvenly(10, 3)).toEqual([3.34, 3.33, 3.33]);
    expect(splitEvenly(10, 1)).toEqual([10]);
  });

  it('leaves some parts at 0 when there are too few pence', () => {
    expect(splitEvenly(0.02, 3)).toEqual([0.01, 0.01, 0]);
  });

  it('returns nothing for a count below 1 or not whole', () => {
    expect(splitEvenly(10, 0)).toEqual([]);
    expect(splitEvenly(10, -2)).toEqual([]);
    expect(splitEvenly(10, 2.5)).toEqual([]);
  });
});

describe('liveSplits', () => {
  it('returns parts in position order without the stored fields', () => {
    const input = stored('a', 41.7, 22.5).reverse();
    const result = liveSplits([row('a', 64.2)], input);
    expect(result.get('a')).toEqual(parts(41.7, 22.5));
    expect(input[0]!.position).toBe(1);
  });

  it('is empty for empty input', () => {
    expect(liveSplits([], []).size).toBe(0);
    expect(liveSplits([row('a', 10)], []).size).toBe(0);
    expect(liveSplits([], stored('a', 5, 5)).size).toBe(0);
  });

  it.each([
    ['one part', 10, stored('a', 10)],
    ['an amount that changed by 1p', 10.01, stored('a', 5, 5)],
    ['money in', -10, stored('a', -5, -5)],
    ['a zero part', 10, stored('a', 10, 0)],
    ['a negative part', 10, stored('a', 15, -5)],
    ['a blank category', 10, [...stored('a', 5), { transactionId: 'a', position: 1, category: ' ', amount: 5 }]],
  ])('leaves out %s', (_, amount, rows) => {
    expect(liveSplits([row('a', amount)], rows).size).toBe(0);
  });
});

describe('applyTransactionSplits', () => {
  const splitOf = (...amounts: number[]) => new Map([['a', parts(...amounts)]]);

  it('replaces a payment with its parts exactly as saved, leaving other rows alone', () => {
    const ledger = [row('a', 64.2), row('b', 3)];
    const result = applyTransactionSplits(ledger, splitOf(41.7, 22.5));
    expect(result).toEqual([
      { ...ledger[0], id: 'a#1', partOf: 'a', category: 'Category 1', amount: 41.7, bankAmount: 64.2 },
      { ...ledger[0], id: 'a#2', partOf: 'a', category: 'Category 2', amount: 22.5, bankAmount: 64.2 },
      ledger[1],
    ]);
    expect(result[2]).toBe(ledger[1]);
    expect(pence(result)).toBe(pence(ledger));
  });

  it('shares a refunded payment in proportion', () => {
    const result = applyTransactionSplits([row('a', 54.2)], splitOf(41.7, 22.5));
    expect(result.map(r => r.amount)).toEqual([35.2, 19]);
    expect(pence(result)).toBe(5420);
  });

  it('gives a tied penny to the earlier part', () => {
    const result = applyTransactionSplits([row('a', 10)], splitOf(4, 4, 4));
    expect(result.map(r => r.amount)).toEqual([3.34, 3.33, 3.33]);
  });

  it('keeps only the first of three equal parts when a refund leaves 1p', () => {
    const result = applyTransactionSplits([row('a', 0.01)], splitOf(3, 3, 3));
    expect(result.map(r => [r.id, r.amount])).toEqual([['a#1', 0.01]]);
  });

  it('drops a 0p part without renumbering the rest', () => {
    const result = applyTransactionSplits([row('a', 0.01)], splitOf(0.01, 5, 0.01));
    expect(result.map(r => [r.id, r.amount])).toEqual([['a#2', 0.01]]);
  });

  it.each([0, -12.5])('passes a row of %s through unsplit', amount => {
    const ledger = [row('a', amount)];
    expect(applyTransactionSplits(ledger, splitOf(5, 5))[0]).toBe(ledger[0]);
  });

  it('returns a copy with the same rows when nothing is split, and handles an empty ledger', () => {
    const ledger = [row('a', 10)];
    const result = applyTransactionSplits(ledger, new Map());
    expect(result).not.toBe(ledger);
    expect(result[0]).toBe(ledger[0]);
    expect(applyTransactionSplits([], splitOf(5, 5))).toEqual([]);
  });

  it('stays exact on a very large payment', () => {
    const result = applyTransactionSplits([row('a', 9_999_999.99)], splitOf(7_000_000.01, 3_000_000));
    expect(pence(result)).toBe(999_999_999);
  });

  it('does not mutate its inputs', () => {
    const ledger = Object.freeze([Object.freeze(row('a', 54.2))]);
    const split = Object.freeze(parts(41.7, 22.5).map(part => Object.freeze(part)));
    applyTransactionSplits(ledger, new Map([['a', split]]));
    expect(ledger[0]).toEqual(row('a', 54.2));
    expect(split).toEqual(parts(41.7, 22.5));
  });

  it('always sums to the row in pence over 200 seeded cases', () => {
    let seed = 12345;
    const next = (max: number) => {
      seed = (seed * 48271) % 2147483647;
      return 1 + (seed % max);
    };
    for (let n = 0; n < 200; n += 1) {
      const amounts = Array.from({ length: 1 + next(MAX_SPLIT_PARTS - 1) }, () => next(50_000) / 100);
      const ledger = [row('a', next(100_000) / 100), row('b', next(100_000) / 100)];
      const result = applyTransactionSplits(ledger, splitOf(...amounts));
      expect(pence(result)).toBe(pence(ledger));
      expect(result.every(r => r.amount > 0)).toBe(true);
    }
  });
});
