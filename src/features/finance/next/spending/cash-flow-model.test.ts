import { describe, expect, it } from 'vitest';
import { monthlyCashFlow, summariseCashFlow, type CashFlowTransaction } from '@/lib/finance/cash-flow';
import {
  bestMonth, cashRange, changePercent, chartColumns, foldPayers, monthCauses, monthReview,
  netWorthStepPassed, ownMoneyMoved, payerShares, spendBetween, spendRows, yearBefore,
} from './cash-flow-model';

let n = 0;
const row = (date: string, amount: number, category = 'Home', payer = 'Acme Works'): CashFlowTransaction => ({
  id: `t${n++}`, date, name: payer, amount, category, accountId: null, payer,
});
const months = (rows: CashFlowTransaction[], end = '2026-08', current = '2026-09') =>
  monthlyCashFlow(rows, '2026-01', end, current);
const usual = (m: string) => [row(`${m}-01`, -3000), row(`${m}-02`, 2000)];

describe('cashRange', () => {
  const custom = { start: '2025-02', end: '2025-02' };
  it('includes the month under way and stops at today', () => {
    expect(cashRange('3m', '2026-01-15', 2026, custom)).toEqual({ startMonth: '2025-11', endMonth: '2026-01', from: '2025-11-01', to: '2026-01-15' });
    expect(cashRange('12m', '2026-12-22', 2026, custom).from).toBe('2026-01-01');
    expect(cashRange('year', '2026-12-22', 2025, custom).to).toBe('2025-12-31');
    expect(cashRange('custom', '2026-12-22', 2026, custom).to).toBe('2025-02-28');
  });
});

describe('monthReview', () => {
  const review = (rows: CashFlowTransaction[], nameOf?: (name: string) => string) => {
    const all = months(rows);
    return monthReview(all[all.length - 1]!, all.slice(0, -1), nameOf);
  };
  const spent = (amounts: number[], category = 'Food') => amounts.map((amount, i) => row(`2026-0${i + 4}-05`, amount, category));
  it('takes the middle month, not the average, and passes over one with nothing recorded', () => {
    expect(review([row('2026-02-05', 20, 'Food'), ...spent([10, 30.01, 900]), row('2026-08-05', 60, 'Food')]))
      .toEqual({ usualIn: 0, usualOut: 25.01, changed: [{ name: 'Food', spent: 60, usual: 25.01 }] });
  });
  it('needs three months before, and a finished one', () => {
    expect(review([...spent([10, 10]), row('2026-08-05', 60, 'Food')])).toBeNull();
    const all = monthlyCashFlow(spent([10, 10, 10, 10, 60]), '2026-04', '2026-08', '2026-08');
    expect(monthReview(all[4]!, all.slice(0, 4))).toBeNull();
  });
  it('names a change of £10 or more, one that stopped too, the largest first', () => {
    const rows = [...spent([50, 50, 50, 50, 59.99]), ...spent([20, 20, 20, 20, 30], 'Fares'), ...spent([40, 40, 40, 40], 'Gym')];
    expect(review(rows)!.changed).toEqual([{ name: 'Gym', spent: 0, usual: 40 }, { name: 'Fares', spent: 30, usual: 20 }]);
  });
  it('adds up what goes under one name', () => {
    const rows = [...spent([80, 80, 80, 80]), row('2026-08-05', 50, 'food'), row('2026-08-06', 45, 'Snacks')];
    expect(review(rows, name => (name === 'Snacks' || name === 'food' ? 'Food' : name))!.changed).toEqual([{ name: 'Food', spent: 95, usual: 80 }]);
  });
});

describe('monthCauses', () => {
  it('says nothing under three finished months, or for no rows', () => {
    const rows = [...usual('2026-01'), ...usual('2026-02'), row('2026-02-10', 900, 'Travel')];
    expect(monthCauses(months(rows, '2026-02'), rows)).toEqual([]);
    expect(monthCauses([], [])).toEqual([]);
  });
  it('names a holiday month and a bonus', () => {
    const rows = [
      ...['01', '02', '03', '04'].flatMap(m => usual(`2026-${m}`)),
      row('2026-03-10', 1104, 'Travel'),
      row('2026-04-28', -560, 'Income', 'Bonus Ltd'),
    ];
    expect(monthCauses(months(rows, '2026-04'), rows)).toEqual([
      { key: '2026-03', side: 'out', name: 'Travel', excess: 1104 },
      { key: '2026-04', side: 'in', name: 'Bonus Ltd', excess: 560 },
    ]);
  });
  it('never labels the month under way, and keeps at most three', () => {
    const rows = [
      ...['01', '02', '03', '04', '05', '06', '07', '08', '09'].flatMap(m => usual(`2026-${m}`)),
      ...['01', '02', '03', '04'].map((m, i) => row(`2026-${m}-10`, 500 + i * 100, 'Travel')),
      row('2026-09-10', 9000, 'Travel'),
    ];
    const causes = monthCauses(months(rows, '2026-09'), rows);
    expect(causes.map(c => c.key)).toEqual(['2026-04', '2026-03', '2026-02']);
  });
});

