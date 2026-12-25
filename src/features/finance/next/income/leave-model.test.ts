import { describe, expect, it } from 'vitest';
import { calendarParts, isoOfEpochDay, normalizeLeavePolicy, type OptimalHolidayBridge, type UserHoliday } from '@/lib/finance';
import { DEFAULT_PLAN_PREFS } from './plan-prefs';
import { summarizeLeaveYear, type LeaveBreak } from '@/lib/finance/leave-insights';
import {
  bankHolidaysAround,
  bookingPreview,
  buildBooking,
  canEditEntry,
  carryInFrom,
  contextWithout,
  draftFromHoliday,
  rebuildBooking,
  buildBreakRows,
  buildCalendar,
  checksLine,
  compareBars,
  daysLabel,
  describeRange,
  fmtDays,
  lastYearLine,
  neighbourBreaks,
  planHeadline,
  planLeaveYear,
  type BookingContext,
  type LeavePlanInputs,
  type BookingDraft,
} from './leave-model';

const BANK = { '2027-05-03': 'Early May', '2027-05-31': 'Spring bank holiday' };
const hol = (id: string, startDate: string, endDate: string, extra: Partial<UserHoliday> = {}): UserHoliday => ({
  id, startDate, endDate, occasion: id, count: 1, ...extra,
});
const ctx = (over: Partial<BookingContext> = {}): BookingContext => ({
  existing: [], region: 'england-and-wales', fetchedBankHolidays: [],
  birthdayEnabled: false, birthdayRule: 'birthday_month', birthday: { month: 6, day: 14 }, ...over,
});
const draft = (over: Partial<BookingDraft> = {}): BookingDraft => ({
  kind: 'holiday', start: '2027-05-27', end: '2027-06-04', halfDay: 'am', occasion: '', useBirthday: false, ...over,
});
const cal = (over: Partial<Parameters<typeof buildCalendar>[0]> = {}) =>
  buildCalendar({ year: 2027, holidays: [], bankHolidays: BANK, planned: new Set(), windows: [], today: '2027-01-01', ...over });
const dayOf = (c: ReturnType<typeof cal>, iso: string) => c.months[Number(iso.slice(5, 7)) - 1].days.find(d => d.iso === iso)!;

describe('days display', () => {
  it('writes halves as ½, never 0½', () => {
    expect(fmtDays(20.5)).toBe('20½');
    expect(fmtDays(0.5)).toBe('½');
    expect(fmtDays(0)).toBe('0');
    expect(daysLabel(0.5)).toBe('½ day');
    expect(daysLabel(1)).toBe('1 day');
    expect(daysLabel(20.5)).toBe('20½ days');
  });
});

