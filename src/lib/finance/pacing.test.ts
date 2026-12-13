import { describe, expect, it } from 'vitest';
import type { BalanceForecast } from './balance-forecast';
import { safeToSpendUntilPayday, computeLiquidCash, computeSpendPacing, inferPaydayFromRecords } from './pacing';

describe('computeSpendPacing', () => {
  it('computes payday cycle bounds and cumulative spend vs budget pace', () => {
    const res = computeSpendPacing({
      transactions: [
        { date: '2026-11-26', amount: 100 },
        { date: '2026-12-02', amount: 150 },
      ],
      today: '2026-12-09',
      cycleMode: 'payday',
      payDayOfMonth: 25,
      monthlyBudget: 1500,
    });
    expect(res.cycleStart).toBe('2026-11-25');
    expect(res.cycleEnd).toBe('2026-12-24');
    expect(res.actualToDate).toBe(250);
    expect(res.currentDayIndex).toBe(15);
    expect(res.deltaVsBudget).not.toBeNull();
    expect(res.deltaVsBudget!).toBeLessThan(0);
  });

  it('omits budget pace when no budget is set and falls back to calendar mode when payday is unknown', () => {
    const res = computeSpendPacing({
      transactions: [{ date: '2026-12-02', amount: 120 }],
      today: '2026-12-09',
      cycleMode: 'payday',
      payDayOfMonth: null,
      monthlyBudget: null,
    });
    expect(res.cycleMode).toBe('calendar');
    expect(res.budgetPaceToDate).toBeNull();
    expect(res.deltaVsBudget).toBeNull();
    expect(res.series.every(pt => pt.budgetPace === null)).toBe(true);
  });
});

describe('inferPaydayFromRecords', () => {
  it('prefers payslip modal day, then salary deposits, then explicit setting', () => {
    expect(inferPaydayFromRecords({
      payslips: [{ payDate: '2026-11-28' }, { payDate: '2026-10-28' }, { payDate: '2026-09-27' }],
      fallbackPayDay: 25,
    })).toEqual({ dayOfMonth: 28, source: 'payslips' });

    expect(inferPaydayFromRecords({
      transactions: [
        { date: '2026-11-26', amount: -3200, category: 'Income' },
        { date: '2026-10-26', amount: -3200, category: 'Income' },
      ],
      fallbackPayDay: 25,
    })).toEqual({ dayOfMonth: 26, source: 'deposits' });

    expect(inferPaydayFromRecords({ fallbackPayDay: null })).toEqual({ dayOfMonth: null, source: 'none' });
  });
});

describe('computeLiquidCash', () => {
  it('excludes closed accounts and counts live credit card balances owed', () => {
    const accounts = [
      { type: 'checking', balance: 2500 },
      { type: 'checking', balance: 999, closedOn: '2026-01-01' },
      { type: 'savings', balance: 10000 },
      { type: 'credit', balance: -600 },
      { type: 'credit', balance: -400, closedOn: '2025-12-01' },
    ];
    const liquid = computeLiquidCash(accounts);
    expect(liquid.checkingCash).toBe(2500);
    expect(liquid.savingsCash).toBe(10000);
    expect(liquid.cashAndSavings).toBe(12500);
    expect(liquid.liveCreditCardDebt).toBe(600);
    expect(liquid.netLiquidCash).toBe(11900);

  });
});

