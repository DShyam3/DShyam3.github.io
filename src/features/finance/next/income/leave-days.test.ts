import { describe, expect, it } from 'vitest';
import type { UserHoliday } from '@/lib/finance';
import { buildAgenda, buildBands, daysOf, itemOn, monthLine, pickedDays, pressDay } from './leave-days';
import { buildCalendar, type BreakRow } from './leave-model';

const BANK = { '2026-12-25': 'Christmas Day', '2026-12-28': 'Boxing Day', '2027-01-01': 'New Year’s Day', '2026-05-04': 'Early May' };
const holiday = (id: string, startDate: string, endDate: string, more: Partial<UserHoliday> = {}): UserHoliday => ({ id, startDate, endDate, occasion: 'Trip', count: 1, type: 'holiday', ...more });
const calendar = (holidays: UserHoliday[] = [], planned: string[] = []) => buildCalendar({
  year: 2026, includeBoundaryMonths: true, holidays, bankHolidays: BANK, planned: new Set(planned), windows: [], today: '2026-12-22',
}).months;
const row = (key: string, start: string, end: string, more: Partial<BreakRow> = {}): BreakRow => ({
  key, label: key, start, end, dates: '', back: '', leave: 3, off: 10, ratio: '', state: 'booked', ...more,
});

describe('pickedDays', () => {
  it('joins a stretch to the weekends, bank holidays and leave either side of it', () => {
    // Tue 29 to Thu 31 Dec: Friday 25th to Sunday 3 January, over the new year.
    expect(pickedDays(daysOf(calendar()), { start: '2026-12-29', end: '2026-12-31' })).toEqual({ off: { start: '2026-12-25', end: '2027-01-03', days: 10 }, taken: 0 });
    expect(pickedDays(daysOf(calendar([holiday('a', '2026-12-24', '2026-12-24')])), { start: '2026-12-29', end: '2026-12-31' })!.off)
      .toEqual({ start: '2026-12-24', end: '2027-01-03', days: 11 });
  });
  it('stops at a half day, a sick day and a suggestion, and counts days already booked', () => {
    const half = [holiday('h', '2026-12-24', '2026-12-24', { halfDay: 'pm', count: 0.5 })];
    expect(pickedDays(daysOf(calendar(half)), { start: '2026-12-29', end: '2026-12-31' })!.off.start).toBe('2026-12-25');
    expect(pickedDays(daysOf(calendar([], ['2026-12-24'])), { start: '2026-12-29', end: '2026-12-31' })!.off.start).toBe('2026-12-25');
    expect(pickedDays(daysOf(calendar([holiday('a', '2026-12-29', '2026-12-30')])), { start: '2026-12-29', end: '2026-12-31' })!.taken).toBe(2);
  });
  it('has no answer past the days on the page', () => {
    expect(pickedDays(daysOf(calendar()), { start: '2027-01-29', end: '2027-02-02' })).toBeNull();
  });
});

describe('buildAgenda', () => {
  const months = calendar();
  it('lists breaks, sick days, lone half days and lone bank holidays in order, and nothing twice', () => {
    const items = buildAgenda(
      [row('xmas', '2026-12-25', '2027-01-03', { state: 'open' }), row('spring', '2026-03-07', '2026-03-15')],
      [holiday('in', '2026-03-09', '2026-03-13'), holiday('half', '2026-06-10', '2026-06-10', { halfDay: 'pm', occasion: 'Dentist' }), holiday('ill', '2026-03-10', '2026-03-10', { type: 'sick', occasion: 'Flu' })],
      months,
    );
    expect(items.map(i => [i.label, i.kind])).toEqual([['spring', 'booked'], ['Flu', 'sick'], ['Early May', 'bank'], ['Dentist', 'booked'], ['xmas', 'open']]);
    expect(items[0]!.detail).toBe('3 days of leave, 10 off');
    expect(items[3]!.detail).toBe('½ day of leave, afternoon');
  });
  it('keeps a birthday and another year out of the days this year pays for', () => {
    const items = buildAgenda(
      [
        row('week', '2026-07-04', '2026-07-12', { leave: 5, off: 9 }),
        row('day', '2026-09-09', '2026-09-09', { leave: 1, off: 1 }),
        row('xmas', '2026-12-25', '2027-01-10', { leave: 3, nextYearLeave: 5, off: 17 }),
        row('half', '2026-10-07', '2026-10-07', { leave: 0.5, off: 0.5 }),
      ],
      [holiday('b1', '2026-07-08', '2026-07-08', { type: 'birthday' }), holiday('b2', '2026-09-09', '2026-09-09', { type: 'birthday' })],
      [],
    );
    expect(items.map(i => i.detail)).toEqual([
      '4 days of leave and your birthday day, 9 off', 'your birthday day, 1 off', '½ day of leave, ½ off', '3 days of leave, 5 from next year, 17 off',
    ]);
  });
  it('gives a day to what is recorded before what is suggested', () => {
    const items = buildAgenda([row('open', '2026-03-01', '2026-03-10', { state: 'open' }), row('booked', '2026-03-08', '2026-03-09')], [], months);
    expect([itemOn(items, '2026-03-08')?.key, itemOn(items, '2026-03-02')?.key, itemOn(items, '2026-05-04')]).toEqual(['booked', 'open', undefined]);
  });
});

