import { describe, expect, it } from 'vitest';
import { expectedRepeats } from './expected-repeats';
import { forecastBalance } from './balance-forecast';
import { expectedOn, moneyDays, type MoneyCalendarInput } from './money-calendar';
import type { BankAccount, MockTransaction, RecurringBill } from './types';

const today = '2026-12-25';
const tx = (name: string, amount: number, date: string, more: Partial<MockTransaction> = {}): MockTransaction =>
  ({ id: `${name}-${date}-${amount}`, date, name, amount, category: 'Fun', isReviewed: true, bankAccountId: 'main', ...more });
/** One a month, September to December, on these days. */
const monthly = (name: string, amount: number, days: number[], more?: Partial<MockTransaction>) =>
  days.map((day, i) => tx(name, amount, `2026-${String(9 + i).padStart(2, '0')}-${String(day).padStart(2, '0')}`, more));
const accounts: BankAccount[] = [
  { id: 'main', name: 'Main', type: 'checking', issuer: 'Bank', balance: 500, annualFee: 0 },
  { id: 'card', name: 'Blue Card', type: 'credit', issuer: 'Otter', balance: -240, annualFee: 0 },
];
const find = (payments: MockTransaction[], more: Partial<Parameters<typeof expectedRepeats>[0]> = {}) =>
  expectedRepeats({ today, payments, ownMoney: new Set(), cardPayments: new Map(), accounts, bills: [], paid: new Map(), ...more });

describe('expectedRepeats', () => {
  it('finds what leaves on its day, and not a habit that only happens to be monthly', () => {
    const found = find([...monthly('Otter Music', 9.5, [3, 5, 3, 3]), ...monthly('Harris Barbers', 22, [2, 1, 14, 18])]);
    expect(found.map(r => [r.bill.name, r.bill.amount, r.bill.dueDate, r.comesBack])).toEqual([['Otter Music', 9.5, 3, false]]);
  });

  it('leaves out one with a bill, one said not to be a bill, and one that stopped', () => {
    const rows = monthly('Otter Music', 9.5, [3, 3, 3, 3]);
    const bill: RecurringBill = { id: 'b', name: 'Otter Music', amount: 9.5, dueDate: 3, isPaid: false, frequency: 'monthly' };
    expect(find(rows, { bills: [bill] })).toEqual([]);
    expect(find(rows, { bills: [{ ...bill, status: 'dismissed' }] })).toEqual([]);
    expect(find(rows, { today: '2027-03-25' })).toEqual([]);
  });

  it('knows a fee that is given back each time', () => {
    const fee = monthly('Account Fee', 5, [2, 2, 3, 2]);
    const back = fee.map(row => ({ ...row, id: `${row.id}-back`, amount: -5, name: 'Fee refund' }));
    expect(find([...fee, ...back])[0]!.comesBack).toBe(true);
    expect(find([...fee, ...back.slice(1)])[0]!.comesBack).toBe(true);
    expect(find([...fee, ...back.slice(0, 3)])[0]!.comesBack).toBe(false);
    // Charged yesterday, its refund not here yet.
    expect(find([...fee, ...back.slice(0, 3)], { today: '2026-12-03' })[0]!.comesBack).toBe(true);
    // The same sum moved in from savings is not a refund.
    expect(find([...fee, ...back], { ownMoney: new Set(back.map(row => row.id)) })[0]!.comesBack).toBe(false);
  });

  it('knows a bill typed by hand at another price, and a card a bill already pays', () => {
    const typed: RecurringBill = { id: 'b', name: 'Otter Music', amount: 8.99, dueDate: 3, isPaid: false, frequency: 'monthly' };
    expect(find(monthly('OTTER MUSIC', 9.5, [3, 3, 3, 3]), { bills: [typed] })).toEqual([]);
    const rows = monthly('OTTER CARD', 80, [20, 20, 20, 21]);
    const card = { ownMoney: new Set(rows.map(r => r.id)), cardPayments: new Map(rows.map(r => [r.id, 'card'])) };
    const bill: RecurringBill = { id: 'c', name: 'Otter card', amount: 80, dueDate: 20, isPaid: false, frequency: 'monthly', detectionKey: JSON.stringify(['otter card', 'main']) };
    expect(find(rows, { ...card, bills: [bill] })).toEqual([]);
    expect(find(rows, { ...card, bills: [{ ...bill, status: 'dismissed' }] })).toHaveLength(1);
    // Whatever the bank calls the payments.
    expect(find(rows.map(r => ({ ...r, category: 'TRANSFER', providerCategory: 'TRANSFER' })), { ...card, bills: [bill] })).toEqual([]);
  });

  it('groups card repayments by the card, whatever the bank called them', () => {
    const rows = [...monthly('OTTER CARD', 80, [20, 20]), ...['2026-11-20', '2026-12-21'].map(date => tx('DD OTTER', 95, date))];
    const [card, ...others] = find(rows, { ownMoney: new Set(rows.map(r => r.id)), cardPayments: new Map(rows.map(r => [r.id, 'card'])) });
    expect(others).toEqual([]);
    expect(card).toMatchObject({ cardId: 'card', bill: { name: 'Blue Card', dueDate: 20 } });
  });
});

