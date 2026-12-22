import { describe, expect, it } from 'vitest';
import type { RecurringBill } from '@/features/finance/finance-types';
import { axisStep, dearestMonth, laterBills, monthRows, monthsAhead, yearTotal } from './bills-model';

const bill = (over: Partial<RecurringBill> & { id: string }): RecurringBill => ({
  name: over.id, amount: 10, dueDate: 1, isPaid: false, frequency: 'monthly', ...over,
});

const TODAY = '2026-12-22';
const rent = bill({ id: 'rent', amount: 1000.1 });

describe('monthsAhead', () => {
  it('starts next month, across the year boundary, and leaves out the month under way', () => {
    const months = monthsAhead([rent], TODAY);
    expect(months).toHaveLength(12);
    expect([months[0].year, months[0].month, months[11].year, months[11].month]).toEqual([2027, 1, 2027, 12]);
    expect(yearTotal(months)).toBe(12001.2);
    expect(monthsAhead([rent], '2026-11-30')[0]).toMatchObject({ year: 2026, month: 12 });
  });

  it('counts a weekly bill once for each week in a five week month', () => {
    // Fridays: January 2027 has five, February four.
    const months = monthsAhead([bill({ id: 'w', frequency: 'weekly', lastPaidDate: '2026-12-18' })], TODAY);
    expect(months[0].total).toBe(50);
    expect(months[1].total).toBe(40);
    expect(months[0].extras).toEqual([]);
  });

  it('puts an annual bill in its month only and a quarterly bill in every third', () => {
    const months = monthsAhead([
      rent,
      bill({ id: 'car', amount: 486, frequency: 'annually', dueMonth: 3 }),
      bill({ id: 'water', amount: 30, frequency: 'quarterly', dueMonth: 2 }),
    ], TODAY);
    expect(months.filter(m => m.extras.some(e => e.name === 'car')).map(m => m.month)).toEqual([3]);
    expect(months.filter(m => m.extras.some(e => e.name === 'water')).map(m => m.month)).toEqual([2, 5, 8, 11]);
    expect(months[2]).toMatchObject({ total: 1486.1, extraTotal: 486 });
    expect(dearestMonth(months)?.month).toBe(3);
  });

  it('leaves out inactive and dismissed bills, and nets off a refund', () => {
    const months = monthsAhead([
      rent,
      bill({ id: 'off', status: 'inactive' }),
      bill({ id: 'no', status: 'dismissed' }),
      bill({ id: 'refund', amount: -0.1 }),
    ], TODAY);
    expect(months[0].total).toBe(1000);
  });

  it('takes the earliest month on a tie, and none when all are equal or there are no bills', () => {
    const tied = monthsAhead([
      bill({ id: 'a', frequency: 'annually', dueMonth: 9 }),
      bill({ id: 'b', frequency: 'annually', dueMonth: 4 }),
    ], TODAY);
    expect(dearestMonth(tied)?.month).toBe(4);
    expect(dearestMonth(monthsAhead([rent], TODAY))).toBeNull();
    const none = monthsAhead([], TODAY);
    expect(yearTotal(none)).toBe(0);
    expect(dearestMonth(none)).toBeNull();
  });
});

describe('monthRows', () => {
  it('lists unpaid first by date, then settled, and tells late, due, paid and seen apart', () => {
    const rows = monthRows([
      bill({ id: 'paid', dueDate: 2, isPaid: true }),
      bill({ id: 'due', dueDate: 23 }),
      bill({ id: 'seen', dueDate: 3 }),
      bill({ id: 'late', dueDate: 5 }),
      bill({ id: 'annual', frequency: 'annually', dueMonth: 3 }),
    ], 12, new Set(['paid', 'seen']), TODAY);
    expect(rows.map(r => [r.bill.id, r.status])).toEqual([
      ['late', 'late'], ['due', 'due'], ['paid', 'paid'], ['seen', 'seen'],
    ]);
  });

  it('shows the first week of a weekly bill that is not settled, and ticks only one that has come', () => {
    const cleaner = bill({ id: 'cleaner', frequency: 'weekly' });
    const row = (seen: string, today: string) => monthRows([cleaner], 12, new Set(['cleaner']), today, new Map([['cleaner', [seen]]]))[0]!;
    expect(row('2026-12-15', '2026-12-22')).toMatchObject({ date: '2026-12-22', status: 'due', noTick: false });
    expect(row('2026-12-22', '2026-12-22')).toMatchObject({ date: '2026-12-29', status: 'due', noTick: true });
    expect(row('2026-12-29', '2026-12-30')).toMatchObject({ date: '2026-12-29', status: 'seen' });
  });

  it('is empty with no bills', () => {
    expect(monthRows([], 12, new Set(), TODAY)).toEqual([]);
  });
});

it('gives the next date of a bill not due this month', () => {
  expect(laterBills([rent, bill({ id: 'car', frequency: 'annually', dueMonth: 3 })], 12, TODAY))
    .toMatchObject([{ bill: { id: 'car' }, date: '2027-03-01' }]);
});

it('picks a round axis step', () => {
  expect(axisStep(1920)).toBe(500);
  expect(axisStep(0)).toBe(1);
});
