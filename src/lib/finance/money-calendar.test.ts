import { describe, expect, it } from 'vitest';
import { forecastBalance } from './balance-forecast';
import type { UserHoliday } from './holiday-core';
import { dayHeadline, dueOn, moneyDays, monthWeeks, type DayBill, type DayExpected, type MoneyCalendarInput, type MoneyDay } from './money-calendar';
import type { BankAccount, MockTransaction, RecurringBill } from './types';

const today = '2026-12-22';
const tx = (id: string, date: string, name: string, amount: number, more: Partial<MockTransaction> = {}): MockTransaction =>
  ({ id, date, name, amount, category: 'Other', isReviewed: true, bankAccountId: 'everyday', ...more });
const bill = (id: string, name: string, amount: number, more: Partial<RecurringBill> = {}): RecurringBill =>
  ({ id, name, amount, dueDate: 24, isPaid: false, frequency: 'monthly', ...more });
const off = (startDate: string, endDate: string, more: Partial<UserHoliday> = {}): UserHoliday =>
  ({ id: startDate, startDate, endDate, occasion: '', count: 1, ...more });
const accounts: BankAccount[] = [{ id: 'everyday', name: 'Everyday', type: 'checking', issuer: 'Bank', balance: 500, annualFee: 0 }];

const input = (more: Partial<MoneyCalendarInput> = {}): MoneyCalendarInput => {
  const bills = more.bills ?? [];
  const evidence = more.evidence ?? new Map<string, string[]>();
  return {
    today, bills, evidence, ledger: [], payslips: [], received: [], paySchedule: 'monthly_date', daysOff: [], bankHolidays: {},
    forecast: forecastBalance({
      today, days: 400, accounts, bills, evidence, transactions: [],
      payday: { schedule: 'monthly_date', opts: { payDayOfMonth: 24 }, bankHolidays: [], annualNetPay: 24_000 },
    }),
    ...more,
  };
};
const on = (date: string, more: Partial<MoneyCalendarInput> = {}) => moneyDays(date, date, input(more))[0]!;

