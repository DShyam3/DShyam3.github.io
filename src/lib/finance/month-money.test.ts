import { describe, expect, it } from 'vitest';
import { forecastBalance } from './balance-forecast';
import { billPaymentsIn, billsGone, billsToAsk, forecastDays, monthMoney, dialMarks } from './month-money';
import type { BankAccount, Goal, MockTransaction, RecurringBill } from './types';

const TODAY = '2026-12-22';
const bill = (id: string, name: string, amount: number, dueDate: number, more: Partial<RecurringBill> = {}): RecurringBill =>
  ({ id, name, amount, dueDate, isPaid: false, frequency: 'monthly', lastPaidDate: `2026-11-${dueDate}`, paidForDueDate: `2026-11-${dueDate}`, ...more });
const tx = (id: string, date: string, name: string, amount: number): MockTransaction => ({ id, date, name, amount, category: 'Home', isReviewed: true, bankAccountId: 'main' });
const goal = (more: Partial<Goal>): Goal => ({ id: 'g', name: 'Trip', targetAmount: 1000, currentAmount: 400, targetDate: '2027-06-01', contributions: [], ...more });
const account = (id: string, type: BankAccount['type'], balance: number): BankAccount => ({ id, name: id, type, issuer: 'Bank', balance, annualFee: 0 });
const forecast = forecastBalance({
  today: TODAY,
  accounts: [account('main', 'checking', 1000), account('card', 'credit', -50)],
  bills: [
    bill('late', 'Gym', 25, 18, { linkedAccountId: 'main' }),
    bill('now', 'Fibre', 30, 22, { linkedAccountId: 'main' }),
    bill('soon', 'Water', 40, 28, { linkedAccountId: 'main' }),
    bill('oncard', 'Films', 13, 28, { linkedAccountId: 'card' }),
  ],
  evidence: new Map(),
  payday: { schedule: 'monthly_date', opts: { payDayOfMonth: 24 }, bankHolidays: [], annualNetPay: 24000 },
  transactions: [],
});

describe('monthMoney', () => {
  const base = { today: TODAY, forecast, landed: 100, spent: 800, billsSeen: 500, bills: { gone: 500, left: 95 }, budget: 1500, goals: [] };

  it('counts a bill once, though it is a bill, a payment and part of the budget', () => {
    const money = monthMoney(base);
    expect(money.expected).toBe(2000);
    expect(money.parts).toEqual([
      { key: 'bills', gone: 500, toCome: 95 },
      { key: 'spending', gone: 300, toCome: 605 },
      { key: 'goals', gone: 0, toCome: 0 },
    ]);
    // Bills and spending together are the whole budget.
    expect(money.spare).toBe(2100 - 1500);
  });

  it('takes a bill ticked by hand out of the budget even when the bank has not shown it', () => {
    expect(monthMoney({ ...base, spent: 300, billsSeen: 0 }).parts.slice(0, 2)).toEqual([
      { key: 'bills', gone: 500, toCome: 95 },
      { key: 'spending', gone: 300, toCome: 605 },
    ]);
  });

  it('expects nothing more once over budget, or with no budget set', () => {
    expect(monthMoney({ ...base, spent: 2400 }).parts[1]).toEqual({ key: 'spending', gone: 1900, toCome: 0 });
    expect(monthMoney({ ...base, budget: 0 }).parts[1]).toEqual({ key: 'spending', gone: 300, toCome: 0 });
    expect(monthMoney({ ...base, spent: 2400 }).spare).toBe(-395);
  });

  it('plans the rest of a month of goals, never past a target or below nothing', () => {
    const put = (amount: number, date = '2026-12-03') => [{ id: 'c', amount, date }];
    const goals = [
      goal({ monthlyContribution: 100, contributions: put(30) }),
      goal({ monthlyContribution: 100, contributions: put(250) }),
      goal({ monthlyContribution: 100, currentAmount: 980, contributions: put(5, '2026-11-30') }),
      goal({ monthlyContribution: 100, currentAmount: 1200 }),
      goal({ monthlyContribution: 100, status: 'archived', contributions: put(9) }),
    ];
    expect(monthMoney({ ...base, goals }).parts[2]).toEqual({ key: 'goals', gone: 280, toCome: 90 });
  });
});

describe('billPaymentsIn', () => {
  it('takes this month only, and one payment once though two bills share its name', () => {
    const rows = [tx('a', '2026-12-02', 'Fibre', 30), tx('b', '2026-11-02', 'Fibre', 30), tx('c', '2026-12-05', 'Corner shop', 8)];
    expect([...billPaymentsIn('2026-12', rows, [bill('1', 'Fibre', 30, 2), bill('2', 'Fibre', 30, 9)], TODAY)]).toEqual([['a', { billId: '2', amount: 30 }]]);
  });
  it('adds up what the bank took, and the usual amount only where it has shown nothing', () => {
    const rent = bill('rent', 'Rent', 100, 1);
    const power = bill('power', 'Power', 100, 5);
    const seen = billPaymentsIn('2026-12', [tx('p', '2026-12-05', 'Power', 105)], [rent, power], TODAY);
    expect(billsGone(seen, [rent, power])).toBe(205);
    expect(billsGone(seen, [])).toBe(105);
    expect(billsGone(new Map(), [])).toBe(0);
  });
});

describe('forecastDays', () => {
  it('runs from today, with card bills shown but not taken off', () => {
    const days = forecastDays(forecast, 14);
    expect(days).toHaveLength(14);
    expect(days[0]).toEqual({ date: TODAY, balance: 970, pay: false, billIds: ['now'] });
    expect(days[2]).toMatchObject({ date: '2026-12-24', balance: 2970, pay: true });
    expect(days[6]).toEqual({ date: '2026-12-28', balance: 2930, pay: false, billIds: ['soon', 'oncard'] });
  });
  it('is empty with no current account', () => {
    expect(forecastDays({ available: false, reason: 'no_cash_account', points: [], events: [], overdue: [], unplaced: [], excluded: [] }, 14)).toEqual([]);
  });
});

it('asks about late bills, then those due today', () => {
  expect(billsToAsk(forecast, TODAY)).toEqual([{ billId: 'late', date: '2026-12-18', late: true }, { billId: 'now', date: TODAY, late: false }]);
});

describe('dialMarks', () => {
  it('shares what is held between bills, cards and what is left, and always fills the dial', () => {
    expect(dialMarks({ held: 1000, bills: 500, cards: 250 }, 40)).toEqual({ bills: 20, cards: 10, left: 10, short: 0 });
    expect(dialMarks({ held: 300, bills: 100, cards: 100 }, 40)).toEqual({ bills: 13, cards: 14, left: 13, short: 0 });
  });
  it('shows what is missing when bills and cards come to more than is held', () => {
    expect(dialMarks({ held: 300, bills: 200, cards: 200 }, 40)).toEqual({ bills: 20, cards: 10, left: 0, short: 10 });
    expect(dialMarks({ held: -50, bills: 0, cards: 0 }, 40)).toEqual({ bills: 0, cards: 0, left: 0, short: 40 });
  });
  it('marks nothing when there is nothing to share', () => {
    expect(dialMarks({ held: 0, bills: 0, cards: 0 }, 40)).toEqual({ bills: 0, cards: 0, left: 0, short: 0 });
  });
});