describe('ownMoneyMoved', () => {
  const tx = [
    { id: 'out', date: '2026-03-31', amount: 100 },
    { id: 'in', date: '2026-04-01', amount: -100 },
    { id: 'single', date: '2026-04-02', amount: 40.1 },
    { id: 'spend', date: '2026-04-02', amount: 999 },
  ];
  const ids = new Set(['out', 'in', 'single']);
  const pairs = [{ outflowId: 'out', inflowId: 'in' }];
  it('counts a pair once, a straddling pair once, and a single leg', () => {
    expect(ownMoneyMoved(tx, ids, pairs, '2026-01-01', '2026-12-31')).toBe(140.1);
    expect(ownMoneyMoved(tx, ids, pairs, '2026-04-01', '2026-04-30')).toBe(140.1);
    expect(ownMoneyMoved(tx, ids, pairs, '2026-03-01', '2026-03-31')).toBe(100);
    expect(ownMoneyMoved([], ids, pairs, '2026-01-01', '2026-12-31')).toBe(0);
  });
});

describe('like for like', () => {
  it('runs through the same day a year earlier', () => {
    expect(yearBefore('2026-01-01', '2026-12-22')).toEqual({ from: '2025-01-01', to: '2025-12-22' });
    const rows = [row('2025-03-15', 10), row('2025-03-16', 99), row('2025-03-02', -5)];
    expect(spendBetween(rows, '2025-03-01', yearBefore('2026-03-01', '2026-03-15').to)?.total).toBe(10);
    expect(spendBetween(rows, '2024-01-01', '2024-12-31')).toBeNull();
    expect(changePercent(10, 0)).toBeNull();
    expect(changePercent(106, 100)).toBe(6);
  });
  it('handles 29 February', () => {
    expect(yearBefore('2028-02-01', '2028-02-29').to).toBe('2027-02-28');
    expect(yearBefore('2025-02-01', '2025-02-28').to).toBe('2024-02-29');
  });
});

describe('rows and shares', () => {
  it('folds categories into everything else, which adds up', () => {
    const rows = [row('2026-01-05', 30, 'A'), row('2026-01-05', 20, 'B'), row('2026-01-05', 10, 'C'), row('2025-01-05', 8, 'C'), row('2025-01-05', 2, 'Gone')];
    const { rest } = spendRows(summariseCashFlow(months(rows, '2026-01')).categories, 60, 1, spendBetween(rows, '2025-01-01', '2025-12-31'), 2);
    expect(rest).toMatchObject({ amount: 10, earlier: 10, share: 16.7 });
    expect(spendRows([], 0, 0, null)).toEqual({ top: [], others: [], rest: null });
  });
  it('shares money in by payer, refunds included, to the In total', () => {
    const rows = [row('2026-01-05', -75, 'Income', 'Alpha Co'), row('2026-01-06', -25, 'Shopping', 'Beta Co'), row('2026-01-07', 40)];
    const all = payerShares(months(rows), rows);
    expect(all).toEqual([{ name: 'Alpha Co', amount: 75, share: 75 }, { name: 'Beta Co', amount: 25, share: 25 }]);
    expect(foldPayers(all, 1).others).toEqual({ name: 'Everyone else', amount: 25, share: 25 });
    expect(payerShares([], [])).toEqual([]);
  });
});

describe('chart and year', () => {
  it('leaves out months to come and groups long ranges by year', () => {
    const rows = [row('2026-01-05', -10)];
    const list = monthlyCashFlow(rows, '2026-01', '2026-12', '2026-02');
    expect(chartColumns(list, []).map(c => [c.key, c.soFar])).toEqual([['2026-01', false], ['2026-02', true]]);
    const long = monthlyCashFlow(rows, '2025-01', '2026-12', '2026-12');
    expect(chartColumns(long, summariseCashFlow(long).byYear).map(c => c.key)).toEqual(['2025', '2026']);
    expect(bestMonth(list)?.key).toBe('2026-01');
    expect(bestMonth([])).toBeNull();
  });
  it('finds the highest step first crossed', () => {
    const at = (month: string, netWorth: number) => ({ month, netWorth, assets: netWorth, liabilities: 0, source: 'snapshot' as const });
    const series = [at('2025-12', 8500), at('2026-02', 9200), at('2026-05', 31000), at('2026-06', 20000), at('2026-07', 32000)];
    expect(netWorthStepPassed(series, 2026, '2026-12')).toEqual({ step: 30000, month: '2026-05' });
    expect(netWorthStepPassed(series.slice(0, 2), 2026, '2026-12')).toEqual({ step: 9000, month: '2026-02' });
    expect(netWorthStepPassed([at('2026-01', 50000)], 2026, '2026-12')).toBeNull();
    expect(netWorthStepPassed([], 2026, '2026-12')).toBeNull();
  });
});
