import { describe, expect, it } from 'vitest';
import { buildBudgets } from './budget-carry';
import { monthlyNeedsCost, monthsCovered, targetFor, targetMonths } from './emergency-fund';
import { applyTransactionNetting } from './tx-netting';
import { applyTransactionSplits } from './tx-splits';

const categories = [
  { id: 'home', name: 'Home', group: 'needs' as const, items: [{ name: 'Rent' }] },
  { id: 'fun', name: 'Fun', group: 'wants' as const, items: [] },
];
const tx = (date: string, amount: number, category = 'Rent', id = `${date} ${amount}`) => ({ id, date, amount, category });
const cost = (ledger: ReturnType<typeof tx>[], today = '2026-12-10', list = categories) =>
  monthlyNeedsCost(list, buildBudgets(list, () => 0, ledger, today).spent, ledger, today);

describe('monthlyNeedsCost', () => {
  it('takes the three finished months, never the current one or older ones', () => {
    const ledger = [tx('2026-08-31', 9000), tx('2026-09-01', 900), tx('2026-10-15', 1000), tx('2026-11-30', 1100), tx('2026-12-01', 9000)];
    expect(cost(ledger)).toEqual({ amount: 1000, months: ['2026-09', '2026-10', '2026-11'] });
  });

  it('crosses a year, with a leap February', () => {
    const ledger = [tx('2027-11-30', 9000), tx('2027-12-31', 300), tx('2028-01-31', 300), tx('2028-02-29', 600)];
    expect(cost(ledger, '2028-03-01')).toEqual({ amount: 400, months: ['2027-12', '2028-01', '2028-02'] });
  });

  it('leaves out the month the records begin in, unless they begin in its first week', () => {
    expect(cost([tx('2026-11-28', 500)])).toBeNull();
    expect(cost([tx('2026-11-08', 500)])).toBeNull();
    expect(cost([tx('2026-11-07', 500)])).toEqual({ amount: 500, months: ['2026-11'] });
    expect(cost([tx('2026-09-20', 90), tx('2026-10-28', 500), tx('2026-11-28', 700)])).toEqual({ amount: 600, months: ['2026-10', '2026-11'] });
    expect(cost([tx('2026-10-05', 500), tx('2026-11-05', 700)])).toEqual({ amount: 600, months: ['2026-10', '2026-11'] });
  });

  it('counts a month with payments but no needs spend as nought, and leaves out one with no payments', () => {
    expect(cost([tx('2026-09-05', 600), tx('2026-10-05', 50, 'Fun'), tx('2026-11-05', 600)])?.amount).toBe(400);
    expect(cost([tx('2026-09-05', 600), tx('2026-11-05', 700)])).toEqual({ amount: 650, months: ['2026-09', '2026-11'] });
  });

  it('is null with nothing to go on', () => {
    expect(cost([])).toBeNull();
    expect(cost([tx('2026-12-01', 500)])).toBeNull();
    expect(cost([tx('2026-11-05', 50, 'Fun')])).toBeNull();
    expect(cost([tx('2026-11-05', -500)])).toBeNull();
    expect(cost([tx('2026-11-05', 500, 'Fun')], '2026-12-10', categories.slice(1))).toBeNull();
  });

  it('rounds the mean to the penny', () => {
    expect(cost([tx('2026-09-05', 100), tx('2026-10-05', 100), tx('2026-11-05', 100.01)])?.amount).toBe(100);
    expect(cost([tx('2026-10-05', 100), tx('2026-11-05', 100.01)])?.amount).toBe(100.01);
  });

  it('takes off a matched refund, ignores money in, and counts a split by its parts', () => {
    const rows = [tx('2026-11-02', 500, 'Rent', 'a'), tx('2026-11-20', -100, 'Rent', 'b'), tx('2026-11-03', 300, 'Fun', 'c'), tx('2026-11-04', -40, 'Rent', 'd')];
    const netted = applyTransactionNetting(rows, [{ parentTransactionId: 'a', inflowTransactionId: 'b', kind: 'refund' }]);
    const ledger = applyTransactionSplits(netted, new Map([['c', [{ category: 'Rent', amount: 200 }, { category: 'Fun', amount: 100 }]]]));
    expect(cost(ledger)?.amount).toBe(600);
  });
});

describe('months covered and targets', () => {
  it('rounds what is saved down and never goes below nought', () => {
    expect(monthsCovered(5299.99, 1250)).toBe(4.2);
    expect(monthsCovered(7499.99, 1250)).toBe(5.9);
    expect(monthsCovered(7500, 1250)).toBe(6);
    expect(monthsCovered(0.3, 0.1)).toBe(3);
    expect(monthsCovered(0, 1250)).toBe(0);
    expect(monthsCovered(-50, 1250)).toBe(0);
  });

  it('goes past the target when over-funded', () => {
    expect(monthsCovered(10000, 1250)).toBe(8);
    expect(targetMonths(7500, 1250)).toBe(6);
  });

  it('gives a target in months to the nearest one decimal', () => {
    expect(targetMonths(5000, 1100)).toBe(4.5);
    expect(targetMonths(1000, 1100)).toBe(0.9);
  });

  it('rounds the target for N months up to the next £10', () => {
    expect(targetFor(6, 1250)).toBe(7500);
    expect(targetFor(3, 1000.01)).toBe(3010);
    expect(targetFor(1, 0.01)).toBe(10);
  });
});