describe('buildBands', () => {
  // 2027's page: December 2026 is beside it, and its break ends on 3 January.
  const page = (holidays: UserHoliday[], planned: string[]) => buildCalendar({
    year: 2027, includeBoundaryMonths: true, holidays, bankHolidays: BANK, planned: new Set(planned), windows: [{ start: '2026-12-25', end: '2027-01-03' }], today: '2026-12-22',
  }).months;
  const lookOf = (months: ReturnType<typeof page>, iso: string) => buildBands(daysOf(months), []).get(iso);
  it('draws the end of last year’s break the way it was left: booked or only suggested', () => {
    const booked = page([holiday('a', '2026-12-29', '2026-12-31')], []);
    expect([lookOf(booked, '2027-01-02')?.look, lookOf(booked, '2026-12-25')?.look, lookOf(booked, '2027-01-04')]).toEqual(['off', 'off', undefined]);
    expect(lookOf(booked, '2027-01-02')?.run).toBe(lookOf(booked, '2026-12-30')?.run);
    expect(lookOf(page([], ['2026-12-29']), '2027-01-02')?.look).toBe('open');
  });
  it('gives a day in a listed break that break’s strip, and an ordinary day none', () => {
    const bands = buildBands(daysOf(calendar()), buildAgenda([row('trip', '2026-03-07', '2026-03-15')], [], calendar()));
    expect([bands.get('2026-03-10'), bands.get('2026-03-16')]).toEqual([{ run: 'trip', look: 'off' }, undefined]);
    // A bank holiday no break covers is a day off by itself.
    expect([bands.get('2026-05-04'), bands.get('2026-05-03')]).toEqual([{ run: 'bank', look: 'off' }, undefined]);
  });
});

describe('pressDay', () => {
  const items = buildAgenda([row('trip', '2026-03-07', '2026-03-15')], [], calendar());
  it('takes one free day, then the stretch to the next, then starts again', () => {
    const one = pressDay(null, '2026-02-10', items);
    expect(one).toEqual({ start: '2026-02-10', end: '2026-02-10' });
    const run = pressDay(one, '2026-02-06', items);
    expect(run).toEqual({ start: '2026-02-06', end: '2026-02-10' });
    expect(pressDay(run, '2026-02-20', items)).toEqual({ start: '2026-02-20', end: '2026-02-20' });
  });
  it('clears on a second press of the same day', () => {
    expect(pressDay({ start: '2026-02-10', end: '2026-02-10' }, '2026-02-10', items)).toBeNull();
  });
  it('takes a booking whole, then the day pressed inside it', () => {
    const trip = pressDay(null, '2026-03-10', items);
    expect(trip).toEqual({ start: '2026-03-07', end: '2026-03-15', key: 'trip' });
    expect(pressDay(trip, '2026-03-11', items)).toEqual({ start: '2026-03-11', end: '2026-03-11' });
  });
});

it('says what a month holds', () => {
  const months = calendar([holiday('a', '2026-12-29', '2026-12-30')], ['2026-12-31']);
  expect([monthLine(months.find(m => m.name === 'December')!), monthLine(months.find(m => m.name === 'June')!)]).toEqual(['2 days booked, 1 suggested', '']);
});
