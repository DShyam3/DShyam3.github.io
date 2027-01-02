import { describe, expect, it } from 'vitest';
import type { FinanceAlert } from '@/lib/finance';
import { pathForTab } from '../../surfaces';
import { monthReady, needsYou } from './needs-you';

const none = { alerts: [], fixes: [], rebalance: null, insights: [], asksBills: true, behind: [], forecast: null, today: '2026-12-10' };
const fix = (kind: 'refund_match' | 'category_fix', fromCategory = 'Travel') => ({ kind, fingerprint: kind, fromCategory }) as never;
const suggestion = (categoryName: string, direction: 'up' | 'down' = 'up') => ({
  categoryId: categoryName, categoryName, currentBudget: 200, suggestedBudget: 260, delta: 60, threeMonthAvg: 258.4, direction,
});

describe('needsYou', () => {
  it('is empty when nothing needs a decision', () => {
    expect(needsYou(none)).toEqual([]);
  });

  it('puts the worst first and keeps the given order within a severity', () => {
    const items = needsYou({
      ...none,
      alerts: [
        { code: 'no_budget', severity: 'info' },
        { code: 'bills_overdue', severity: 'critical', count: 2, total: 39.9 },
        { code: 'over_budget', severity: 'warning', overBy: 22.99 },
      ],
      fixes: [fix('refund_match'), fix('category_fix'), fix('category_fix'), fix('category_fix', 'Uncategorised')],
      rebalance: { fingerprint: 'drift', suggestions: [suggestion('Groceries')], netMonthlyDelta: 60 },
      insights: [{ code: 'subscription_price_hike', fingerprint: 'hike', severity: 'warning', merchantName: 'Music', slug: 'music', from: 10.99, to: 11.99, deltaPercent: 9, changedOn: '2026-12-01' }],
    });
    expect(items.map(i => i.key)).toEqual(['over_budget', 'fixes', 'hike', 'no_budget', 'drift']);
    expect(items[1]).toMatchObject({ title: '3 payments to fix', detail: '1 refund to match and 2 categories to change', to: '/finance/spending/review?show=fixes' });
    expect(items[4]).toMatchObject({ title: 'Groceries budget looks low', detail: '£258.40 a month lately, £200.00 set' });
  });

  it('warns before the current accounts go below zero, first of all when it is near', () => {
    const forecast = { available: true, payModelled: true, startBalance: 100, firstBelowZero: '2026-12-20', lowest: { date: '2026-12-22', balance: -45.5 } };
    const alerts = [{ code: 'over_budget', severity: 'warning', overBy: 5 } as const];
    const ask = (over = {}, today = none.today) => needsYou({ ...none, today, forecast: { ...forecast, ...over } as never });
    expect(needsYou({ ...none, alerts, forecast: forecast as never })).toMatchObject([
      { key: 'below_zero', severity: 'critical', title: 'Current accounts go below zero on 20 Dec', detail: 'As low as -£45.50 on 22 Dec, before everyday spending' }, { key: 'over_budget' }]);
    expect(ask({}, '2026-11-30')[0]!.severity).toBe('warning');
    // A bill due today has not been taken yet.
    expect(ask({}, '2026-12-20')[0]!.title).toBe('Current accounts go below zero today');
    expect(ask({ startBalance: -5 }, '2026-12-20')[0]!.title).toBe('Current accounts are below zero');
  });

  it('gives no warning from a forecast with no pay in it, or one that stays above zero', () => {
    const forecast = { available: true, payModelled: false, firstBelowZero: '2026-12-20', lowest: { date: '2026-12-22', balance: -45.5 } };
    expect(needsYou({ ...none, forecast: forecast as never })).toEqual([]);
    expect(needsYou({ ...none, forecast: { ...forecast, payModelled: true, firstBelowZero: null } as never })).toEqual([]);
  });

  it('names a bank that is out of date, and counts several in one line', () => {
    const late = { name: 'Acorn', why: 'late', since: '2026-12-07T05:00:00Z' } as const;
    const stopped = { name: 'Birch', why: 'stopped', since: '2026-12-02T09:00:00Z' } as const;
    expect(needsYou({ ...none, behind: [late] })).toMatchObject([{ severity: 'critical', title: 'Acorn has not synced', detail: 'Last on 7 Dec. New payments are missing', to: pathForTab('accounts') }]);
    expect(needsYou({ ...none, behind: [stopped] })).toMatchObject([{ title: 'Birch stopped sharing', detail: 'On 2 Dec. Reconnect it to see new payments' }]);
    expect(needsYou({ ...none, behind: [late, stopped] })).toMatchObject([{ title: '2 banks are out of date', detail: 'Acorn and Birch. New payments are missing' }]);
  });

  it('leaves out bills due soon, which Coming up already lists', () => {
    expect(needsYou({ ...none, alerts: [{ code: 'bills_due_soon', severity: 'warning', count: 1, total: 10, withinDays: 7 }] })).toEqual([]);
  });

  it('says bills are late when they cannot be asked about one by one', () => {
    expect(needsYou({ ...none, asksBills: false, alerts: [{ code: 'bills_overdue', severity: 'critical', count: 1, total: 25 }] })).toMatchObject([{ title: '1 bill looks late', detail: '£25.00 in all' }]);
  });

  it('lets only spotted items be hidden', () => {
    const items = needsYou({
      ...none,
      alerts: [{ code: 'over_budget', severity: 'warning', overBy: 1 }],
      insights: [{ code: 'fee_leak', fingerprint: 'fees', severity: 'info', total12m: 14.2, count: 1, transactionIds: ['f1'] }],
    });
    expect(items.map(i => i.dismiss)).toEqual([undefined, 'fees']);
    expect(items[1].detail).toBe('1 currency, interest or bank fee in 12 months');
    expect(items[1].things).toEqual(['payment:f1']);
  });

  it('gives each goal its own key', () => {
    const goal = (goalId: string): FinanceAlert => ({ code: 'goal_off_track', severity: 'warning', goalId, goalName: 'Trip', monthsNeeded: 1, monthsAvailable: 0 });
    const items = needsYou({ ...none, alerts: [goal('a'), goal('b')] });
    expect(items.map(i => i.key)).toEqual(['goal:a', 'goal:b']);
    expect(items[0].detail).toBe('Needs about 1 month, has 0');
  });

  it('puts a short emergency fund and its late goal on one line', () => {
    const [item, ...others] = needsYou({ ...none, alerts: [{ code: 'emergency_fund_short', severity: 'critical', shortfall: 500, target: 8000, goalId: 'e', late: { monthsNeeded: 6, monthsAvailable: 3 } }] });
    expect(others).toEqual([]);
    expect(item).toMatchObject({ detail: '£500.00 under its £8,000.00 target. Needs about 6 months, has 3', things: ['goal:e'] });
  });

  it('names several drifted budgets together', () => {
    const [item] = needsYou({ ...none, rebalance: { fingerprint: 'd', suggestions: [suggestion('Groceries'), suggestion('Travel', 'down'), suggestion('Gifts')], netMonthlyDelta: 0 } });
    expect(item).toMatchObject({ title: '3 budgets no longer fit', detail: 'Groceries, Travel and Gifts' });
  });

  it('says which way the tax went', () => {
    const [item] = needsYou({ ...none, alerts: [{ code: 'tax_code_check', severity: 'warning', taxCode: '1257L', isEmergencyCode: false, actualMonthlyTax: 300, expectedMonthlyTax: 250, monthlyDiff: 50 }] });
    expect(item).toMatchObject({ title: 'Check your tax code', detail: '£50.00 more tax than expected on your latest payslip' });
  });

  it('opens the log form for a missing credit score', () => {
    const [item] = needsYou({ ...none, alerts: [{ code: 'credit_scores_due', severity: 'info', bureauNames: ['Experian', 'TransUnion'] }] });
    expect(item).toMatchObject({ detail: 'Experian and TransUnion', to: '/finance/wealth/accounts?log=scores' });
  });

  it('words each date reminder, a rate above a renewal, and lets one be put off', () => {
    const dates = [
      { kind: 'rate', key: 'date:rate:d1:2026-12-15', id: 'd1', name: 'Example Card', on: '2026-12-15', days: 5, rate: 0, then: 20, owed: 1000 },
      { kind: 'card_fee', key: 'date:card_fee:c1:2026-12-11', id: 'c1', name: 'Example Card', on: '2026-12-11', days: 1, fee: 100 },
      { kind: 'renewal', key: 'date:renewal:m1:2026-12-10', id: 'm1', name: 'Example Club', on: '2026-12-10', days: 0, fee: 0 },
    ] as const;
    const alerts = [{ code: 'bills_overdue', severity: 'critical', count: 1, total: 10 } as const];
    const items = needsYou({ ...none, asksBills: false, alerts, dates });
    expect(items.map(i => [i.severity, i.title])).toEqual([
      ['critical', '1 bill looks late'],
      ['warning', 'Your 0% on Example Card ends in 5 days'],
      ['info', "Example Card's yearly fee is due tomorrow"],
      ['info', 'Example Club runs out today'],
    ]);
    expect(items[1]).toMatchObject({ detail: '£1,000.00 owed, then 20%', to: '/finance/wealth/debts', things: ['debt:d1'], dismiss: dates[0].key });
    expect(needsYou({ ...none, dates, dismissed: new Set([dates[0].key]) }).map(i => i.key)).toEqual([dates[1].key, dates[2].key]);
  });

  it('does not also guess at a renewal it has the date of, put off or not', () => {
    const date = { kind: 'renewal', key: 'date:renewal:m1:2026-12-15', id: 'm1', name: 'Example Club', on: '2026-12-15', days: 5, fee: 50 } as const;
    const insights = [{ code: 'annual_renewal_soon', fingerprint: 'annual', severity: 'info', merchantName: 'Example Club', slug: 'example-club', amount: 50, daysUntilRenewal: 5, nextExpectedDate: '2026-12-15' } as const];
    expect(needsYou({ ...none, dates: [date], insights }).map(i => i.key)).toEqual([date.key]);
    expect(needsYou({ ...none, dates: [date], insights, dismissed: new Set([date.key]) })).toEqual([]);
  });

  it('reminds to pay into a current account to avoid its monthly fee, escalating in the final five days', () => {
    const payIn = {
      accountId: 'a1',
      accountName: 'Otter Current',
      target: 2000,
      monthlyFee: 5,
      paidIn: 0,
      remaining: 2000,
      met: false,
      daysLeft: 18,
      month: '2026-12',
    };
    const early = needsYou({ ...none, payIns: [{ ...payIn, daysLeft: 5 }] });
    expect(early).toMatchObject([{
      key: 'payin:a1:2026-12',
      severity: 'warning',
      title: 'Pay £2,000.00 into Otter Current',
      detail: 'To avoid the £5.00 monthly fee · 5 days left',
      things: ['account:a1'],
    }]);
    expect(early[0]!.dismiss).toBeUndefined();
    const late = needsYou({ ...none, payIns: [{ ...payIn, paidIn: 500, remaining: 1500, daysLeft: 4 }] });
    expect(late).toMatchObject([{
      severity: 'critical',
      title: 'Pay £1,500.00 more into Otter Current',
      detail: 'To avoid the £5.00 monthly fee (£500.00 paid in so far) · 4 days left',
    }]);
  });
});