describe('moneyDays', () => {
  it('adds up a day in pence, largest payment first, and leaves out one dated ahead', () => {
    const ledger = [tx('a', '2026-12-09', 'Cafe', 0.1), tx('b', '2026-12-09', 'Shop', 0.2), tx('c', '2026-12-09', 'Friend', -5), tx('d', '2026-12-28', 'Shop', 9)];
    expect(on('2026-12-09', { ledger })).toMatchObject({ out: 0.3, in: 5, payments: ['c', 'b', 'a'] });
    expect(on('2026-12-28', { ledger })).toMatchObject({ out: 0, payments: [] });
  });

  it('puts a paid bill on the day the bank took it, and not again on its due date', () => {
    const more = { bills: [bill('net', 'Fibre Co', 30, { dueDate: 5 })], ledger: [tx('t', '2026-12-03', 'Fibre Co', 31)], evidence: new Map([['net', ['2026-12-03']]]) };
    expect(on('2026-12-03', more).bills).toEqual([{ billId: 'net', amount: 31, state: 'paid', paymentId: 't' }]);
    expect(on('2026-12-05', more).bills).toEqual([]);
    expect(on('2027-01-05', more).bills).toEqual([{ billId: 'net', amount: 30, state: 'due' }]);
  });

  it('leaves a bill paid early off the date still to come', () => {
    const more = { bills: [bill('net', 'Fibre Co', 30)], ledger: [tx('t', '2026-12-20', 'Fibre Co', 30)], evidence: new Map([['net', ['2026-12-20']]]) };
    expect(on('2026-12-24', more).bills).toEqual([]);
  });

  it('shows a bill ticked by hand on its date, unless the bank shows it too', () => {
    const ticked = bill('gym', 'Gym', 20, { dueDate: 10, isPaid: true, lastPaidDate: '2026-12-10', paidForDueDate: '2026-12-10' });
    expect(on('2026-12-10', { bills: [ticked] }).bills).toEqual([{ billId: 'gym', amount: 20, state: 'paid' }]);
    const seen = { bills: [ticked], ledger: [tx('t', '2026-12-09', 'Gym', 20)], evidence: new Map([['gym', ['2026-12-09']]]) };
    expect(on('2026-12-10', seen).bills).toEqual([]);
    expect(on('2026-12-09', seen).bills).toHaveLength(1);
  });

  it('keeps a weekly bill ticked by hand on its day, a week after the last one the bank shows', () => {
    const paid = ['2026-12-15', '2026-12-08', '2026-12-01'];
    const more = {
      bills: [bill('c', 'Cleaner', 30, { frequency: 'weekly', isPaid: true, lastPaidDate: today })],
      ledger: paid.map(date => tx(date, date, 'Cleaner', 30)), evidence: new Map([['c', paid]]),
    };
    expect(on(today, more).bills).toEqual([{ billId: 'c', amount: 30, state: 'paid' }]);
    expect(on('2026-12-15', more).bills).toEqual([{ billId: 'c', amount: 30, state: 'paid', paymentId: '2026-12-15' }]);
  });

  it('calls a missed bill late for a month, and says nothing of older ones', () => {
    const bills = [bill('rent', 'Rent', 700, { dueDate: 1 })];
    expect(on('2026-12-01', { bills }).bills).toEqual([{ billId: 'rent', amount: 700, state: 'late' }]);
    expect(on('2026-10-01', { bills }).bills).toEqual([]);
  });

  it('counts one payment once when two bills share a name', () => {
    const bills = [bill('one', 'Fibre Co', 30), bill('two', 'Fibre Co', 12)];
    expect(on('2026-12-03', { bills, ledger: [tx('t', '2026-12-03', 'Fibre Co', 30)] }).bills).toHaveLength(1);
  });

  it('expects pay on paydays, and shows the payslip instead once there is one', () => {
    expect(on('2026-12-24').pay).toEqual({ amount: 2000, landed: false });
    expect(on('2027-11-24').pay).toEqual({ amount: 2000, landed: false });
    expect(on('2026-12-24', { payslips: [{ id: 'p', payDate: '2026-12-24', net: 1990 }] }).pay).toEqual({ amount: 1990, landed: false, payslipId: 'p' });
  });

  it('shows pay once when the payslip is a day off the schedule, and adds up two on one day', () => {
    const early = [{ id: 'p', payDate: '2026-12-23', net: 1990 }];
    expect([on('2026-12-23', { payslips: early }).pay, on('2026-12-24', { payslips: early }).pay]).toEqual([{ amount: 1990, landed: false, payslipId: 'p' }, null]);
    expect(on('2027-01-24', { payslips: early }).pay ?? on('2027-01-22', { payslips: early }).pay).toEqual({ amount: 2000, landed: false });
    const two = [{ id: 'a', payDate: '2026-12-10', net: 100.1 }, { id: 'b', payDate: '2026-12-10', net: 200.2 }];
    expect(on('2026-12-10', { payslips: two }).pay).toEqual({ amount: 300.3, landed: true, payslipId: 'a' });
  });

  it('goes by the bank for pay that came before its date', () => {
    const more = {
      payslips: [{ id: 'p', payDate: '2026-12-24', net: 1990 }],
      received: [{ date: '2026-12-18', amount: 1990, paymentId: 't', payslip: { id: 'p', payDate: '2026-12-24' } }],
    };
    expect(on('2026-12-18', more).pay).toEqual({ amount: 1990, landed: true, payslipId: 'p' });
    expect(on('2026-12-24', { ...more, forecast: forecastBalance({
      today, days: 400, accounts, bills: [], transactions: [],
      payday: { schedule: 'monthly_date', opts: { payDayOfMonth: 24 }, bankHolidays: [], annualNetPay: 24_000, met: ['2026-12-24'] },
    }) }).pay).toBeNull();
  });

  it('says what is left for two months ahead, and never for a day that has been', () => {
    const bills = [bill('rent', 'Rent', 700, { dueDate: 23 })];
    expect([on('2026-12-21', { bills }).left, on('2026-12-22', { bills }).left, on('2026-12-23', { bills }).left, on('2026-12-24', { bills }).left]).toEqual([null, 500, -200, 1800]);
    expect(on('2027-03-01', { bills }).left).toBeNull();
  });

  it('still lists bills and payments with no current account to forecast', () => {
    const forecast = forecastBalance({ today, accounts: [], bills: [], transactions: [], payday: { schedule: 'monthly_date', opts: {}, bankHolidays: [], annualNetPay: 0 } });
    const day = on('2026-12-24', { forecast, bills: [bill('net', 'Fibre Co', 30)] });
    expect([day.bills.length, day.left, day.pay]).toEqual([1, null, null]);
  });

  it('marks days off across a range, sick before leave, and names bank holidays', () => {
    const daysOff = [off('2026-12-24', '2026-12-29', { occasion: 'Christmas' }), off('2026-12-28', '2026-12-28', { type: 'sick' }), off('2026-12-30', '2026-12-30', { halfDay: 'pm' })];
    const days = moneyDays('2026-12-25', '2026-12-31', input({ daysOff, bankHolidays: { '2026-12-25': 'Christmas Day' } }));
    expect(days.map(d => d.off?.label ?? null)).toEqual(['Christmas', 'Christmas', 'Christmas', 'Sick', 'Christmas', 'Leave, half day', null]);
    expect(days[0]!.bankHoliday).toBe('Christmas Day');
  });

  it('gives nothing for dates that are not dates', () => {
    expect([moneyDays('2026-02-30', today, input()), moneyDays(today, '2026-12-01', input()), moneyDays('x', 'y', input())]).toEqual([[], [], []]);
  });
});

