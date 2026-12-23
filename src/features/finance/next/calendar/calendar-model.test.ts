import { describe, expect, it } from 'vitest';
import type { DayBill, MoneyDay } from '@/lib/finance/money-calendar';
import { cellOf, comingUp, dayWords, monthTotal, PAY, shadeDays } from './calendar-model';

const TODAY = '2026-12-22';
const day = (date: string, over: Partial<MoneyDay> = {}): MoneyDay =>
  ({ date, out: 0, in: 0, payments: [], bills: [], pay: null, left: null, off: null, bankHoliday: null, ...over }) as MoneyDay;
const bill = (billId: string, amount: number, state: DayBill['state'], paymentId?: string): DayBill => ({ billId, amount, state, paymentId });

describe('cellOf', () => {
  it('puts pay before bills, and tells pay that came from pay still expected', () => {
    const cell = cellOf(day('2026-12-24', { pay: { amount: 2000, landed: false }, bills: [bill('phone', 14, 'due')] }), TODAY);
    expect(cell).toEqual({ marks: [PAY, 'bill:phone'], done: false, late: false, figure: { text: '+£2k', look: 'expected' } });
    expect(cellOf(day('2026-12-21', { in: 2000, pay: { amount: 2000, landed: true } }), TODAY)).toMatchObject({ done: true, figure: { text: '+£2k', look: 'in' } });
  });

  it('ticks a day only once every bill on it is paid', () => {
    expect(cellOf(day('2026-12-05', { out: 148, bills: [bill('tax', 148, 'paid', 't')] }), TODAY)).toMatchObject({ done: true, figure: { text: '£148', look: 'spent' } });
    expect(cellOf(day(TODAY, { out: 10, bills: [bill('a', 32, 'due'), bill('b', 5, 'paid', 't')] }), TODAY)).toMatchObject({ done: false, figure: { text: '£32', look: 'due' } });
    expect(cellOf(day('2026-12-24', { pay: { amount: 2000, landed: false } }), TODAY).done).toBe(false);
    expect(cellOf(day('2026-12-05', { out: 5 }), TODAY).done).toBe(false);
  });

  it('shows a late bill over anything spent that day', () => {
    expect(cellOf(day('2026-12-20', { out: 50, bills: [bill('gas', 40, 'late')] }), TODAY)).toMatchObject({ late: true, done: false, figure: { text: '£40', look: 'late' } });
    expect(cellOf(day('2026-12-01', { pay: { amount: 2000, landed: true, payslipId: 'p' }, bills: [bill('gas', 40, 'late')] }), TODAY).figure).toEqual({ text: '£40', look: 'late' });
  });

  it('leaves out pay and everyday spending when it draws bills alone', () => {
    const cell = cellOf(day('2026-12-05', { out: 60, in: 9, pay: { amount: 2000, landed: false }, bills: [bill('tax', 20, 'paid', 't')] }), TODAY, 'bills');
    expect(cell).toMatchObject({ marks: ['bill:tax'], done: true, figure: { text: '£20', look: 'spent' } });
    expect(cellOf(day('2026-12-06', { out: 60 }), TODAY, 'bills').figure).toBeNull();
  });

  it('marks a bill once when two weeks of it land together, and never rounds pennies to nothing', () => {
    expect(cellOf(day('2026-12-05', { out: 60, bills: [bill('c', 30, 'paid', 'a'), bill('c', 30, 'paid', 'b')] }), TODAY).marks).toEqual(['bill:c']);
    expect(cellOf(day('2026-12-05', { out: 0.2 }), TODAY).figure?.text).toBe('<£1');
    expect(cellOf(day('2026-12-05', { out: 12_345 }), TODAY).figure?.text).toBe('£12k');
  });
});

describe('monthTotal', () => {
  it('counts what is late and due this month, what is due later, and what went before', () => {
    const days = [day('2026-12-01', { out: 900.1, bills: [bill('rent', 900.1, 'paid', 't')] }), day('2026-12-20', { bills: [bill('gas', 40.2, 'late')] }), day('2026-12-28', { bills: [bill('tv', 12.99, 'due')] })];
    expect(monthTotal(days, '2026-12', TODAY)).toEqual({ amount: 53.19, words: 'still to pay in December' });
    expect(monthTotal([day('2027-01-01', { bills: [bill('rent', 900.1, 'due')] })], '2027-01', TODAY)).toEqual({ amount: 900.1, words: 'due in January 2027' });
    const past = [day('2026-11-01', { out: 950, bills: [bill('rent', 900, 'paid', 't')] })];
    expect(monthTotal(past, '2026-11', TODAY)).toEqual({ amount: 950, words: 'spent in November' });
    expect(monthTotal(past, '2026-11', TODAY, 'bills')).toEqual({ amount: 900, words: 'paid in November' });
    const missed = [...past, day('2026-11-28', { bills: [bill('gas', 40, 'late')] })];
    expect(monthTotal(missed, '2026-11', TODAY, 'bills').amount).toBe(900);
    expect(monthTotal(days, '2026-12', TODAY, undefined, new Set(['tv'])).words).toBe('still to pay in December, £12.99 of it to cards');
  });
});

