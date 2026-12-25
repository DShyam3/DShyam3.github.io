import { describe, expect, it } from 'vitest';
import { financeYearReview } from './finance-year-review';
import { hideFingerprint } from './people';
import { monthlyCashFlow, summariseCashFlow } from './cash-flow';
import type { MockTransaction } from './types';
import type { NetWorthHistoryPoint } from './net-worth-history';

let n = 0;
const tx = (date: string, amount: number, merchant: string, category = 'Groceries'): MockTransaction => ({
  id: `t${++n}`, date, amount, merchant, name: merchant, category, isReviewed: true,
});
const nw = (...v: [string, number][]): NetWorthHistoryPoint[] =>
  v.map(([month, netWorth]) => ({ month, netWorth }) as NetWorthHistoryPoint);

const none = new Set<string>();

describe('financeYearReview', () => {
  it('gives zeros and nulls for an empty year, never NaN', () => {
    const r = financeYearReview({ year: 2024, today: '2026-12-13', ledger: [], netWorthSeries: [], subscriptionPaymentIds: none });
    expect(r).toMatchObject({
      income: 0, spend: 0, net: 0, savingsRatePercent: null, monthsCovered: 12, isPartial: false,
      topCategories: [], biggestMonth: null, quietestMonth: null, topMerchants: [], merchantCount: 0,
      subscriptionSpend: 0, subscriptionShareOfSpend: null, netWorth: null,
    });
  });

  it('counts only elapsed months for the current year', () => {
    const ledger = [
      tx('2026-01-10', 100, 'Shop'), tx('2026-02-10', 40, 'Shop'), tx('2026-03-01', 999, 'Shop'),
      tx('2026-01-25', -1000, 'Employer', 'Income'),
    ];
    const r = financeYearReview({ year: 2026, today: '2026-02-20', ledger, netWorthSeries: [], subscriptionPaymentIds: none });
    expect(r).toMatchObject({ isPartial: true, monthsCovered: 2, income: 1000, spend: 140, net: 860, savingsRatePercent: 86 });
    expect(r.biggestMonth).toEqual({ key: '2026-01', spend: 100 });
    expect(r.quietestMonth).toEqual({ key: '2026-02', spend: 40 });
  });

  it('matches summariseCashFlow over the same months', () => {
    const ledger = [tx('2026-01-05', 12.34, 'A', 'Eating'), tx('2026-02-05', 0.66, 'B'), tx('2026-02-06', -50.1, 'C', 'Income')];
    const r = financeYearReview({ year: 2026, today: '2026-06-01', ledger, netWorthSeries: [], subscriptionPaymentIds: none });
    const s = summariseCashFlow(monthlyCashFlow(
      ledger.map(t => ({ id: t.id, date: t.date, name: t.name, amount: t.amount, category: t.category, accountId: null, payer: t.merchant })),
      '2026-01', '2026-12', '2026-06',
    ));
    expect(r.income).toBe(s.income);
    expect(r.spend).toBe(s.spend);
    expect(r.net).toBe(s.net);
  });

  it('counts a split payment by part in categories and whole at its shop', () => {
    const whole = tx('2026-01-01', 60, 'Tesco');
    const parts = [{ ...whole, id: 'p1', amount: 45 }, { ...whole, id: 'p2', amount: 15, category: 'Household' }];
    const r = financeYearReview({ year: 2026, today: '2026-06-01', ledger: parts, payments: [whole], netWorthSeries: [], subscriptionPaymentIds: none });
    expect(r.spend).toBe(60);
    expect(r.topCategories.map(c => c.name)).toEqual(['Groceries', 'Household']);
    expect(r.topMerchants[0]).toMatchObject({ spend: 60, visits: 1 });
  });

  it('shares merchants and categories over one denominator that includes people', () => {
    const ledger = [
      tx('2026-01-01', 60, 'Tesco', 'Groceries'),
      { ...tx('2026-01-02', 40, 'To Jane Smith', 'Transfers'), name: 'To Jane Smith' },
    ];
    const r = financeYearReview({ year: 2026, today: '2026-06-01', ledger, netWorthSeries: [], subscriptionPaymentIds: none });
    expect(r.spend).toBe(100);
    expect(r.peopleSpend).toBe(40);
    expect(r.topMerchants).toHaveLength(1);
    expect(r.topMerchants[0].sharePercent).toBe(60);
    expect(r.topCategories.find(c => c.name === 'Groceries')?.sharePercent).toBe(60);
  });

  it('passes the hidden people through: a hidden payee is a merchant, not people spend', () => {
    const ledger = [
      tx('2026-01-01', 60, 'Tesco', 'Groceries'),
      { ...tx('2026-01-02', 40, 'To Jane Smith', 'Transfers'), name: 'To Jane Smith' },
    ];
    const r = financeYearReview({
      year: 2026, today: '2026-06-01', ledger, netWorthSeries: [], subscriptionPaymentIds: none,
      dismissed: new Set([hideFingerprint('SMITH J')]),
    });
    expect(r.peopleSpend).toBe(0);
    expect(r.topMerchants).toHaveLength(2);
  });

  it('limits top categories to five with shares of spend', () => {
    const ledger = ['A', 'B', 'C', 'D', 'E', 'F'].map((c, i) => tx('2026-01-01', 10 * (6 - i), `M${c}`, c));
    const r = financeYearReview({ year: 2026, today: '2026-12-01', ledger, netWorthSeries: [], subscriptionPaymentIds: none });
    expect(r.topCategories).toHaveLength(5);
    expect(r.topCategories[0]).toEqual({ name: 'A', amount: 60, sharePercent: 28.6 });
    expect(r.topMerchants).toHaveLength(5);
    expect(r.merchantCount).toBe(6);
  });

  it('sums subscription payments and their share of spend, but not the rest of what one shop sold', () => {
    const ledger = [tx('2026-01-01', 10, 'Netflix'), tx('2026-02-01', 10, 'Netflix'), tx('2026-01-02', 80, 'Netflix'), tx('2025-12-01', 10, 'Netflix')];
    const r = financeYearReview({ year: 2026, today: '2026-12-01', ledger, netWorthSeries: [], subscriptionPaymentIds: new Set([ledger[0]!.id, ledger[1]!.id, ledger[3]!.id]) });
    expect(r.subscriptionSpend).toBe(20);
    expect(r.subscriptionShareOfSpend).toBe(20);
  });

  it('reports net worth from the prior December and filters milestones to the year', () => {
    const series = nw(['2025-11', -5000], ['2025-12', -1000], ['2026-01', 500], ['2026-02', 11_000], ['2026-03', 12_000]);
    const r = financeYearReview({ year: 2026, today: '2026-02-20', ledger: [], netWorthSeries: series, subscriptionPaymentIds: none });
    expect(r.netWorth).toMatchObject({ start: -1000, end: 11_000, change: 12_000, changePercent: 1200 });
    expect(r.netWorth?.milestones.every(m => m.month.startsWith('2026-'))).toBe(true);
    expect(r.netWorth?.milestones.map(m => m.kind)).toContain('crossed_zero');
  });

  it('reports the largest rise within the year, not the largest ever', () => {
    const series = nw(['2025-11', 0], ['2025-12', 50_000], ['2026-01', 50_100], ['2026-02', 50_400], ['2026-03', 50_300]);
    const r = financeYearReview({ year: 2026, today: '2026-12-01', ledger: [], netWorthSeries: series, subscriptionPaymentIds: none });
    const rises = r.netWorth?.milestones.filter(m => m.kind === 'largest_rise');
    expect(rises).toEqual([{ month: '2026-02', kind: 'largest_rise', level: 300, netWorth: 50_400 }]);
  });

  it('counts the rise from the prior December into January, and omits it when nothing rises', () => {
    const up = financeYearReview({
      year: 2026, today: '2026-12-01', ledger: [], subscriptionPaymentIds: none, netWorthSeries: nw(['2025-12', 100], ['2026-01', 900]),
    });
    expect(up.netWorth?.milestones.find(m => m.kind === 'largest_rise')).toMatchObject({ month: '2026-01', level: 800 });
    const down = financeYearReview({
      year: 2026, today: '2026-12-01', ledger: [], subscriptionPaymentIds: none, netWorthSeries: nw(['2025-12', 900], ['2026-01', 100]),
    });
    expect(down.netWorth?.milestones.some(m => m.kind === 'largest_rise')).toBe(false);
  });

  it('uses gross merchant spend, unaffected by a negative row on a subscription', () => {
    const ledger = [tx('2026-01-01', 10, 'Netflix'), tx('2026-01-02', -500, 'Netflix', 'Income')];
    const r = financeYearReview({ year: 2026, today: '2026-12-01', ledger, netWorthSeries: [], subscriptionPaymentIds: new Set(ledger.map(t => t.id)) });
    expect(r.subscriptionSpend).toBe(10);
    expect(r.topMerchants[0].spend).toBe(10);
  });

  it('starts from the first point in the year when there is no prior December', () => {
    const r = financeYearReview({
      year: 2026, today: '2026-12-01', ledger: [], subscriptionPaymentIds: none,
      netWorthSeries: nw(['2026-02', 0], ['2026-05', 300]),
    });
    expect(r.netWorth).toMatchObject({ start: 0, end: 300, change: 300, changePercent: null });
  });

  it('is null for net worth when no end point is in the year', () => {
    const r = financeYearReview({
      year: 2026, today: '2026-12-01', ledger: [], subscriptionPaymentIds: none, netWorthSeries: nw(['2025-12', 100]),
    });
    expect(r.netWorth).toBeNull();
  });
});