describe('on the calendar', () => {
  const input = (payments: MockTransaction[], more: Partial<Parameters<typeof expectedRepeats>[0]> = {}): MoneyCalendarInput => ({
    today, ledger: payments, bills: [], repeats: find(payments, more), owed: new Map([['card', 240]]), evidence: new Map(), payslips: [], received: [],
    paySchedule: 'monthly_date', daysOff: [], bankHolidays: {},
    forecast: forecastBalance({ today, days: 400, accounts, bills: [], transactions: [], payday: { schedule: 'monthly_date', opts: { payDayOfMonth: 24 }, bankHolidays: [], annualNetPay: 24_000 } }),
  });
  const on = (date: string, given: MoneyCalendarInput) => moneyDays(date, date, given)[0]!;

  it('shows a repeat on days to come only, and adds it to no other figure', () => {
    const given = input(monthly('Otter Music', 9.5, [3, 3, 3, 3]));
    expect(on('2027-01-03', given)).toMatchObject({ expected: [{ name: 'Otter Music', amount: 9.5 }], bills: [], out: 0 });
    expect(expectedOn(on('2027-01-03', given))).toBe(9.5);
    expect(on('2026-12-03', given).expected).toEqual([]);
  });

  it('keeps the month a payment slipped past the end of', () => {
    const rows = [...monthly('Otter Gym', 30, [30, 30, 30, 30]), tx('Otter Gym', 30, '2027-02-01')];
    const given = { ...input(rows, { today: '2027-02-03' }), today: '2027-02-03' };
    expect(on('2027-02-28', given).expected).toHaveLength(1);
    // Taken two days early, the month it was for is settled.
    const early = monthly('Otter Rent', 700, [1, 1, 1]).concat(tx('Otter Rent', 700, '2026-11-30'));
    const settled = { ...input(early, { today: '2026-11-30' }), today: '2026-11-30' };
    expect(on('2026-12-01', settled).expected).toEqual([]);
    expect(on('2027-01-01', settled).expected).toHaveLength(1);
  });

  it("gives a card what it owes once, then no amount, and counts neither", () => {
    const rows = monthly('OTTER CARD', 80, [20, 20, 20, 21]);
    const given = input(rows, { ownMoney: new Set(rows.map(r => r.id)), cardPayments: new Map(rows.map(r => [r.id, 'card'])) });
    expect(on('2027-01-20', given).expected).toMatchObject([{ cardId: 'card', amount: 240 }]);
    expect(on('2027-02-20', given).expected).toMatchObject([{ cardId: 'card', amount: null }]);
    expect(expectedOn(on('2027-01-20', given))).toBe(0);
  });
});