describe('buildCalendar', () => {
  it('has no marks for a year with no bookings', () => {
    const c = cal();
    expect(c.months.flatMap(m => m.days).every(d => d.kind === 'free')).toBe(true);
    expect(c.months.every(m => m.used === 0)).toBe(true);
  });

  it('covers a leap year with 366 days', () => {
    const c = cal({ year: 2028, bankHolidays: {} });
    expect(c.months[1].days).toHaveLength(29);
    expect(c.months.reduce((n, m) => n + m.days.length, 0)).toBe(366);
  });

  it('pads months to a Monday start and flags weekends', () => {
    const c = cal();
    expect(c.months[4].pad).toBe(5); // 1 May 2027 is a Saturday
    expect(dayOf(c, '2027-05-01').weekend).toBe(true);
  });

  it('books working days only, skipping weekends and bank holidays', () => {
    const c = cal({ holidays: [hol('a', '2027-05-27', '2027-06-04')] });
    expect(dayOf(c, '2027-05-28').kind).toBe('leave');
    expect(dayOf(c, '2027-05-29').kind).toBe('free');
    expect(dayOf(c, '2027-05-31').kind).toBe('free');
    expect(dayOf(c, '2027-05-31').bank).toBe('Spring bank holiday');
    expect(c.months[4].used).toBe(2);
    expect(c.months[5].used).toBe(4);
  });

  it('counts a half day as ½ and gives sick and birthday precedence', () => {
    const c = cal({
      holidays: [
        hol('h', '2027-07-19', '2027-07-23'),
        hol('half', '2027-08-02', '2027-08-02', { halfDay: 'pm', count: 0.5 }),
        hol('s', '2027-07-20', '2027-07-20', { type: 'sick' }),
        hol('b', '2027-07-21', '2027-07-21', { type: 'birthday' }),
      ],
    });
    expect(dayOf(c, '2027-08-02').kind).toBe('half');
    expect(dayOf(c, '2027-08-02').label).toContain('afternoon');
    expect(dayOf(c, '2027-07-20').kind).toBe('sick');
    expect(dayOf(c, '2027-07-21').kind).toBe('birthday');
    expect(c.months[6].used).toBe(3);
    expect(c.months[7].used).toBe(0.5);
  });

  it('marks suggested days and the days off around a break, with a name for each cell', () => {
    const c = cal({
      planned: new Set(['2027-03-30']),
      windows: [{ start: '2027-03-26', end: '2027-04-04' }],
      today: '2027-03-30',
    });
    expect(dayOf(c, '2027-03-30').kind).toBe('planned');
    expect(dayOf(c, '2027-03-30').label).toBe('Tuesday 30 March, suggested leave, today');
    expect(dayOf(c, '2027-03-27').around).toBe(true);
    expect(dayOf(c, '2027-03-27').label).toBe('Saturday 27 March, weekend, day off within a break');
  });

  it('ignores a booking in another year', () => {
    const c = cal({ holidays: [hol('x', '2026-12-28', '2027-01-04')] });
    expect(dayOf(c, '2027-01-04').kind).toBe('leave');
    expect(c.months.reduce((sum, m) => sum + m.used, 0)).toBe(2); // 1 Jan is a Friday: 1 and 4 Jan
  });
});

describe('bookingPreview and describeRange', () => {
  it('counts working days across weekends and a bank holiday', () => {
    const p = bookingPreview(draft(), ctx());
    expect(p).toMatchObject({ workingDays: 6, weekendDays: 2, charged: 6, bankHolidayDates: ['2027-05-31'] });
    expect(describeRange(p)).toBe('6 working days, skipping 2 weekend days and 1 bank holiday (31 May).');
  });

  it('takes a day off the count when the birthday day is used', () => {
    const c = ctx({ birthdayEnabled: true });
    const p = bookingPreview(draft({ useBirthday: true }), c);
    expect(p.eligibleBirthday).not.toBeNull();
    expect(p.charged).toBe(5);
    expect(bookingPreview(draft({ useBirthday: false }), c).charged).toBe(6);
  });

  it('charges a half day as ½ and sick leave as nothing', () => {
    expect(bookingPreview(draft({ kind: 'half', start: '2027-06-01' }), ctx()).charged).toBe(0.5);
    const sick = bookingPreview(draft({ kind: 'sick', end: '2027-05-28' }), ctx());
    expect(sick.workingDays).toBe(2);
    expect(sick.charged).toBe(0);
  });

  it('is invalid for an inverted or missing range', () => {
    expect(bookingPreview(draft({ end: '2027-05-01' }), ctx()).workingDays).toBe(0);
    expect(bookingPreview(draft({ start: '' }), ctx()).valid).toBe(false);
  });
});

