import { describe, expect, it } from 'vitest';
import type { BankAccount, RecurringBill } from '@/features/finance/finance-types';
import { cardLimits } from '@/lib/finance/credit-health';
import { comingMoney, canTick, dayLabel, keptTicks, limitRows, signedGBP, untilLabel } from './today-model';

const today = '2026-12-21';
const bill = (over: Partial<RecurringBill>): RecurringBill =>
  ({ id: 'b', name: 'Bill', amount: 10, dueDate: 18, isPaid: false, frequency: 'monthly', ...over }) as RecurringBill;

describe('what is left', () => {
  const card = (id: string, owed: number, creditLimit: number | null): BankAccount =>
    ({ id, name: id, type: 'credit', issuer: 'Larkfield', balance: -owed, annualFee: 0, creditLimit });
  const budget = (amount: number, carried: number, spent: number) => ({ amount, carried, total: amount + carried, spent });
  const said = (...args: Parameters<typeof limitRows>) => limitRows(...args).map(r => [r.left, r.detail, r.note].filter(Boolean).join(' '));
  const none = cardLimits([]);

  it('leaves out what has nothing to measure against', () => {
    expect(said(null, none)).toEqual([]);
    expect(said(budget(0, 0, 40), cardLimits([card('a', 5, null)]))).toEqual([]);
  });
  it('takes away in whole pence, so a half pound rounds as it does on Budgets', () => {
    expect(said(budget(2068.2, 0, 509.7), none)).toEqual(['£1,559 left of £2,068']);
  });
  it('says what went when last month used up the whole budget', () => {
    expect(said(budget(100, -150, 20), none)).toEqual(['£70 over £20 spent']);
    expect(said(budget(100, 0, 100), none)).toEqual(['£0 left of £100']);
  });
  it('says how many cards are in the sum when some have no limit', () => {
    expect(said(null, cardLimits([card('a', 250, 1000), card('b', 90, null)]))).toEqual(['£750 left of £1,000 on 1 of 2 cards']);
    expect(said(null, cardLimits([card('a', 1020, 1000)]))).toEqual(['£20 over of £1,000']);
  });
});

describe('day wording', () => {
  it('names the day', () => {
    expect(dayLabel('2026-12-22')).toBe('Tue 22 Dec');
    expect(dayLabel('2027-01-01')).toBe('Fri 1 Jan');
    expect(dayLabel('2025-12-23', '2026-12-22')).toBe('Tue 23 Dec 2025');
  });
  it('gets less exact words the nearer the day is', () => {
    expect(['2026-12-21', '2026-12-22', '2026-12-24', '2026-12-27', '2026-12-28'].map(d => untilLabel(d, today)))
      .toEqual(['today', 'tomorrow', 'Thursday', 'Sunday', '28 Dec']);
  });
});

describe('signedGBP', () => {
  it('shows a plus only when asked, and never a signed zero', () => {
    expect([signedGBP(-5), signedGBP(5), signedGBP(5, true), signedGBP(0, true), signedGBP(-0)])
      .toEqual(['−£5.00', '£5.00', '+£5.00', '£0.00', '£0.00']);
  });
});

describe('canTick', () => {
  it('allows the date the tick would cover, up to the end of its month', () => {
    expect(canTick(bill({}), '2026-12-18', today)).toBe(true);
    expect(canTick(bill({ dueDate: 26 }), '2026-12-26', today)).toBe(true);
  });
  it('refuses a later date, which the tick would not cover', () => {
    expect(canTick(bill({}), '2027-01-18', today)).toBe(false);
  });
  it('refuses a bill already ticked, where the button would untick it', () => {
    expect(canTick(bill({ isPaid: true }), '2026-12-18', today)).toBe(false);
  });
  it('allows a weekly bill up to today, since a tick covers no later week', () => {
    expect(canTick(bill({ frequency: 'weekly' }), today, today)).toBe(true);
    expect(canTick(bill({ frequency: 'weekly' }), '2026-12-23', today)).toBe(false);
  });
  it('refuses a row with no bill, such as pay', () => {
    expect(canTick(undefined, today, today)).toBe(false);
  });
});

describe('keptTicks', () => {
  it('reaches below zero only where a month did', () => {
    expect(keptTicks([310, 640])).toEqual([0, 250, 500, 750]);
    expect(keptTicks([310, -90])).toEqual([-200, 0, 200, 400]);
    expect(keptTicks([0, 0])).toEqual([]);
  });
});

it('brings the next pay and the week of bills together, late ones first, whichever account pays them', () => {
  const bill = (billId: string, date: string) => ({ billId, name: billId, amount: 10, date, status: 'due' as const });
  const event = (billId: string, date: string) => ({ kind: 'bill' as const, billId, label: billId, amount: 10, date });
  const forecast = {
    available: false as const, reason: 'no_cash_account' as const, points: [], unplaced: [],
    overdue: [bill('late', '2027-03-08')],
    excluded: [bill('on-card', '2027-03-12'), bill('old', '2027-03-01')],
    events: [event('today', '2027-03-10'), event('last-day', '2027-03-16'), event('next-week', '2027-03-17'), { kind: 'pay' as const, label: 'Payday', amount: 1000, date: '2027-03-25' }, { kind: 'pay' as const, label: 'Payday', amount: 1000, date: '2027-04-25' }],
  };
  const coming = comingMoney(forecast, '2027-03-10');
  expect(coming.pay).toEqual({ date: '2027-03-25', amount: 1000 });
  expect(coming.bills.map(b => [b.billId, b.late])).toEqual([['late', true], ['today', false], ['on-card', false], ['last-day', false]]);
});
