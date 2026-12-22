import { describe, expect, it } from 'vitest';
import type { RecurringBill } from '@/features/finance/finance-types';
import type { ComingUpRow } from '@/lib/finance/coming-up';
import { canTick, dayLabel, keptMonths, keptTicks, signedGBP, untilLabel, withTicked } from './today-model';

const today = '2026-12-21';
const bill = (over: Partial<RecurringBill>): RecurringBill =>
  ({ id: 'b', name: 'Bill', amount: 10, dueDate: 18, isPaid: false, frequency: 'monthly', ...over }) as RecurringBill;
const row = (over: Partial<ComingUpRow>): ComingUpRow =>
  ({ key: 'k', date: today, kind: 'bill', label: 'Bill', amount: 10, late: false, leftAfter: 5, ...over });

describe('day wording', () => {
  it('names the day', () => {
    expect(dayLabel('2026-12-22')).toBe('Tue 22 Dec');
    expect(dayLabel('2027-01-01')).toBe('Fri 1 Jan');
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

describe('withTicked', () => {
  const late = row({ key: 'late', date: '2026-12-18', late: true, leftAfter: null });
  const soon = row({ key: 'soon', date: '2026-12-22' });
  it('keeps a ticked row in its place, marked paid', () => {
    expect(withTicked([soon], [late]).map(r => [r.key, r.paid, r.leftAfter])).toEqual([['late', true, null], ['soon', false, 5]]);
  });
  it('leaves a ticked row where it was among rows of the same day', () => {
    const others = [row({ key: 'pay', kind: 'pay', label: 'Pay' }), row({ key: 'c', label: 'Cleaner' })];
    expect(withTicked(others, [row({ key: 'b', label: 'Broadband' })]).map(r => r.key)).toEqual(['pay', 'b', 'c']);
  });
  it('believes the forecast while it still lists the row', () => {
    expect(withTicked([late, soon], [late]).map(r => r.paid)).toEqual([false, false]);
  });
});

describe('keptMonths', () => {
  const pay = (id: string, date: string, amount: number) => ({ id, date, amount, name: 'Row', category: amount < 0 ? 'Income' : 'Food', accountId: null, payer: 'Row' });
  it('covers full months only, from the first with money in it', () => {
    const rows = [
      pay('old', '2026-05-30', 5), pay('a', '2026-10-01', -1000), pay('b', '2026-10-02', 400),
      pay('c', '2026-11-05', 50), pay('now', '2026-12-02', 900),
    ];
    expect(keptMonths(rows, today).map(m => [m.key, m.net])).toEqual([['2026-10', 600], ['2026-11', -50]]);
  });
  it('crosses the new year and is empty with no payments', () => {
    expect(keptMonths([pay('a', '2025-12-31', 5)], '2026-01-01').map(m => m.key)).toEqual(['2025-12']);
    expect(keptMonths([], today)).toEqual([]);
  });
});

describe('keptTicks', () => {
  it('reaches below zero only where a month did', () => {
    expect(keptTicks([310, 640])).toEqual([0, 250, 500, 750]);
    expect(keptTicks([310, -90])).toEqual([-200, 0, 200, 400]);
    expect(keptTicks([0, 0])).toEqual([]);
  });
});
