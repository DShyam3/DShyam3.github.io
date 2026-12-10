import { describe, expect, it } from 'vitest';
import { computeLiquidCash, computeSafeToSpend, computeSpendPacing, inferPaydayFromRecords } from './pacing';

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

describe('computeLiquidCash & computeSafeToSpend', () => {
  it('excludes closed accounts and subtracts unpaid bills and live credit card balances from checking cash', () => {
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

    const safe = computeSafeToSpend({ accounts, unpaidBillsAmount: 400 });
    expect(safe.checkingCash).toBe(2500);
    expect(safe.liveCreditCardDebt).toBe(600);
    expect(safe.unpaidBills).toBe(400);
    expect(safe.safeToSpend).toBe(1500);
  });
});