describe('buildBooking', () => {
  it('keeps every existing booking and saves the old tracker shape', () => {
    const existing = [hol('old', '2027-02-01', '2027-02-02', { count: 2 })];
    const r = buildBooking(draft({ occasion: 'Lakes' }), ctx({ existing }), 7);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.holidays).toHaveLength(2);
    expect(r.holidays[0]).toBe(existing[0]);
    expect(r.holidays[1]).toEqual({ id: 'hol_7', startDate: '2027-05-27', endDate: '2027-06-04', occasion: 'Lakes', count: 6, type: 'holiday' });
  });

  it('attaches a birthday entry and charges one day less', () => {
    const r = buildBooking(draft({ useBirthday: true }), ctx({ birthdayEnabled: true }), 7);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.holidays).toHaveLength(2);
    expect(r.holidays[0].count).toBe(5);
    expect(r.holidays[1]).toMatchObject({ id: 'hol_bday_7_1', type: 'birthday', count: 1, occasion: 'Leave (Birthday Day Off)' });
  });

  it('refuses the same working day twice, but not the other half of a day or a shared weekend', () => {
    const existing = [hol('trip', '2027-06-01', '2027-06-06', { count: 4, occasion: 'Lakes' }), hol('am', '2027-06-10', '2027-06-10', { count: 0.5, halfDay: 'am' })];
    const book = (more: Partial<BookingDraft>) => buildBooking(draft(more), ctx({ existing }), 1);
    expect(book({ start: '2027-06-04', end: '2027-06-08' })).toMatchObject({ ok: false, title: 'Already booked' });
    expect(book({ kind: 'half', start: '2027-06-10', halfDay: 'am' })).toMatchObject({ ok: false, title: 'Already booked' });
    expect(book({ start: '2027-06-05', end: '2027-06-08' }).ok).toBe(true);
    expect(book({ kind: 'half', start: '2027-06-10', halfDay: 'pm' }).ok).toBe(true);
    // Ill on a day of leave: both are true.
    expect(book({ kind: 'sick', start: '2027-06-02', end: '2027-06-02' }).ok).toBe(true);
  });

  it('saves a half day with its half', () => {
    const r = buildBooking(draft({ kind: 'half', start: '2027-06-01', halfDay: 'pm' }), ctx(), 1);
    expect(r.ok && r.holidays[0]).toMatchObject({ count: 0.5, halfDay: 'pm', type: 'holiday', startDate: '2027-06-01', endDate: '2027-06-01' });
  });

  it('refuses an inverted range and an all-weekend range', () => {
    expect(buildBooking(draft({ end: '2027-05-01' }), ctx(), 1).ok).toBe(false);
    expect(buildBooking(draft({ start: '2027-05-29', end: '2027-05-30' }), ctx(), 1).ok).toBe(false);
  });
});

describe('editing a booking', () => {
  it('starts the form from the entry', () => {
    expect(draftFromHoliday(hol('h', '2027-06-01', '2027-06-01', { halfDay: 'pm', count: 0.5, occasion: 'Dentist' })))
      .toMatchObject({ kind: 'half', start: '2027-06-01', end: '2027-06-01', halfDay: 'pm', occasion: 'Dentist' });
    expect(draftFromHoliday(hol('s', '2027-03-01', '2027-03-02', { type: 'sick' })).kind).toBe('sick');
  });

  it('moves an entry onto dates it overlaps, keeping its id and every other booking', () => {
    const other = hol('other', '2027-02-01', '2027-02-02', { count: 2 });
    const editing = hol('lakes', '2027-05-27', '2027-06-04', { count: 6, occasion: 'Lakes' });
    const c = contextWithout(ctx({ existing: [other, editing] }), 'lakes');
    const r = rebuildBooking(draft({ start: '2027-05-31', end: '2027-06-04', occasion: 'Lakes' }), c, 9, editing);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.holidays.map(h => h.id)).toEqual(['other', 'lakes']);
    expect(r.holidays[1]).toMatchObject({ startDate: '2027-05-31', endDate: '2027-06-04', occasion: 'Lakes' });
  });

  it('keeps the stored count when only the name changes', () => {
    const editing = hol('old', '2027-05-27', '2027-06-04', { count: 4, occasion: 'Old shorthand' });
    const c = contextWithout(ctx({ existing: [editing] }), 'old');
    const r = rebuildBooking(draft({ occasion: 'Renamed' }), c, 9, editing);
    expect(r.ok && r.holidays[0]).toMatchObject({ id: 'old', count: 4, occasion: 'Renamed' });
    const moved = rebuildBooking(draft({ end: '2027-06-03' }), c, 9, editing);
    expect(moved.ok && moved.holidays[0].count).toBe(5);
  });

  it('renames an entry that already overlaps another, but does not move it on to one', () => {
    const editing = hol('one', '2027-07-12', '2027-07-16', { count: 5, occasion: 'One' });
    const c = contextWithout(ctx({ existing: [editing, hol('two', '2027-07-16', '2027-07-20')] }), 'one');
    expect(rebuildBooking(draft({ start: '2027-07-12', end: '2027-07-16', occasion: 'Renamed' }), c, 9, editing)).toMatchObject({ ok: true });
    expect(rebuildBooking(draft({ start: '2027-07-13', end: '2027-07-16', occasion: 'One' }), c, 9, editing)).toMatchObject({ ok: false, title: 'Already booked' });
  });

  it('refuses to move leave off a birthday day off it holds, and allows it when the birthday stays inside', () => {
    const trip = hol('trip', '2027-06-07', '2027-06-11', { count: 4, occasion: 'Trip' });
    const bday = hol('bday', '2027-06-09', '2027-06-09', { type: 'birthday', count: 1 });
    const c = contextWithout(ctx({ existing: [trip, bday] }), 'trip');
    const away = rebuildBooking(draft({ start: '2027-06-14', end: '2027-06-18' }), c, 9, trip);
    expect(away).toMatchObject({ ok: false, title: 'Birthday day off inside this leave' });
    const shorter = rebuildBooking(draft({ start: '2027-06-08', end: '2027-06-11', occasion: 'Trip' }), c, 9, trip);
    expect(shorter.ok).toBe(true);
    if (!shorter.ok) return;
    expect(shorter.holidays.find(h => h.id === 'bday')).toBeDefined();
    expect(shorter.holidays.find(h => h.id === 'trip')).toMatchObject({ startDate: '2027-06-08', count: 3 });
  });

  it('does not edit half-day sick or birthday entries, which the form would make whole', () => {
    expect(canEditEntry(hol('h', '2027-06-01', '2027-06-01', { halfDay: 'am', count: 0.5 }))).toBe(true);
    expect(canEditEntry(hol('s', '2027-06-01', '2027-06-01', { type: 'sick', halfDay: 'am', count: 0.5 }))).toBe(false);
    expect(canEditEntry(hol('b', '2027-06-01', '2027-06-01', { type: 'birthday', halfDay: 'pm', count: 0.5 }))).toBe(false);
    expect(canEditEntry(hol('f', '2027-06-01', '2027-06-03', { type: 'sick' }))).toBe(true);
  });
});

