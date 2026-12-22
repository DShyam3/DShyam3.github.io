import { describe, expect, it } from 'vitest';
import { comingUp } from './coming-up';
import { forecastBalance, type BalanceForecastInput } from './balance-forecast';
import type { BankAccount, RecurringBill } from './types';

const account = (over: Partial<BankAccount>): BankAccount =>
  ({ id: 'everyday', name: 'Everyday', type: 'checking', issuer: '', balance: 1000, annualFee: 0, ...over });
const bill = (over: Partial<RecurringBill>): RecurringBill =>
  ({ id: 'b', name: 'Bill', amount: 10, dueDate: 1, isPaid: false, frequency: 'monthly', ...over }) as RecurringBill;

const input = (over: Partial<BalanceForecastInput> = {}): BalanceForecastInput => ({
  today: '2026-12-21',
  accounts: [account({}), account({ id: 'card', type: 'credit', balance: -50 })],
  bills: [
    bill({ id: 'broadband', name: 'Broadband', amount: 32.1, dueDate: 22, lastPaidDate: '2026-11-22' }),
    bill({ id: 'music', name: 'Music', amount: 11.99, dueDate: 22, linkedAccountId: 'card', lastPaidDate: '2026-11-22' }),
    bill({ id: 'rent', name: 'Rent', amount: 900.2, dueDate: 26, lastPaidDate: '2026-11-26' }),
    bill({ id: 'gym', name: 'Gym', amount: 25, dueDate: 18, lastPaidDate: '2026-11-18' }),
  ],
  payday: { schedule: 'monthly_date', opts: { payDayOfMonth: 24 }, bankHolidays: [], annualNetPay: 24_000 },
  transactions: [],
  ...over,
});

describe('comingUp', () => {
  it('runs the balance down each bill and up each pay, to the penny', () => {
    const { next } = comingUp(forecastBalance(input()), 4);
    expect(next.map(r => [r.label, r.date, r.leftAfter])).toEqual([
      ['Broadband', '2026-12-22', 967.9],
      // Paid from a card, so the current accounts do not move.
      ['Music', '2026-12-22', null],
      ['Pay', '2026-12-24', 2967.9],
      ['Rent', '2026-12-26', 2067.7],
    ]);
  });

  it('agrees with the forecast at the end of the window', () => {
    const forecast = forecastBalance(input());
    const last = comingUp(forecast, 1000).next.filter(r => r.leftAfter !== null).pop();
    expect(forecast.available === true && forecast.endBalance).toBe(last?.leftAfter);
  });

  it('keeps late bills apart and out of the running balance', () => {
    const { late, next } = comingUp(forecastBalance(input()), 1);
    expect(late).toMatchObject([{ label: 'Gym', date: '2026-12-18', late: true, leftAfter: null }]);
    expect(next).toHaveLength(1);
    expect(next[0].leftAfter).toBe(967.9);
  });

  it('gives every row its own key', () => {
    const { late, next } = comingUp(forecastBalance(input()), 1000);
    const keys = [...late, ...next].map(r => r.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('is empty when there is nothing to forecast from', () => {
    expect(comingUp(forecastBalance(input({ accounts: [] })), 6)).toEqual({ late: [], next: [] });
  });
});