describe('dueOn', () => {
  it('adds what is late and due, not what is paid', () => {
    const day = on('2026-12-24', { bills: [bill('a', 'A', 10.1), bill('b', 'B', 20.2)] });
    expect(dueOn(day)).toBe(30.3);
    expect(dueOn({ ...day, bills: day.bills.map(b => ({ ...b, state: 'paid' as const })) })).toBe(0);
  });
});

describe('dayHeadline', () => {
  const head = (over: Partial<MoneyDay>) => {
    const found = dayHeadline({ date: today, out: 0, in: 0, payments: [], bills: [], expected: [], pay: null, left: null, off: null, bankHoliday: null, ...over });
    return found && [found.kind, found.amount];
  };
  const gas = (state: DayBill['state']): DayBill => ({ billId: 'gas', amount: 32.1, state });
  const usual = (amount: number | null, over: Partial<DayExpected> = {}): DayExpected => ({ id: 'x', name: 'Example Stream', amount, comesBack: false, paymentId: 'x', ...over });
  const pay = { amount: 2000, landed: false };

  it('puts what is late first, then pay, then what is due', () => {
    expect(head({ bills: [gas('late')], pay, out: 60 })).toEqual(['late', 32.1]);
    expect(head({ bills: [gas('due')], pay })).toEqual(['pay', 2000]);
    expect(head({ out: 83, pay: { ...pay, landed: true } })).toEqual(['pay', 2000]);
    expect(head({ bills: [gas('due')], expected: [usual(9.2)], out: 10 })).toEqual(['due', 41.3]);
  });

  it('never lets a guess hide what was spent', () => {
    expect(head({ expected: [usual(9.99)], out: 60 })).toEqual(['spent', 60]);
    expect(head({ expected: [usual(9.99), usual(120, { cardId: 'c' })] })).toEqual(['expected', 9.99]);
    expect(head({ expected: [usual(5, { comesBack: true }), usual(120, { cardId: 'c' })], in: 20 })).toEqual(['card', 120]);
    expect(head({ expected: [usual(5, { comesBack: true })], in: 20 })).toEqual(['in', 20]);
    expect(head({ expected: [usual(5, { comesBack: true })] })).toBeNull();
  });
});

describe('monthWeeks', () => {
  it('is six weeks from the Monday on or before the 1st', () => {
    const weeks = monthWeeks('2026-12');
    expect([weeks.length, weeks[0]![0], weeks[0]![1], weeks[5]![6]]).toEqual([6, '2026-11-30', '2026-12-01', '2027-01-10']);
    expect(monthWeeks('2027-02')[0]![0]).toBe('2027-02-01');
    expect(monthWeeks('1969-12')[0]![0]).toBe('1969-12-01');
    expect(monthWeeks('nope')).toEqual([]);
  });
});