describe('plan numbers', () => {
  it('writes the headline', () => {
    expect(planHeadline({ openCount: 5, openLeave: 15, openOff: 37, remaining: 20.5 })).toBe(
      'Use 15 more leave days for 37 more days off — 5½ leave days still left.',
    );
    expect(planHeadline({ openCount: 4, openLeave: 5, openBirthday: true, openOff: 22, remaining: 16 })).toBe(
      'Use 5 more leave days + your birthday day for 22 more days off — 11 leave days still left.',
    );
    expect(planHeadline({ openCount: 1, openLeave: 0, openBirthday: true, openOff: 4, remaining: 0 })).toBe(
      'Use your birthday day for 4 more days off — your allowance is already fully booked.',
    );
    expect(planHeadline({ openCount: 2, openLeave: 5, openOff: 9, remaining: 5 })).toBe('Use 5 more leave days for 9 more days off — uses your full allowance.');
    expect(planHeadline({ openCount: 1, openLeave: 1, openOff: 1, remaining: 1.5 })).toBe('Use 1 more leave day for 1 more day off — ½ leave day still left.');
    expect(planHeadline({ openCount: 2, openLeave: 10, openOff: 24, remaining: 15, carryOver: 3 })).toBe(
      'Use 10 more leave days for 24 more days off — 3 to carry over and 2 leave days still left.',
    );
    expect(planHeadline({ openCount: 0, openLeave: 0, openOff: 0, remaining: 3.5 })).toBe('All planned. 3½ leave days left to use as you like.');
    expect(planHeadline({ openCount: 0, openLeave: 0, openOff: 0, remaining: 0 })).toBe('Your allowance is fully booked.');
  });

  it('drops the plan bar when nothing is planned, and scales to the longest', () => {
    const none = compareBars({ bookedOff: 10, bookedLeave: 5, planOff: 10, planLeave: 5, lastOff: 0, lastLeave: 0 });
    expect(none.map(b => b.key)).toEqual(['booked']);
    const all = compareBars({ bookedOff: 10, bookedLeave: 5, planOff: 40, planLeave: 20, lastOff: 20, lastLeave: 10 });
    expect(all.map(b => b.pct)).toEqual([25, 100, 50]);
    expect(all[1].note).toBe('from 20 days (2.0×)');
  });

  it('writes last year and the checks', () => {
    expect(lastYearLine({ leaveDays: 25, daysOff: 52, efficiency: 2.08, best: { daysOff: 58 } })).toBe(
      'Last year: 25 days gave 52 days off (2.1×). The best plan for 25 days gave 58.',
    );
    expect(lastYearLine(null)).toBe('Last year: no leave booked.');
    expect(checksLine([])).toContain('nothing counts twice');
    expect(checksLine([{ kind: 'overbooked', over: 1.5 }])).toBe('Checks: 1½ days over your allowance.');
  });
});

