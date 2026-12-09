import { describe, expect, it } from 'vitest';
import { computeSafeToSpend, computeSpendPacing } from './pacing';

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
    expect(res.deltaVsBudget).toBeLessThan(0);
  });
});

describe('computeSafeToSpend', () => {
  it('subtracts unpaid bills and live credit card balances from checking cash', () => {
    const res = computeSafeToSpend({
      accounts: [
        { type: 'checking', balance: 2500 },
        { type: 'savings', balance: 10000 },
        { type: 'credit', balance: -600 },
      ],
      unpaidBillsAmount: 400,
    });
    expect(res.checkingCash).toBe(2500);
    expect(res.liveCreditCardDebt).toBe(600);
    expect(res.unpaidBills).toBe(400);
    expect(res.safeToSpend).toBe(1500);
  });
});