describe('comingUp', () => {
  it('lists late and due bills and pay ahead, not what has been and gone', () => {
    const days = [
      day('2026-12-01', { bills: [bill('rent', 900, 'paid', 't')] }), day('2026-12-20', { bills: [bill('gas', 40, 'late')] }),
      day('2026-12-24', { pay: { amount: 2000, landed: false }, bills: [bill('tv', 12, 'due')] }), day(TODAY, { pay: { amount: 50, landed: true } }),
    ];
    expect(comingUp(days, '2026-12', TODAY).map(r => [r.date, r.thing, r.look])).toEqual([
      ['2026-12-20', 'bill:gas', 'late'], ['2026-12-24', null, 'expected'], ['2026-12-24', 'bill:tv', 'due'],
    ]);
    expect(comingUp(days, '2026-12', TODAY, 'bills').map(r => r.look)).toEqual(['late', 'due']);
  });

  it('lists what was paid and what came in for a month that is over', () => {
    const days = [day('2026-11-01', { bills: [bill('rent', 900, 'paid', 't')] }), day('2026-11-24', { pay: { amount: 2000, landed: true, payslipId: 'p1' } })];
    expect(comingUp(days, '2026-11', TODAY).map(r => [r.thing, r.look])).toEqual([['bill:rent', 'paid'], ['payslip:p1', 'pay']]);
  });
});

describe('dayWords', () => {
  it('says everything a square draws', () => {
    expect(dayWords(day('2026-12-25', { bankHoliday: 'Christmas Day', bills: [bill('tv', 12, 'due')] }), TODAY)).toBe('Fri 25 Dec: Christmas Day, 1 bill due, £12.00');
    expect(dayWords(day('2026-12-05', { out: 148, bills: [bill('tax', 148, 'paid', 't')] }), TODAY)).toBe('Sat 5 Dec: £148.00 spent, 1 bill paid');
    expect(dayWords(day('2026-12-26'), TODAY)).toBe('Sat 26 Dec: nothing');
    expect(dayWords(day('2026-12-05', { out: 148, pay: { amount: 2000, landed: false }, bills: [bill('tax', 20, 'paid', 't')] }), TODAY, 'bills')).toBe('Sat 5 Dec: 1 bill paid');
  });
});

describe('shadeDays', () => {
  const off = (sick = false, half?: true) => ({ off: { label: 'Trip', sick, half } });
  const shaded = (...days: MoneyDay[]) => [...shadeDays(days)].map(([date, look]) => `${date.slice(8)} ${look}`);

  it('runs leave into the weekend and bank holiday beside it, on either side', () => {
    // Fri 25 Dec to Mon 28 Dec are free; leave starts on the Tuesday.
    expect(shaded(day('2026-12-24'), day('2026-12-25', { bankHoliday: 'Christmas Day' }), day('2026-12-26'), day('2026-12-27'), day('2026-12-28', { bankHoliday: 'Boxing Day' }), day('2026-12-29', off()), day('2026-12-30')))
      .toEqual(['25 off', '26 off', '27 off', '28 off', '29 off']);
    expect(shaded(day('2026-12-11', off()), day('2026-12-12'), day('2026-12-13'), day('2026-12-14'))).toEqual(['11 off', '12 off', '13 off']);
  });

  it('shades a bank holiday alone, and no weekend that only follows one, a half day or a sick day', () => {
    expect(shaded(day('2026-12-25', { bankHoliday: 'Christmas Day' }), day('2026-12-26'), day('2026-12-27'), day('2026-12-28'))).toEqual(['25 off']);
    expect(shaded(day('2026-12-11', off(false, true)), day('2026-12-12'))).toEqual(['11 half']);
    expect(shaded(day('2026-12-11', off(true)), day('2026-12-12'))).toEqual(['11 sick']);
    expect(shaded(day('2026-12-12'), day('2026-12-13'), day('2026-12-14'))).toEqual([]);
  });
});