describe('buildBreakRows', () => {
  it('shows each year its own share of a booked break over New Year', () => {
    const booked = [hol('Ski trip', '2026-12-28', '2027-01-08', { count: 8 })];
    const rowsOf = (year: number) => {
      const insight = summarizeLeaveYear({ year, asOf: '2026-12-01', allowance: 25, holidays: booked, region: 'england-and-wales' });
      const bankHolidays = bankHolidaysAround(year, year, 'england-and-wales').map;
      return buildBreakRows({ breaks: insight.breaks, continuing: insight.continuing, bridges: [], bankHolidays, existingHolidays: booked });
    };
    expect(rowsOf(2026)).toMatchObject([{ leave: 3, nextYearLeave: 5, off: 17 }]);
    const [next, ...rest] = rowsOf(2027);
    expect(next).toMatchObject({ label: 'Ski trip', leave: 5, lastYearLeave: 3, off: 17 });
    expect(next.nearbyTip).toBeUndefined();
    expect(rest).toEqual([]);
  });

  it('leaves out a break that only its bank holidays and weekend carry into this year', () => {
    const booked = [hol('Christmas', '2026-12-21', '2027-01-01', { count: 7 })];
    const { continuing, breaks } = summarizeLeaveYear({ year: 2027, asOf: '2026-12-01', allowance: 25, holidays: booked, region: 'england-and-wales' });
    expect(continuing).toHaveLength(1);
    expect(buildBreakRows({ breaks, continuing, bridges: [], bankHolidays: {}, existingHolidays: booked })).toEqual([]);
  });

  const bridge = (id: string, o: Partial<OptimalHolidayBridge>): OptimalHolidayBridge => ({
    id, label: id, startDate: '2027-08-31', endDate: '2027-09-03', breakStartDate: '2027-08-28', breakEndDate: '2027-09-05',
    datesToBook: ['2027-08-31', '2027-09-01', '2027-09-02', '2027-09-03'], returnToWorkDate: '2027-09-06', leaveDaysRequired: 4, workingDaysBooked: 4, totalDaysOff: 9, efficiency: 2.25,
    usesBirthdayDay: false, bankHolidayNames: [], recommended: true, ...o,
  });
  const booked: LeaveBreak = {
    startDate: '2027-03-26', endDate: '2027-04-04', leaveDays: 5, leaveDaysInYear: 5, daysOff: 10, efficiency: 2, occasions: ['Easter'], usesBirthday: false, status: 'upcoming',
  };

  it('lists booked and open breaks in date order with an alternative', () => {
    const rows = buildBreakRows({
      breaks: [booked],
      bridges: [bridge('Summer', {}), bridge('cheaper', { recommended: false, datesToBook: ['2027-08-31', '2027-09-01'], workingDaysBooked: 2, totalDaysOff: 5, breakStartDate: '2027-08-28', breakEndDate: '2027-09-01' })],
      bankHolidays: { '2027-08-30': 'Summer bank holiday' },
      existingHolidays: [hol('Easter', '2027-03-30', '2027-04-02')],
    });
    expect(rows.map(r => [r.label, r.state])).toEqual([['Easter', 'booked'], ['Summer', 'open']]);
    expect(rows[0]).toMatchObject({ dates: '26 Mar – 4 Apr', back: 'Mon 5 Apr', ratio: '2.0×' });
    expect(rows[1].alt).toBe('28 Aug – 1 Sep: 2 days → 5 off (2.5×)');
  });

  it('counts only what an extension adds to booked leave', () => {
    // Friday off after a Monday-to-Thursday trip: the weekend before is already that trip's.
    const friday = bridge('Extend Geneva', {
      startDate: '2027-07-09', endDate: '2027-07-09', datesToBook: ['2027-07-09'], breakStartDate: '2027-07-03', breakEndDate: '2027-07-11',
      leaveDaysRequired: 1, workingDaysBooked: 1, totalDaysOff: 9, efficiency: 9,
    });
    const [row] = buildBreakRows({
      breaks: [], bridges: [friday], bankHolidays: {}, existingHolidays: [hol('Geneva', '2027-07-05', '2027-07-08')],
    });
    expect(row).toMatchObject({ off: 3, extra: true, ratio: '3.0×' });
    expect(row.needs).toBeUndefined();
  });

  it('counts an extension of an open break as extra, names the break, and offers no alternative to it', () => {
    const summer = bridge('Summer', {});
    const monday = bridge('Extend Summer', {
      startDate: '2027-09-06', endDate: '2027-09-06', datesToBook: ['2027-09-06'], breakEndDate: '2027-09-06',
      leaveDaysRequired: 1, workingDaysBooked: 1, totalDaysOff: 10, tierLabel: 'Spare Allowance Extension',
    });
    const other = bridge('other', { recommended: false, datesToBook: ['2027-08-23', '2027-08-24'], breakStartDate: '2027-08-21', breakEndDate: '2027-09-12', totalDaysOff: 23 });
    // The extension comes first here, as it does when it starts the break.
    const rows = buildBreakRows({ breaks: [], bridges: [monday, summer, other], bankHolidays: { '2027-08-30': 'Summer bank holiday' }, existingHolidays: [] });
    const row = (label: string) => rows.find(r => r.label === label);
    expect(row('Summer')).toMatchObject({ off: 9, ratio: '2.3×' });
    expect(row('Summer')?.extra).toBeUndefined();
    expect(row('Extend Summer')).toMatchObject({ off: 1, extra: true, needs: 'Summer', ratio: '1.0×' });
    expect(row('Extend Summer')?.alt).toBeUndefined();
  });

  it('adds prev/next boundary months to the calendar so cross-year plans line up visually', () => {
    const { months } = buildCalendar({
      year: 2030,
      includeBoundaryMonths: true,
      holidays: [],
      bankHolidays: { '2030-12-25': 'Christmas Day', '2030-12-26': 'Boxing Day', '2031-01-01': "New Year's Day" },
      planned: new Set(['2030-12-30', '2030-12-31', '2031-01-02', '2031-01-03']),
      windows: [{ start: '2030-12-21', end: '2031-01-05' }],
      today: '2030-01-01',
    });
    expect(months).toHaveLength(14);
    expect(months[0]).toMatchObject({ name: 'December 2029', boundary: 'prev' });
    expect(months[13]).toMatchObject({ name: 'January 2031', boundary: 'next' });
    expect(months[13].days.find(d => d.iso === '2031-01-02')?.kind).toBe('planned');
    expect(months[13].days.find(d => d.iso === '2031-01-03')?.kind).toBe('planned');
    expect(months[13].days.find(d => d.iso === '2031-01-04')?.around).toBe(true);
  });
});