describe('safeToSpendUntilPayday', () => {
  const mk = (
    balances: [string, number][],
    events: { date: string; kind: 'pay' | 'bill'; amount: number }[],
    extra: Record<string, unknown> = {},
  ): BalanceForecast => ({
    available: true,
    startBalance: balances[0][1],
    lowest: { date: balances[0][0], balance: balances[0][1] },
    firstBelowZero: null,
    endBalance: balances[balances.length - 1][1],
    payModelled: true,
    payPerPayday: 0,
    points: balances.map(([date, balance]) => ({ date, balance })),
    events: events.map(e => ({ ...e, label: e.kind })),
    overdue: [],
    unplaced: [],
    excluded: [],
    ...extra,
  } as BalanceForecast);
  const acc: { type: string; balance: number; closedOn?: string }[] = [{ type: 'checking', balance: 100 }];
  const run = (forecast: BalanceForecast, accounts = acc) => {
    const r = safeToSpendUntilPayday({ forecast, accounts, today: '2026-12-10' });
    if (r === null) throw new Error('unavailable');
    return r;
  };

  it('goes negative from an overdraft start', () => {
    const r = run(mk([['2026-12-10', -50], ['2026-12-11', -50]], []));
    expect(r.safeToSpend).toBe(-50);
    expect(r.startBalance).toBe(-50);
  });

  it('lowers the figure for a bill before payday', () => {
    const f = mk(
      [['2026-12-10', 500], ['2026-12-11', 300], ['2026-12-12', 300]],
      [{ date: '2026-12-11', kind: 'bill', amount: 200 }, { date: '2026-12-12', kind: 'pay', amount: 1000 }],
    );
    const r = run(f);
    expect(r.safeToSpend).toBe(300);
    expect(r.billsBeforePayday).toBe(200);
    expect(r.nextPayday).toBe('2026-12-12');
  });

  it('ignores bills on or after payday, and the pay day itself', () => {
    const f = mk(
      [['2026-12-10', 500], ['2026-12-11', 500], ['2026-12-12', 100], ['2026-12-13', 100]],
      [{ date: '2026-12-12', kind: 'pay', amount: 0 }, { date: '2026-12-12', kind: 'bill', amount: 400 }],
    );
    const r = run(f);
    expect(r.safeToSpend).toBe(500);
    expect(r.billsBeforePayday).toBe(0);
  });

  it('ends at month end inclusive when no pay event exists', () => {
    const f = mk(
      [['2026-12-10', 500], ['2026-12-31', 200], ['2027-01-01', 50]],
      [{ date: '2026-12-31', kind: 'bill', amount: 300 }, { date: '2027-01-01', kind: 'bill', amount: 150 }],
    );
    const r = run(f);
    expect(r.nextPayday).toBeNull();
    expect(r.until).toBe('2026-12-31');
    expect(r.safeToSpend).toBe(200);
    expect(r.billsBeforePayday).toBe(300);
  });

  it('subtracts card debt and carries what was left out', () => {
    const f = mk([['2026-12-10', 500]], [], {
      overdue: [{ amount: 20 }, { amount: 5.5 }],
      unplaced: [{}],
      excluded: [{ date: '2026-12-10' }, { date: '2026-12-11' }, { date: '2026-12-12' }, { date: '2027-01-20' }],
    });
    const r = run(f, [{ type: 'checking', balance: 500 }, { type: 'credit', balance: -120.25 }]);
    expect(r.liveCreditCardDebt).toBe(120.25);
    expect(r.safeToSpend).toBe(379.75);
    expect([r.overdueCount, r.overdueTotal, r.unplacedCount, r.excludedCount]).toEqual([2, 25.5, 1, 3]);
  });

  it('is null when the forecast is unavailable, even with an unreadable balance', () => {
    const f = { available: false, reason: 'unknown_balance', points: [], events: [], overdue: [], unplaced: [], excluded: [] } as BalanceForecast;
    expect(safeToSpendUntilPayday({ forecast: f, accounts: [{ type: 'checking', balance: NaN }], today: '2026-12-10' })).toBeNull();
  });

  it('always equals start balance less bills before payday less card debt', () => {
    const f = mk(
      [['2026-12-10', 500.1], ['2026-12-11', 300.05]],
      [{ date: '2026-12-11', kind: 'bill', amount: 200.05 }, { date: '2026-12-12', kind: 'pay', amount: 1000 }],
    );
    const r = run(f, [{ type: 'checking', balance: 500.1 }, { type: 'credit', balance: -0.2 }]);
    expect(r.safeToSpend).toBe(Math.round((r.startBalance - r.billsBeforePayday - r.liveCreditCardDebt) * 100) / 100);
    expect(r.safeToSpend).toBe(299.85);
  });
});