describe('monthReady', () => {
  const month = (key: string, spend: number, income = 0) => ({ key, income, spend, net: income - spend, categories: [], isCurrent: false, isFuture: false }) as never;
  const cash = [month('2026-09', 100), month('2026-10', 100), month('2026-11', 100), month('2026-12', 250)];
  const ready = (today: string, over: { cash?: never[]; short?: { name: string; on: string }[] } = {}) => monthReady(over.cash ?? cash, over.short ?? [], today);

  it('says last month is ready from the 3rd to the 14th', () => {
    expect(['2027-01-02', '2027-01-03', '2027-01-14', '2027-01-15'].map(today => ready(today)?.title)).toEqual([undefined, 'December is ready', 'December is ready', undefined]);
    expect(ready('2027-01-03')).toMatchObject({ dismiss: 'month:2026-12', card: 'month:2026-12', detail: '£150 more went out than usual', to: '/finance/spending/transactions?from=2026-12-01&to=2026-12-31' });
  });

  it('words a quiet month, a usual one, and one with too little before it', () => {
    const last = (spend: number) => ready('2027-01-05', { cash: [...cash.slice(0, 3), month('2026-12', spend)] })!.detail;
    expect([last(60), last(100.2)]).toEqual(['£40 less went out than usual', 'As much went out as usual']);
    expect(ready('2027-01-05', { cash: cash.slice(2) })!.detail).toBe('What came in, and where it went');
  });

  it('says so when a bank is not in to the end of it', () => {
    const acorn = { name: 'Acorn', on: '2026-12-08' };
    // Its own key: put off now, it is told again once all in.
    expect(ready('2027-01-05', { short: [acorn] })).toMatchObject({ title: 'December is nearly ready', detail: 'Nothing from Acorn since 8 Dec', dismiss: 'month:2026-12:nearly', card: 'month:2026-12' });
    expect(ready('2027-01-05', { short: [acorn, { name: 'Birch', on: '2026-12-02' }] })!.detail).toBe('Acorn and Birch stop before it ends');
  });

  it('has nothing to say of a month with no money in it, or another month', () => {
    expect(ready('2027-01-05', { cash: [...cash.slice(0, 3), month('2026-12', 0)] })).toBeNull();
    expect(ready('2027-02-05')).toBeNull();
    expect(ready('2027-01-05', { cash: [] })).toBeNull();
  });

  it('comes before the other warnings, after what cannot wait, and goes once dismissed', () => {
    const late = { name: 'Acorn', why: 'late', since: '2027-01-02T05:00:00Z' } as const;
    const given = { ...none, today: '2027-01-05', month: ready('2027-01-05'), behind: [late], alerts: [{ code: 'over_budget', severity: 'warning', overBy: 5 } as const] };
    expect(needsYou(given).map(item => item.key)).toEqual(['banks_behind', 'month:2026-12', 'over_budget']);
    expect(needsYou({ ...given, dismissed: new Set(['month:2026-12']) }).map(item => item.key)).toEqual(['banks_behind', 'over_budget']);
  });
});