describe('carryInFrom', () => {
  it('carries what is left, up to the cap, once the year before used some allowance', () => {
    expect(carryInFrom({ allowanceUsed: 20, remaining: 3 }, 5)).toBe(3);
    expect(carryInFrom({ allowanceUsed: 20, remaining: 8 }, 5)).toBe(5);
    expect(carryInFrom({ allowanceUsed: 30, remaining: -2 }, 5)).toBe(0);
  });
  it('carries nothing without a cap, a year before, or any use of it', () => {
    expect(carryInFrom({ allowanceUsed: 20, remaining: 3 }, 0)).toBe(0);
    expect(carryInFrom(null, 5)).toBe(0);
    expect(carryInFrom({ allowanceUsed: 0, remaining: 25 }, 5)).toBe(0);
  });
});

/** Random leave years to check. */
const YEARS = 60;

describe('neighbouring leave years', () => {
  const inputs = (over: Partial<LeavePlanInputs> = {}): LeavePlanInputs => ({
    asOf: '2027-02-01', thisLeaveYear: 2027, allowance: 25, holidays: [], region: 'england-and-wales',
    fetchedBankHolidays: [], fetchedBankHolidaysMap: {}, birthdayLeaveEnabled: false, birthday: null,
    policy: normalizeLeavePolicy({ maxCarryOverDays: 5 }), optimizeFor: 'best_value',
    prefsFor: () => DEFAULT_PLAN_PREFS, ...over,
  });

  it("draws the next year's breaks exactly as that year's own page plans them", () => {
    const own = planLeaveYear(2028, inputs()).bridges.filter(b => b.recommended);
    expect(own.length).toBeGreaterThan(0);
    expect(neighbourBreaks(2027, inputs())).toEqual(own);
  });

  it('shows rows whose days off add up to the headline, whatever is already booked', () => {
    // Seeded, so a failure repeats. Bookings land on any weekday, and can touch, overlap and cross the year end.
    let seed = 7;
    const pick = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n; };
    const seen = { joinsBooked: 0, joinsOpen: 0, birthday: 0, half: 0 };
    for (let i = 0; i < YEARS; i++) {
      const year = 2026 + pick(5);
      const from = calendarParts(`${year}-01-01`)!.epoch + pick(360);
      const holidays: UserHoliday[] = [];
      for (let n = pick(4); n > 0; n--) {
        const start = calendarParts(`${year}-01-01`)!.epoch + pick(370);
        const kind = pick(6);
        const end = kind <= 2 ? start + pick(9) : start;
        const extra: Partial<UserHoliday> = kind === 3 ? { halfDay: 'am', count: 0.5 } : kind === 4 ? { type: 'birthday' } : kind === 5 ? { type: 'sick' } : {};
        seen.half += Number(kind === 3);
        seen.birthday += Number(kind === 4);
        holidays.push(hol(`b${n}`, isoOfEpochDay(start), isoOfEpochDay(end), extra));
      }
      const given = inputs({
        holidays, allowance: 20 + pick(26), optimizeFor: pick(2) ? 'best_value' : 'max_days',
        asOf: isoOfEpochDay(from), thisLeaveYear: year, birthdayLeaveEnabled: pick(2) === 0, birthdayLeaveRule: 'exact_or_nearest',
        birthday: { month: 1 + pick(12), day: 1 + pick(28) }, policy: normalizeLeavePolicy({ maxCarryOverDays: pick(2) * 5 }),
      });
      const plan = planLeaveYear(year, given);
      const projected = summarizeLeaveYear({ ...given, year, plan }).projected;
      const rows = buildBreakRows({
        breaks: [], bridges: plan.bridges, existingHolidays: holidays,
        bankHolidays: bankHolidaysAround(year, year, 'england-and-wales', [], {}).map,
      });
      expect({ i, off: rows.reduce((sum, r) => sum + r.off, 0) }).toEqual({ i, off: projected?.daysOff ?? 0 });
      const booking = rows.flatMap(r => r.bridge?.datesToBook ?? []);
      for (const r of rows) {
        seen.joinsBooked += Number(Boolean(r.extra && !r.needs));
        seen.joinsOpen += Number(Boolean(r.needs));
        // Booking an alternative instead never books a day another row already books.
        const rest = booking.filter(d => !r.bridge?.datesToBook.includes(d));
        expect(r.altBridge?.datesToBook.some(d => rest.includes(d)) ?? false).toBe(false);
      }
    }
    expect(Math.min(...Object.values(seen))).toBeGreaterThan(0);
  }, 20_000);

  it('plans the next year with the days this one carries over', () => {
    const used = inputs({ holidays: [hol('march', '2027-03-01', '2027-03-05', { count: 5 })] });
    expect(planLeaveYear(2028, used).carriedInDays).toBe(5);
    // Nothing used this year, so nothing is carried, as on that year's page.
    expect(planLeaveYear(2028, inputs()).carriedInDays).toBe(0);
  });

  it('asks each neighbouring year for its own preferences, and skips years already past', () => {
    const asked: number[] = [];
    const prefsFor = (y: number) => { asked.push(y); return DEFAULT_PLAN_PREFS; };
    neighbourBreaks(2028, inputs({ prefsFor }));
    expect([...asked].sort()).toEqual([2027, 2029]);
    asked.length = 0;
    neighbourBreaks(2027, inputs({ prefsFor }));
    expect(asked).toEqual([2028]);
  });
});
