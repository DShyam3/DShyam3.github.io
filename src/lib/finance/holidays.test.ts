import { describe, expect, it } from 'vitest';
import {
  hasBirthdaySickOverlap,
  BIRTHDAY_LEAVE_RULES,
  BIRTHDAY_LEAVE_RULE_LABELS,
  OPTIMAL_LEAVE_BIASES,
  OPTIMAL_LEAVE_BIAS_LABELS,
  adjustHolidayCountForBirthday,
  calculateWorkingDaysInRange,
  computeUkBankHolidaysForYear,
  countHolidayDaysInBounds,
  expectedLeaveCount,
  findBirthdayDayForHolidayRange,
  findHolidayCoveringDate,
  formatDatesToBookUk,
  formatDaysList,
  formatHolidayDates,
  formatUkDate,
  getBirthdayLeaveWindow,
  getBookedDaysForMonth,
  getCarryOverExpiryIso,
  getLeaveYearBounds,
  isBuyLeaveWindowOpen,
  isHalfDay,
  leaveYearOfDate,
  normalizeHolidays,
  normalizeLeavePolicy,
  parseDays,
  parseEntryDays,
  planOptimalHolidays,
  resolveBankHolidaysForRange,
  isCountableLeaveRange,
  MAX_LEAVE_RANGE_DAYS,
  resolveBankHolidaysForYear,
  resolveBirthdayInYear,
  removeHolidayWithBirthdayRestoration,
  suggestBetterNearbyDates,
  summariseLeaveRange,
  type UserHoliday,
  validateBirthdayLeaveBooking,
} from './holidays';

describe('parseDays', () => {
  it('expands a range', () => {
    expect(parseDays('12-16')).toEqual([12, 13, 14, 15, 16]);
  });

  it('reads mixed singles and ranges across separators', () => {
    expect(parseDays('3 + 12-14, 20; 22')).toEqual([3, 12, 13, 14, 20, 22]);
  });

  it('drops an inverted range rather than looping', () => {
    expect(parseDays('16-12')).toEqual([]);
  });

  it('returns nothing for empty or unparseable input', () => {
    expect(parseDays('')).toEqual([]);
    expect(parseDays('nonsense')).toEqual([]);
  });
});

describe('formatDaysList', () => {
  it('collapses consecutive days into ranges', () => {
    expect(formatDaysList([12, 13, 14, 15, 16])).toBe('12-16');
  });

  it('keeps isolated days separate', () => {
    expect(formatDaysList([3, 12, 13, 14, 20])).toBe('3 + 12-14 + 20');
  });

  it('sorts before collapsing', () => {
    expect(formatDaysList([14, 3, 13, 12])).toBe('3 + 12-14');
  });

  it('round-trips with parseDays', () => {
    expect(parseDays(formatDaysList([3, 12, 13, 14]))).toEqual([3, 12, 13, 14]);
  });

  it('is empty for no days', () => {
    expect(formatDaysList([])).toBe('');
  });
});

describe('parseEntryDays', () => {
  it('counts a range inclusively', () => {
    expect(parseEntryDays('12-16')).toBe(5);
  });

  it('counts a single day as one', () => {
    expect(parseEntryDays(' 3 ')).toBe(1);
  });

  it('counts nothing for an unparseable entry', () => {
    expect(parseEntryDays('abc')).toBe(0);
  });
});

describe('calculateWorkingDaysInRange', () => {
  it('excludes weekends', () => {
    // Mon 1 Dec 2025 to Sun 7 Dec: five working days.
    expect(calculateWorkingDaysInRange('2025-12-01', '2025-12-07', [])).toBe(5);
  });

  it('excludes bank holidays', () => {
    expect(calculateWorkingDaysInRange('2025-12-22', '2025-12-26', ['2025-12-25', '2025-12-26'])).toBe(3);
  });

  it('counts a single working day', () => {
    expect(calculateWorkingDaysInRange('2025-12-01', '2025-12-01', [])).toBe(1);
  });

  it('returns 0 for a missing or inverted range', () => {
    expect(calculateWorkingDaysInRange('', '2025-12-01', [])).toBe(0);
    expect(calculateWorkingDaysInRange('2025-12-07', '2025-12-01', [])).toBe(0);
    expect(calculateWorkingDaysInRange('not-a-date', '2025-12-01', [])).toBe(0);
  });

  it('completes a 2,000-year range against a three-year holiday list', () => {
    // A mistyped year (0027 for 2027) makes the range ~730k days; a linear scan
    // of the list per day made this take seconds, so the lookup must be a Set.
    const list = resolveBankHolidaysForRange('2025-01-01', '2027-12-31');
    const days = calculateWorkingDaysInRange('0027-01-01', '2026-12-31', list);
    expect(typeof days).toBe('number');
    expect(Number.isFinite(days)).toBe(true);
    expect(days).toBeGreaterThan(0);
  });
});

describe('summariseLeaveRange', () => {
  const empty = { workingDays: 0, weekendDays: 0, bankHolidayDates: [] };

  it('splits a range across New Year into working, weekend and bank holiday days (England & Wales)', () => {
    // Mon 21 Dec 2026 to Fri 1 Jan 2027 is 12 days: 10 weekdays and one weekend
    // (26-27 Dec). Three weekdays are bank holidays, leaving 7 working days.
    const bankHolidays = resolveBankHolidaysForRange('2026-12-21', '2027-01-01');
    expect(summariseLeaveRange('2026-12-21', '2027-01-01', bankHolidays)).toEqual({
      workingDays: 7,
      weekendDays: 2,
      bankHolidayDates: ['2026-12-25', '2026-12-28', '2027-01-01'],
    });
  });

  it('summarises a plain week with no bank holidays', () => {
    expect(summariseLeaveRange('2026-03-09', '2026-03-15', [])).toEqual({
      workingDays: 5,
      weekendDays: 2,
      bankHolidayDates: [],
    });
  });

  it('counts a bank holiday on a weekend once, as a weekend day, and does not list it', () => {
    // Sat 26 Dec 2026 is in the list; Fri 25 Dec is the only weekday holiday.
    expect(summariseLeaveRange('2026-12-21', '2026-12-27', ['2026-12-25', '2026-12-26'])).toEqual({
      workingDays: 4,
      weekendDays: 2,
      bankHolidayDates: ['2026-12-25'],
    });
  });

  it('ignores a list that holds only weekend bank holidays', () => {
    expect(summariseLeaveRange('2026-12-26', '2026-12-27', ['2026-12-26', '2026-12-27'])).toEqual({
      workingDays: 0,
      weekendDays: 2,
      bankHolidayDates: [],
    });
  });

  it('ignores out-of-range dates and lists each in-range bank holiday once, in ascending order', () => {
    const list = [
      '2026-12-25',
      '2027-01-01', // after the range
      '2026-12-24',
      '2026-12-25', // duplicate
      '2026-01-01', // before the range
      'not-a-date',
      '',
    ];
    expect(summariseLeaveRange('2026-12-21', '2026-12-25', list)).toEqual({
      workingDays: 3,
      weekendDays: 0,
      bankHolidayDates: ['2026-12-24', '2026-12-25'],
    });
  });

  it('includes a bank holiday on the first or last day of the range', () => {
    expect(summariseLeaveRange('2026-12-25', '2026-12-28', ['2026-12-28', '2026-12-25'])).toEqual({
      workingDays: 0,
      weekendDays: 2,
      bankHolidayDates: ['2026-12-25', '2026-12-28'],
    });
  });

  it('summarises a single day of each kind', () => {
    expect(summariseLeaveRange('2026-03-09', '2026-03-09', [])).toEqual({
      workingDays: 1,
      weekendDays: 0,
      bankHolidayDates: [],
    });
    expect(summariseLeaveRange('2026-03-14', '2026-03-14', [])).toEqual({
      workingDays: 0,
      weekendDays: 1,
      bankHolidayDates: [],
    });
    expect(summariseLeaveRange('2026-12-25', '2026-12-25', ['2026-12-25'])).toEqual({
      workingDays: 0,
      weekendDays: 0,
      bankHolidayDates: ['2026-12-25'],
    });
  });

  it('reads the leap day as a real day', () => {
    // Mon 28 Feb to Wed 1 Mar 2028, via Tue 29 Feb.
    expect(summariseLeaveRange('2028-02-28', '2028-03-01', ['2028-02-29'])).toEqual({
      workingDays: 2,
      weekendDays: 0,
      bankHolidayDates: ['2028-02-29'],
    });
  });

  it('returns zeros for an inverted range, even when its days are bank holidays', () => {
    expect(summariseLeaveRange('2026-03-15', '2026-03-09', [])).toEqual(empty);
    expect(summariseLeaveRange('2026-12-28', '2026-12-25', ['2026-12-25', '2026-12-28'])).toEqual(empty);
  });

  it('returns zeros for a missing or malformed range', () => {
    expect(summariseLeaveRange('', '', [])).toEqual(empty);
    expect(summariseLeaveRange('', '2026-03-09', [])).toEqual(empty);
    expect(summariseLeaveRange('2026-03-09', '', [])).toEqual(empty);
    expect(summariseLeaveRange('not-a-date', '2026-03-09', [])).toEqual(empty);
    expect(summariseLeaveRange('2026-03-09', 'not-a-date', [])).toEqual(empty);
    expect(summariseLeaveRange('2026-02-30', '2026-03-05', [])).toEqual(empty);
  });

  it('does not mutate the bank holiday list it is given', () => {
    const list = Object.freeze(['2026-12-28', '2026-12-25', '2026-12-25']) as string[];
    summariseLeaveRange('2026-12-21', '2026-12-31', list);
    expect(list).toEqual(['2026-12-28', '2026-12-25', '2026-12-25']);
  });

  it('keeps workingDays equal to calculateWorkingDaysInRange and partitions every day of the range', () => {
    const christmas = resolveBankHolidaysForRange('2026-12-21', '2027-01-01');
    const cases: Array<[string, string, string[], number]> = [
      // [start, end, bank holidays, calendar days in the range]
      ['2026-12-21', '2027-01-01', christmas, 12],
      ['2026-12-21', '2027-01-01', resolveBankHolidaysForYear(2026).dates, 12],
      ['2026-03-09', '2026-03-15', [], 7],
      ['2026-12-26', '2026-12-27', ['2026-12-26', '2026-12-27'], 2],
      ['2026-12-25', '2026-12-25', ['2026-12-25'], 1],
      ['2028-02-27', '2028-03-02', ['2028-02-29'], 5],
      ['2026-01-01', '2026-12-31', resolveBankHolidaysForYear(2026).dates, 365],
      ['2025-12-01', '2026-12-31', resolveBankHolidaysForRange('2025-12-01', '2026-12-31'), 396],
      ['2026-03-15', '2026-03-09', [], 0],
      ['', '2026-03-09', [], 0],
      ['2026-02-30', '2026-03-05', [], 0],
    ];
    for (const [start, end, list, days] of cases) {
      const summary = summariseLeaveRange(start, end, list);
      expect(summary.workingDays).toBe(calculateWorkingDaysInRange(start, end, list));
      expect(summary.workingDays + summary.weekendDays + summary.bankHolidayDates.length).toBe(days);
      expect(summary.bankHolidayDates).toEqual([...new Set(summary.bankHolidayDates)].sort());
      expect(summary.bankHolidayDates.every(d => d >= start && d <= end && list.includes(d))).toBe(true);
    }
  });
});

describe('getBookedDaysForMonth', () => {
  const holiday = {
    id: 'h1',
    startDate: '2025-12-22',
    endDate: '2025-12-28',
    occasion: 'Christmas',
    count: 3,
  };

  it('books only working days inside the month', () => {
    const booked = getBookedDaysForMonth([holiday], 2025, 11, ['2025-12-25', '2025-12-26']);
    expect(booked.map(b => b.day)).toEqual([22, 23, 24]);
    expect(booked.every(b => b.occasion === 'Christmas')).toBe(true);
    expect(booked.every(b => b.type === 'holiday')).toBe(true);
  });

  it('attributes type: "sick" for sick days', () => {
    const sickLeave = {
      id: 's1',
      startDate: '2025-12-08',
      endDate: '2025-12-09',
      occasion: 'Flu',
      count: 2,
      type: 'sick' as const,
    };
    const booked = getBookedDaysForMonth([holiday, sickLeave], 2025, 11, ['2025-12-25', '2025-12-26']);
    const sickDays = booked.filter(b => b.type === 'sick');
    const holidayDays = booked.filter(b => b.type === 'holiday');
    expect(sickDays.map(b => b.day)).toEqual([8, 9]);
    expect(sickDays.every(b => b.occasion === 'Flu')).toBe(true);
    expect(holidayDays.map(b => b.day)).toEqual([22, 23, 24]);
  });

  it('ignores days falling in another month', () => {
    const spanning = { ...holiday, startDate: '2025-11-28', endDate: '2025-12-02' };
    expect(getBookedDaysForMonth([spanning], 2025, 11, []).map(b => b.day)).toEqual([1, 2]);
  });

  it('skips a holiday with unparseable dates', () => {
    expect(getBookedDaysForMonth([{ ...holiday, startDate: 'nope' }], 2025, 11, [])).toEqual([]);
  });

  it('books a full day as fraction 1', () => {
    const booked = getBookedDaysForMonth([holiday], 2025, 11, ['2025-12-25', '2025-12-26']);
    expect(booked.every(b => b.fraction === 1)).toBe(true);
  });

  it('books a morning off as fraction 0.5 and carries the half', () => {
    const half = { ...holiday, startDate: '2025-12-19', endDate: '2025-12-19', count: 0.5, halfDay: 'am' as const };
    expect(getBookedDaysForMonth([half], 2025, 11, [])).toEqual([
      { day: 19, occasion: 'Christmas', type: 'holiday', fraction: 0.5, halfDay: 'am' },
    ]);
  });

  it('books a sick afternoon as fraction 0.5', () => {
    const halfSick = { ...holiday, startDate: '2025-12-19', endDate: '2025-12-19', count: 0.5, type: 'sick' as const, halfDay: 'pm' as const };
    const [day] = getBookedDaysForMonth([halfSick], 2025, 11, []);
    expect(day.type).toBe('sick');
    expect(day.fraction).toBe(0.5);
    expect(day.halfDay).toBe('pm');
  });

  it('books an unmarked single day costing 0.5 as a full calendar day', () => {
    const unmarked = { ...holiday, startDate: '2025-12-19', endDate: '2025-12-19', count: 0.5 };
    const [day] = getBookedDaysForMonth([unmarked], 2025, 11, []);
    expect(day.fraction).toBe(1);
    expect(day.halfDay).toBeUndefined();
  });

  it('keeps every day of a range with a fractional total whole', () => {
    const range = { ...holiday, startDate: '2025-12-15', endDate: '2025-12-17', count: 2.5 };
    const booked = getBookedDaysForMonth([range], 2025, 11, []);
    expect(booked.map(b => b.fraction)).toEqual([1, 1, 1]);
  });

  it('attributes type: "birthday" for a full birthday day off', () => {
    const birthdayLeave = {
      id: 'b1',
      startDate: '2025-12-10',
      endDate: '2025-12-10',
      occasion: 'Birthday Day Off',
      count: 1,
      type: 'birthday' as const,
    };
    const booked = getBookedDaysForMonth([birthdayLeave], 2025, 11, []);
    expect(booked).toEqual([
      { day: 10, occasion: 'Birthday Day Off', type: 'birthday', fraction: 1 },
    ]);
  });

  it('attributes type: "birthday" for a half-day birthday entry', () => {
    const halfBirthday = {
      id: 'b2',
      startDate: '2025-12-10',
      endDate: '2025-12-10',
      occasion: 'Birthday afternoon',
      count: 0.5,
      type: 'birthday' as const,
      halfDay: 'pm' as const,
    };
    const booked = getBookedDaysForMonth([halfBirthday], 2025, 11, []);
    expect(booked).toEqual([
      { day: 10, occasion: 'Birthday afternoon', type: 'birthday', fraction: 0.5, halfDay: 'pm' },
    ]);
  });
});

describe('formatHolidayDates', () => {
  it('prints the stored calendar day, whatever the machine timezone', () => {
    expect(formatHolidayDates('2025-12-22', '2025-12-22')).toBe('22 Dec 25');
  });

  it('drops the year from the start of a range within one year', () => {
    expect(formatHolidayDates('2025-12-22', '2025-12-28')).toBe('22 Dec - 28 Dec 25');
  });

  it('keeps both years for a range across new year', () => {
    expect(formatHolidayDates('2025-12-29', '2026-01-02')).toBe('29 Dec 25 - 2 Jan 26');
  });

  it('is empty for a missing or malformed date', () => {
    expect(formatHolidayDates('', '2025-12-01')).toBe('');
    expect(formatHolidayDates('2025-12-01', 'not-a-date')).toBe('');
  });
});

describe('isHalfDay', () => {
  const day = { startDate: '2025-12-19', endDate: '2025-12-19', halfDay: 'am' as const };

  it('is true for a single date marked morning or afternoon', () => {
    expect(isHalfDay(day)).toBe(true);
    expect(isHalfDay({ ...day, halfDay: 'pm' })).toBe(true);
  });

  it('is false for an unmarked day', () => {
    expect(isHalfDay({ ...day, halfDay: undefined })).toBe(false);
  });

  it('is false for a range, even if marked', () => {
    expect(isHalfDay({ ...day, endDate: '2025-12-20' })).toBe(false);
  });
});

describe('normalizeHolidays', () => {
  it('passes an array through unchanged', () => {
    const list = [{ id: 'a', startDate: '2025-01-01', endDate: '2025-01-02', occasion: 'x', count: 2 }];
    expect(normalizeHolidays(list, 2025)).toBe(list);
  });

  it('converts the legacy month-keyed map', () => {
    const result = normalizeHolidays({ '11': { dates: '22-24', count: 3, occasion: 'Christmas' } }, 2025);
    expect(result).toEqual([
      {
        id: 'legacy-11-0',
        startDate: '2025-12-22',
        endDate: '2025-12-24',
        occasion: 'Christmas',
        count: 3,
      },
    ]);
  });

  it('splits multiple segments in one month', () => {
    const result = normalizeHolidays({ '5': { dates: '3 + 10-12', count: 4 } }, 2025);
    expect(result.map(h => h.id)).toEqual(['legacy-5-0', 'legacy-5-1']);
    expect(result[0].startDate).toBe('2025-06-03');
    expect(result[1].endDate).toBe('2025-06-12');
    expect(result[1].occasion).toBe('Leave');
  });

  it('holds a day past the month end to its last day instead of dropping the range', () => {
    // Free text: "27-30" typed for February, which has 28 days in 2026.
    const result = normalizeHolidays({ '1': { dates: '27-30', count: 4, occasion: 'Ski' } }, 2026);
    expect(result).toHaveLength(1);
    expect(result[0].startDate).toBe('2026-02-27');
    expect(result[0].endDate).toBe('2026-02-28');
    expect(result[0].count).toBe(4);
    // 27 Feb 2026 is a Friday and 28 Feb a Saturday: one working day, booked, not zero.
    expect(calculateWorkingDaysInRange(result[0].startDate, result[0].endDate, [])).toBe(1);
    expect(getBookedDaysForMonth(result, 2026, 1, []).map(b => b.day)).toEqual([27]);
  });

  it('uses the real month length: 29 in a leap February, 30 in April', () => {
    const feb = normalizeHolidays({ '1': { dates: '27-30', count: 3 } }, 2028);
    expect(feb[0].endDate).toBe('2028-02-29');
    const apr = normalizeHolidays({ '3': { dates: '28-31', count: 4 } }, 2026);
    expect(apr[0].endDate).toBe('2026-04-30');
  });

  it('drops a single day past the month end from a list, leaving valid days alone', () => {
    const result = normalizeHolidays({ '1': { dates: '3 + 31, 10-12', count: 5 } }, 2026);
    expect(result.map(h => [h.startDate, h.endDate])).toEqual([
      ['2026-02-03', '2026-02-03'],
      ['2026-02-10', '2026-02-12'],
    ]);
  });

  it('drops a segment that lies wholly past the month end rather than booking a day nobody typed', () => {
    // "30-31" in February names no real day; holding it to 28 Feb would book one.
    expect(normalizeHolidays({ '1': { dates: '30-31', count: 2 } }, 2026)).toEqual([]);
  });

  it('produces ids that are stable across calls', () => {
    const map = { '5': { dates: '3', count: 1 } };
    expect(normalizeHolidays(map, 2025)[0].id).toBe(normalizeHolidays(map, 2025)[0].id);
  });

  it('skips months with no days booked', () => {
    expect(normalizeHolidays({ '5': { dates: '', count: 0 } }, 2025)).toEqual([]);
  });

  it('returns nothing for missing storage', () => {
    expect(normalizeHolidays(null, 2025)).toEqual([]);
  });
});

describe('resolveBirthdayInYear', () => {
  it('formats a normal birthday into YYYY-MM-DD', () => {
    expect(resolveBirthdayInYear(2026, { month: 5, day: 9 })).toBe('2026-05-09');
    expect(resolveBirthdayInYear(2026, { month: 12, day: 31 })).toBe('2026-12-31');
  });

  it('clamps 29 Feb to 28 Feb in non-leap years and keeps 29 Feb in leap years', () => {
    expect(resolveBirthdayInYear(2026, { month: 2, day: 29 })).toBe('2026-02-28');
    expect(resolveBirthdayInYear(2028, { month: 2, day: 29 })).toBe('2028-02-29');
  });

  it('returns null for missing or invalid month/day/year', () => {
    expect(resolveBirthdayInYear(2026, null)).toBeNull();
    expect(resolveBirthdayInYear(2026, undefined)).toBeNull();
    expect(resolveBirthdayInYear(2026, { month: 0, day: 10 })).toBeNull();
    expect(resolveBirthdayInYear(2026, { month: 13, day: 10 })).toBeNull();
    expect(resolveBirthdayInYear(2026, { month: 2, day: 30 })).toBeNull();
    expect(resolveBirthdayInYear(2026, { month: 4, day: 31 })).toBeNull();
    expect(resolveBirthdayInYear(2026, { month: -1, day: 10 })).toBeNull();
    expect(resolveBirthdayInYear(2026, { month: 5, day: 0 })).toBeNull();
    expect(resolveBirthdayInYear(2026, { month: 5, day: -5 })).toBeNull();
    expect(resolveBirthdayInYear(1899, { month: 5, day: 10 })).toBeNull();
    expect(resolveBirthdayInYear(10000, { month: 5, day: 10 })).toBeNull();
    expect(resolveBirthdayInYear(NaN, { month: 5, day: 10 })).toBeNull();
  });
});

describe('getBirthdayLeaveWindow', () => {
  it('exposes labels for every rule', () => {
    for (const rule of BIRTHDAY_LEAVE_RULES) {
      expect(BIRTHDAY_LEAVE_RULE_LABELS[rule].label.length).toBeGreaterThan(0);
      expect(BIRTHDAY_LEAVE_RULE_LABELS[rule].shortLabel.length).toBeGreaterThan(0);
    }
  });

  it('exact_or_nearest on a working day restricts to the exact birthday', () => {
    // 2026-06-10 is a Wednesday
    const win = getBirthdayLeaveWindow(2026, 'exact_or_nearest', { month: 6, day: 10 }, []);
    expect(win).toEqual({
      birthdayIso: '2026-06-10',
      startIso: '2026-06-10',
      endIso: '2026-06-10',
      eligibleDates: ['2026-06-10'],
    });
  });

  it('exact_or_nearest on a weekend offers the nearest working days before and after', () => {
    // 2026-06-13 is a Saturday -> Fri 12 Jun and Mon 15 Jun
    const win = getBirthdayLeaveWindow(2026, 'exact_or_nearest', { month: 6, day: 13 }, []);
    expect(win).toEqual({
      birthdayIso: '2026-06-13',
      startIso: '2026-06-12',
      endIso: '2026-06-15',
      eligibleDates: ['2026-06-12', '2026-06-15'],
    });
  });

  it('exact_or_nearest on a bank holiday skips over the bank holiday and weekend', () => {
    // 2026-12-25 (Fri) and 2026-12-28 (Mon) are bank holidays -> Thu 24 Dec and Tue 29 Dec
    const win = getBirthdayLeaveWindow(
      2026,
      'exact_or_nearest',
      { month: 12, day: 25 },
      ['2026-12-25', '2026-12-28'],
    );
    expect(win).toEqual({
      birthdayIso: '2026-12-25',
      startIso: '2026-12-24',
      endIso: '2026-12-29',
      eligibleDates: ['2026-12-24', '2026-12-29'],
    });
  });

  it('within_week spans ±7 calendar days clamped to the leave year', () => {
    // 2026-12-29 +/- 7 days clamped to 2026 -> 2026-12-22 to 2026-12-31
    const win = getBirthdayLeaveWindow(
      2026,
      'within_week',
      { month: 12, day: 29 },
      ['2026-12-25', '2026-12-28'],
    );
    expect(win?.startIso).toBe('2026-12-22');
    expect(win?.endIso).toBe('2026-12-31');
    expect(win?.eligibleDates).not.toContain('2026-12-25');
    expect(win?.eligibleDates).not.toContain('2026-12-26'); // Sat
    expect(win?.eligibleDates).toContain('2026-12-29');
    expect(win?.eligibleDates).toContain('2026-12-31');
    expect(win?.eligibleDates.every(d => d.startsWith('2026-'))).toBe(true);
  });

  it('birthday_month covers all working days in the birthday calendar month', () => {
    // Feb 2026: 2026-02-01 to 2026-02-28 (20 working days)
    const win = getBirthdayLeaveWindow(2026, 'birthday_month', { month: 2, day: 14 }, []);
    expect(win?.startIso).toBe('2026-02-01');
    expect(win?.endIso).toBe('2026-02-28');
    expect(win?.eligibleDates).toHaveLength(20);
  });

  it('within_month covers ±30 calendar days around the birthday', () => {
    const win = getBirthdayLeaveWindow(2026, 'within_month', { month: 6, day: 15 }, []);
    expect(win?.startIso).toBe('2026-05-16');
    expect(win?.endIso).toBe('2026-07-15');
    expect(win?.eligibleDates.includes('2026-06-15')).toBe(true);
  });

  it('anytime returns all working days in the year even without a birthday set', () => {
    const win = getBirthdayLeaveWindow(2026, 'anytime', null, ['2026-01-01']);
    expect(win?.birthdayIso).toBeNull();
    expect(win?.startIso).toBe('2026-01-01');
    expect(win?.endIso).toBe('2026-12-31');
    expect(win?.eligibleDates).not.toContain('2026-01-01');
    expect(win?.eligibleDates).toContain('2026-01-02');
  });

  it('returns null for non-anytime rules when birthday is missing or year is invalid', () => {
    expect(getBirthdayLeaveWindow(2026, 'exact_or_nearest', null, [])).toBeNull();
    expect(getBirthdayLeaveWindow(2026, 'within_week', undefined, [])).toBeNull();
    expect(getBirthdayLeaveWindow(2026, 'birthday_month', null, [])).toBeNull();
    expect(getBirthdayLeaveWindow(2026, 'within_month', null, [])).toBeNull();
    expect(getBirthdayLeaveWindow(1800, 'anytime', { month: 5, day: 10 }, [])).toBeNull();
  });
});

describe('validateBirthdayLeaveBooking', () => {
  const bday = { month: 6, day: 10 }; // Wed 10 Jun 2026

  it('accepts a valid single working day inside the window', () => {
    expect(
      validateBirthdayLeaveBooking('2026-06-10', '2026-06-10', 2026, 'exact_or_nearest', bday, []),
    ).toEqual({ valid: true });
  });

  it('rejects missing or malformed dates', () => {
    expect(
      validateBirthdayLeaveBooking('', '2026-06-10', 2026, 'exact_or_nearest', bday, []),
    ).toEqual({ valid: false, reason: 'Choose a valid date for your birthday day off.' });
    expect(
      validateBirthdayLeaveBooking('not-a-date', 'not-a-date', 2026, 'exact_or_nearest', bday, []),
    ).toEqual({ valid: false, reason: 'Choose a valid date for your birthday day off.' });
  });

  it('rejects a multi-day range', () => {
    expect(
      validateBirthdayLeaveBooking('2026-06-10', '2026-06-11', 2026, 'within_week', bday, []),
    ).toEqual({ valid: false, reason: 'Birthday day off must be booked as a single day.' });
  });

  it('rejects a weekend or bank holiday', () => {
    // 2026-06-13 is Saturday
    expect(
      validateBirthdayLeaveBooking('2026-06-13', '2026-06-13', 2026, 'within_week', bday, []),
    ).toEqual({ valid: false, reason: 'Birthday day off must be booked on a working day.' });
    expect(
      validateBirthdayLeaveBooking('2026-06-10', '2026-06-10', 2026, 'within_week', bday, ['2026-06-10']),
    ).toEqual({ valid: false, reason: 'Birthday day off must be booked on a working day.' });
  });

  it('rejects a working day outside the configured rule window with a formatted window message', () => {
    const res = validateBirthdayLeaveBooking('2026-06-25', '2026-06-25', 2026, 'within_week', bday, []);
    expect(res.valid).toBe(false);
    expect(res.reason).toBe('Date falls outside your ±1 week birthday window (3 Jun - 17 Jun 26).');
  });

  it('allows any working day when no birthday date is configured yet', () => {
    expect(
      validateBirthdayLeaveBooking('2026-09-15', '2026-09-15', 2026, 'exact_or_nearest', null, []),
    ).toEqual({ valid: true });
  });
});

describe('computeUkBankHolidaysForYear & resolveBankHolidaysForYear', () => {
  it('computes England & Wales 2026 bank holidays including Boxing Day substitute on 28 Dec', () => {
    const events = computeUkBankHolidaysForYear(2026, 'england-and-wales');
    expect(events.map(e => e.date)).toEqual([
      '2026-01-01',
      '2026-04-03',
      '2026-04-06',
      '2026-05-04',
      '2026-05-25',
      '2026-08-31',
      '2026-12-25',
      '2026-12-28',
    ]);
  });

  it('computes future years (2027, 2028, 2030) with weekend substitution for both Christmas and Boxing Day when needed', () => {
    // In 2027, 25 Dec is Sat and 26 Dec is Sun -> substitutes on Mon 27 Dec and Tue 28 Dec
    const bh2027 = computeUkBankHolidaysForYear(2027, 'england-and-wales');
    expect(bh2027.map(e => e.date)).toContain('2027-12-27');
    expect(bh2027.map(e => e.date)).toContain('2027-12-28');

    const bh2030 = computeUkBankHolidaysForYear(2030, 'england-and-wales');
    expect(bh2030).toHaveLength(8);
  });

  it('reflects regional differences for Scotland and Northern Ireland', () => {
    const scotland = computeUkBankHolidaysForYear(2026, 'scotland');
    expect(scotland.map(e => e.title)).toContain('2nd January');
    expect(scotland.map(e => e.title)).toContain('St Andrew’s Day');
    expect(scotland.map(e => e.title)).not.toContain('Easter Monday');
    // Scotland Summer bank holiday is first Monday of August (2026-08-03)
    expect(scotland.find(e => e.title === 'Summer bank holiday')?.date).toBe('2026-08-03');

    const ni = computeUkBankHolidaysForYear(2026, 'northern-ireland');
    expect(ni.map(e => e.title)).toContain('St Patrick’s Day');
    expect(ni.map(e => e.title)).toContain('Battle of the Boyne (Orangemen’s Day)');
    expect(ni).toHaveLength(10);
  });

  it('returns empty array for invalid years', () => {
    expect(computeUkBankHolidaysForYear(1850)).toEqual([]);
    expect(computeUkBankHolidaysForYear(10000)).toEqual([]);
    expect(computeUkBankHolidaysForYear(NaN)).toEqual([]);
  });

  it('resolveBankHolidaysForYear prefers fetched dates for that year and falls back to computed for future years', () => {
    const resolvedFromFetched = resolveBankHolidaysForYear(
      2026,
      'england-and-wales',
      ['2026-01-01', '2026-05-04'],
      { '2026-01-01': 'Custom NYD' },
    );
    expect(resolvedFromFetched.dates).toEqual(['2026-01-01', '2026-05-04']);
    expect(resolvedFromFetched.map['2026-01-01']).toBe('Custom NYD');
    expect(resolvedFromFetched.map['2026-05-04']).toBe('Early May bank holiday');

    // Fetched list only has 2026, requesting 2029 falls back to deterministic calculation
    const resolved2029 = resolveBankHolidaysForYear(2029, 'england-and-wales', ['2026-01-01']);
    expect(resolved2029.dates).toHaveLength(8);
    expect(resolved2029.dates[0]).toBe('2029-01-01');
  });
});

describe('isCountableLeaveRange', () => {
  it('accepts a single day and an ordinary range across New Year', () => {
    expect(isCountableLeaveRange('2026-12-21', '2026-12-21')).toBe(true);
    expect(isCountableLeaveRange('2026-12-21', '2027-01-01')).toBe(true);
  });

  it('accepts a range exactly MAX_LEAVE_RANGE_DAYS long and refuses one day more', () => {
    expect(MAX_LEAVE_RANGE_DAYS).toBe(731);
    // 2026 and 2027 have 365 days each, so 2026-01-01 + 731 days is 2028-01-02.
    expect(isCountableLeaveRange('2026-01-01', '2028-01-02')).toBe(true);
    expect(isCountableLeaveRange('2026-01-01', '2028-01-03')).toBe(false);
  });

  it('refuses a start before 1900, as a half-typed year gives', () => {
    expect(isCountableLeaveRange('0002-12-21', '2027-01-01')).toBe(false);
    expect(isCountableLeaveRange('1899-12-31', '1900-01-02')).toBe(false);
    expect(isCountableLeaveRange('1900-01-01', '1900-01-02')).toBe(true);
  });

  it('refuses an inverted, empty or malformed range', () => {
    expect(isCountableLeaveRange('2027-01-02', '2026-12-30')).toBe(false);
    expect(isCountableLeaveRange('', '2026-12-30')).toBe(false);
    expect(isCountableLeaveRange('2026-12-21', '')).toBe(false);
    expect(isCountableLeaveRange('not-a-date', '2026-12-30')).toBe(false);
    expect(isCountableLeaveRange('2026-02-30', '2026-03-02')).toBe(false);
  });
});

describe('resolveBankHolidaysForRange', () => {
  it('skips next year\'s New Year\'s Day on a range that crosses 31 Dec (England & Wales)', () => {
    const range = resolveBankHolidaysForRange('2026-12-21', '2027-01-01', 'england-and-wales');
    expect(range).toContain('2026-12-25');
    expect(range).toContain('2026-12-28');
    expect(range).toContain('2027-01-01');
    expect(calculateWorkingDaysInRange('2026-12-21', '2027-01-01', range)).toBe(7);

    // The single-year list is why this resolver exists: 1 Jan 2027 is not in it,
    // so the same range wrongly counts a bank holiday as a working day.
    const settingsYearOnly = resolveBankHolidaysForYear(2026).dates;
    expect(settingsYearOnly).not.toContain('2027-01-01');
    expect(calculateWorkingDaysInRange('2026-12-21', '2027-01-01', settingsYearOnly)).toBe(8);
  });

  it('moves Scottish 2nd January to Monday 4 Jan 2027 when it falls on a Saturday', () => {
    const scotland = resolveBankHolidaysForRange('2026-12-31', '2027-01-04', 'scotland');
    expect(scotland).toContain('2027-01-01');
    expect(scotland).toContain('2027-01-04');
    expect(scotland).not.toContain('2027-01-02');
    // Thu 31 Dec is the only working day: Fri 1 Jan and Mon 4 Jan are holidays.
    expect(calculateWorkingDaysInRange('2026-12-31', '2027-01-04', scotland)).toBe(1);

    const england = resolveBankHolidaysForRange('2026-12-31', '2027-01-04', 'england-and-wales');
    expect(calculateWorkingDaysInRange('2026-12-31', '2027-01-04', england)).toBe(2);
  });

  it('honours fetched dates for their own year and computes the years with none', () => {
    const fetched = ['2026-01-01', '2026-06-15', '2026-12-25'];
    const range = resolveBankHolidaysForRange(
      '2026-06-01',
      '2027-01-01',
      'england-and-wales',
      fetched,
    );
    // 2026 comes from the fetched list, one-off included, computed 2026 ignored.
    expect(range).toContain('2026-06-15');
    expect(range).not.toContain('2026-04-03');
    expect(range).not.toContain('2026-12-28');
    // 2027 has no fetched dates, so the computed list fills in.
    expect(range).toContain('2027-01-01');
  });

  it('returns a single year\'s dates for a range inside that year, and for one day', () => {
    expect(resolveBankHolidaysForRange('2026-03-01', '2026-09-30')).toEqual(
      resolveBankHolidaysForYear(2026, 'england-and-wales').dates,
    );
    expect(resolveBankHolidaysForRange('2026-12-25', '2026-12-25')).toEqual(
      resolveBankHolidaysForYear(2026, 'england-and-wales').dates,
    );
  });

  it('returns every year it touches once, in ascending order', () => {
    const range = resolveBankHolidaysForRange(
      '2026-12-01',
      '2028-01-31',
      'england-and-wales',
      ['2026-12-25', '2026-12-25', '2026-01-01'],
    );
    expect(range).toEqual([...new Set(range)].sort());
    expect(range[0]).toBe('2026-01-01');
    expect(range).toContain('2027-12-27');
    expect(range).toContain('2028-01-03');
    expect(range.filter(d => d.startsWith('2026-'))).toEqual(['2026-01-01', '2026-12-25']);
  });

  it('returns [] for an inverted range or malformed input', () => {
    expect(resolveBankHolidaysForRange('2027-01-02', '2026-12-30')).toEqual([]);
    expect(resolveBankHolidaysForRange('', '2026-12-30')).toEqual([]);
    expect(resolveBankHolidaysForRange('2026-12-30', '')).toEqual([]);
    expect(resolveBankHolidaysForRange('not-a-date', 'not-a-date')).toEqual([]);
    expect(resolveBankHolidaysForRange('2026-02-30', '2026-03-05')).toEqual([]);
  });
});

describe('planOptimalHolidays', () => {
  it('generates high-efficiency bridges for 2026 and future years', () => {
    const plan2026 = planOptimalHolidays({
      year: 2026,
      annualAllowance: 25,
    });
    expect(plan2026.bridges.length).toBeGreaterThanOrEqual(6);
    for (const bridge of plan2026.bridges) {
      expect(bridge.totalDaysOff).toBeGreaterThan(bridge.workingDaysBooked);
      expect(bridge.efficiency).toBeGreaterThan(1);
    }
    // Check Easter pre-week (30 Mar - 2 Apr 2026: 4 leave days -> 10 days off from Sat 28 Mar to Mon 6 Apr)
    const preEaster = plan2026.bridges.find(b => b.startDate === '2026-03-30');
    expect(preEaster).toBeDefined();
    expect(preEaster?.workingDaysBooked).toBe(4);
    expect(preEaster?.totalDaysOff).toBe(10);

    // Check Christmas & New Year 2026 (29-31 Dec: 3 leave days -> 10 days off from Fri 25 Dec 2026 to Sun 3 Jan 2027)
    const xmas = plan2026.bridges.find(b => b.startDate === '2026-12-29' && b.endDate === '2026-12-31');
    expect(xmas).toBeDefined();
    expect(xmas?.workingDaysBooked).toBe(3);
    expect(xmas?.totalDaysOff).toBe(10);

    // Future year 2028 works deterministically without fetched bank holidays
    const plan2028 = planOptimalHolidays({
      year: 2028,
      annualAllowance: 25,
    });
    expect(plan2028.bridges.length).toBeGreaterThanOrEqual(6);
    expect(plan2028.recommendedLeaveDays).toBeLessThanOrEqual(25);
  });

  it('respects annualAllowance when selecting recommended bridges', () => {
    const tightPlan = planOptimalHolidays({
      year: 2026,
      annualAllowance: 7,
    });
    expect(tightPlan.recommendedLeaveDays).toBeLessThanOrEqual(7);
    expect(tightPlan.remainingAllowanceAfterPlan).toBe(7 - tightPlan.recommendedLeaveDays);
  });

  it('reduces leaveDaysRequired by 1 when birthday falls inside a bank-holiday bridge window', () => {
    // Early May 2026 bank holiday is Mon 4 May; week is 5-8 May. Birthday on 6 May:
    const plan = planOptimalHolidays({
      year: 2026,
      annualAllowance: 25,
      birthdayLeaveEnabled: true,
      birthdayLeaveRule: 'within_week',
      birthday: { month: 5, day: 6 },
    });
    const mayBridge = plan.bridges.find(b => b.startDate === '2026-05-05');
    expect(mayBridge).toBeDefined();
    expect(mayBridge?.usesBirthdayDay).toBe(true);
    expect(mayBridge?.birthdayDayDate).toBe('2026-05-06');
    expect(mayBridge?.workingDaysBooked).toBe(4);
    expect(mayBridge?.leaveDaysRequired).toBe(3);
    expect(plan.recommendedUsesBirthday).toBe(true);
  });

  it('creates a standalone 0-leave Birthday Day Off Break when birthday does not overlap a bank holiday week', () => {
    // Friday 16 Oct 2026 -> 3 consecutive days off (16-18 Oct) for 0 annual leave days
    const plan = planOptimalHolidays({
      year: 2026,
      annualAllowance: 25,
      birthdayLeaveEnabled: true,
      birthdayLeaveRule: 'exact_or_nearest',
      birthday: { month: 10, day: 16 },
    });
    const bdayBridge = plan.bridges.find(b => b.label === 'Birthday Day Off Break');
    expect(bdayBridge).toBeDefined();
    expect(bdayBridge?.usesBirthdayDay).toBe(true);
    expect(bdayBridge?.leaveDaysRequired).toBe(0);
    expect(bdayBridge?.workingDaysBooked).toBe(1);
    expect(bdayBridge?.totalDaysOff).toBe(3);
    expect(bdayBridge?.recommended).toBe(true);
  });

  it('excludes already-booked holidays and deducts used allowance', () => {
    const plan = planOptimalHolidays({
      year: 2026,
      annualAllowance: 10,
      existingHolidays: [
        {
          id: 'existing-1',
          startDate: '2026-05-05',
          endDate: '2026-05-08',
          occasion: 'May Trip',
          count: 4,
          type: 'holiday',
        },
      ],
    });
    // The 5-8 May week is already booked so it is not offered again
    expect(plan.bridges.find(b => b.startDate === '2026-05-05' && b.endDate === '2026-05-08')).toBeUndefined();
    // Only 6 days of allowance remain (10 - 4)
    expect(plan.recommendedLeaveDays).toBeLessThanOrEqual(6);
  });

  it('generates Christmas Tiers 1, 2, and 3 with datesToBook, returnToWorkDate, and tierLabel', () => {
    const plan = planOptimalHolidays({
      year: 2026,
      annualAllowance: 25,
    });
    const xmasTier1 = plan.bridges.find(b => b.label.includes('Christmas') && b.tier === 1);
    const xmasTier2 = plan.bridges.find(b => b.label.includes('Christmas') && b.tier === 2);
    const xmasTier3 = plan.bridges.find(b => b.label.includes('Christmas') && b.tier === 3);

    expect(xmasTier1).toBeDefined();
    expect(xmasTier1?.workingDaysBooked).toBe(3);
    expect(xmasTier1?.totalDaysOff).toBe(10);
    expect(xmasTier1?.datesToBook).toEqual(['2026-12-29', '2026-12-30', '2026-12-31']);
    expect(xmasTier1?.returnToWorkDate).toBe('2027-01-04');
    expect(xmasTier1?.tierLabel).toContain('Tier 1');

    expect(xmasTier2).toBeDefined();
    expect(xmasTier2?.workingDaysBooked).toBe(5);
    expect(xmasTier2?.totalDaysOff).toBe(12);
    expect(xmasTier2?.returnToWorkDate).toBe('2027-01-04');
    expect(xmasTier2?.tierLabel).toContain('Tier 2');

    expect(xmasTier3).toBeDefined();
    expect(xmasTier3?.workingDaysBooked).toBe(7);
    expect(xmasTier3?.totalDaysOff).toBe(16);
    expect(xmasTier3?.breakStartDate).toBe('2026-12-19');
    expect(xmasTier3?.breakEndDate).toBe('2027-01-03');
    expect(xmasTier3?.returnToWorkDate).toBe('2027-01-04');
    expect(xmasTier3?.datesToBook).toEqual([
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
      '2026-12-24',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
    ]);
  });

  it('bias: "long_christmas" recommends the Tier 3 Ultimate Christmas Shutdown even on a tighter allowance', () => {
    const plan = planOptimalHolidays({
      year: 2026,
      annualAllowance: 15,
      bias: 'long_christmas',
    });
    expect(plan.bias).toBe('long_christmas');
    const xmasTier3 = plan.bridges.find(b => b.label.includes('Christmas') && b.tier === 3);
    expect(xmasTier3?.recommended).toBe(true);
    expect(plan.recommendedLeaveDays).toBeLessThanOrEqual(15);
  });

  it('bias: "long_easter" recommends the 16-Day Easter Mega-Break', () => {
    const plan = planOptimalHolidays({
      year: 2026,
      annualAllowance: 15,
      bias: 'long_easter',
    });
    expect(plan.bias).toBe('long_easter');
    const easterTier3 = plan.bridges.find(b => b.label.includes('Easter') && b.tier === 3);
    expect(easterTier3).toBeDefined();
    expect(easterTier3?.workingDaysBooked).toBe(8);
    expect(easterTier3?.totalDaysOff).toBe(16);
    expect(easterTier3?.recommended).toBe(true);
  });

  it('bias: "summer_focus" prioritises May and August bridges when allowance is limited', () => {
    const plan = planOptimalHolidays({
      year: 2026,
      annualAllowance: 8,
      bias: 'summer_focus',
    });
    const recommended = plan.bridges.filter(b => b.recommended);
    expect(recommended.every(b => b.startDate.startsWith('2026-05-') || b.startDate.startsWith('2026-08-'))).toBe(true);
    expect(plan.recommendedLeaveDays).toBe(8);
  });
});

describe('formatUkDate & formatDatesToBookUk', () => {
  it('exposes labels for every OptimalLeaveBias', () => {
    for (const b of OPTIMAL_LEAVE_BIASES) {
      expect(OPTIMAL_LEAVE_BIAS_LABELS[b].label.length).toBeGreaterThan(0);
      expect(OPTIMAL_LEAVE_BIAS_LABELS[b].shortLabel.length).toBeGreaterThan(0);
    }
  });

  it('formats a single date in UK day-first order with optional weekday', () => {
    expect(formatUkDate('2027-01-04')).toBe('4 Jan 27');
    expect(formatUkDate('2027-01-04', true)).toBe('Mon 4 Jan 27');
    expect(formatUkDate('invalid')).toBe('');
  });

  it('collapses disjoint working-day runs into UK range segments', () => {
    expect(
      formatDatesToBookUk([
        '2026-12-21',
        '2026-12-22',
        '2026-12-23',
        '2026-12-24',
        '2026-12-29',
        '2026-12-30',
        '2026-12-31',
      ]),
    ).toBe('21 Dec - 24 Dec 26 + 29 Dec - 31 Dec 26');
    expect(formatDatesToBookUk([])).toBe('');
  });
});

describe('findBirthdayDayForHolidayRange & birthday-in-range deduplication', () => {
  it('deduplicates a 1-day birthday entry inside a 5-day holiday range in getBookedDaysForMonth', () => {
    const entries = [
      {
        id: 'h-may',
        startDate: '2026-05-11',
        endDate: '2026-05-15',
        occasion: 'May Week',
        count: 4,
        type: 'holiday' as const,
      },
      {
        id: 'b-may',
        startDate: '2026-05-13',
        endDate: '2026-05-13',
        occasion: 'Birthday Day Off (May Week)',
        count: 1,
        type: 'birthday' as const,
      },
    ];
    const booked = getBookedDaysForMonth(entries, 2026, 4, []);
    expect(booked).toHaveLength(5);
    expect(booked.filter(b => b.type === 'holiday').map(b => b.day)).toEqual([11, 12, 14, 15]);
    expect(booked.filter(b => b.type === 'birthday').map(b => b.day)).toEqual([13]);
  });

  it('finds the exact birthday inside a multi-day range for exact_or_nearest and within_week', () => {
    expect(
      findBirthdayDayForHolidayRange(
        '2026-05-11',
        '2026-05-15',
        2026,
        'exact_or_nearest',
        { month: 5, day: 13 },
        [],
      ),
    ).toBe('2026-05-13');

    // Birthday on Sunday 10 May 2026, trip is Mon 11 May - Fri 15 May -> closest matching working day is Mon 11 May
    expect(
      findBirthdayDayForHolidayRange(
        '2026-05-11',
        '2026-05-15',
        2026,
        'within_week',
        { month: 5, day: 10 },
        [],
      ),
    ).toBe('2026-05-11');
  });

  it('supports anytime rule and returns null for single-day or out-of-window ranges', () => {
    expect(
      findBirthdayDayForHolidayRange('2026-09-07', '2026-09-11', 2026, 'anytime', null, []),
    ).toBe('2026-09-07');

    // Single-day range returns null
    expect(
      findBirthdayDayForHolidayRange('2026-05-13', '2026-05-13', 2026, 'within_week', { month: 5, day: 13 }, []),
    ).toBeNull();

    // Out-of-window range returns null
    expect(
      findBirthdayDayForHolidayRange('2026-09-07', '2026-09-11', 2026, 'within_week', { month: 5, day: 13 }, []),
    ).toBeNull();
  });
});

describe('findHolidayCoveringDate', () => {
  const trip = {
    id: 'h-trip',
    startDate: '2026-05-28',
    endDate: '2026-06-03',
    occasion: 'Trip',
    count: 5,
    type: 'holiday' as const,
  };

  it('covers every date of the range inclusive, across a month boundary', () => {
    expect(findHolidayCoveringDate([trip], '2026-05-28')).toBe(trip);
    expect(findHolidayCoveringDate([trip], '2026-05-31')).toBe(trip);
    expect(findHolidayCoveringDate([trip], '2026-06-03')).toBe(trip);
  });

  it('does not cover the days either side of the range', () => {
    expect(findHolidayCoveringDate([trip], '2026-05-27')).toBeUndefined();
    expect(findHolidayCoveringDate([trip], '2026-06-04')).toBeUndefined();
  });

  it('treats an entry with no type as a holiday', () => {
    const { type: _type, ...untyped } = trip;
    expect(findHolidayCoveringDate([untyped], '2026-06-01')).toBe(untyped);
  });

  it('ignores sick and birthday entries', () => {
    const sick = { ...trip, id: 'sick', type: 'sick' as const };
    const birthday = { ...trip, id: 'bday', type: 'birthday' as const };
    expect(findHolidayCoveringDate([sick, birthday], '2026-06-01')).toBeUndefined();
  });

  it('skips the excluded entry and falls through to another that covers', () => {
    const other = { ...trip, id: 'h-other', startDate: '2026-06-01', endDate: '2026-06-05' };
    expect(findHolidayCoveringDate([trip], '2026-06-01', 'h-trip')).toBeUndefined();
    expect(findHolidayCoveringDate([trip, other], '2026-06-01', 'h-trip')).toBe(other);
  });

  it('covers its own date when it is a half day', () => {
    const half = {
      id: 'h-half',
      startDate: '2026-06-01',
      endDate: '2026-06-01',
      occasion: 'Appointment',
      count: 0.5,
      type: 'holiday' as const,
      halfDay: 'am' as const,
    };
    expect(findHolidayCoveringDate([half], '2026-06-01')).toBe(half);
  });

  it('returns nothing for a missing or malformed date or an empty list', () => {
    expect(findHolidayCoveringDate([trip], '')).toBeUndefined();
    expect(findHolidayCoveringDate([trip], 'not-a-date')).toBeUndefined();
    expect(findHolidayCoveringDate([], '2026-06-01')).toBeUndefined();
  });
});

describe('planOptimalHolidays with asOfDate remaining-year filtering', () => {
  it('excludes past bank holidays before asOfDate and emits remaining-year stretches', () => {
    const plan = planOptimalHolidays({
      year: 2026,
      annualAllowance: 25,
      asOfDate: '2026-10-25',
    });

    // No bridge before 2026-10-25 (Easter, Early May, Spring, Summer are all excluded)
    expect(plan.bridges.every(b => b.startDate >= '2026-10-25')).toBe(true);
    expect(plan.bridges.some(b => b.label.includes('Easter'))).toBe(false);
    expect(plan.bridges.some(b => b.label.includes('May'))).toBe(false);
    expect(plan.bridges.some(b => b.label.includes('Summer'))).toBe(false);

    // Christmas 2026 and remaining-year stretches (Long Weekend + 9-Day Week Break) are present
    expect(plan.bridges.some(b => b.label.includes('Christmas'))).toBe(true);
    expect(plan.bridges.some(b => b.clusterId === 'rem_long_weekend')).toBe(true);
    expect(plan.bridges.some(b => b.clusterId === 'rem_week_stretch')).toBe(true);
  });
});





describe('adjustHolidayCountForBirthday', () => {
  it.each([0.5, 1])('preserves a custom count through a %s-day round trip', birthdayCount => {
    const attached = adjustHolidayCountForBirthday(3.5, birthdayCount, true);
    expect(attached).toBe(3.5 - birthdayCount);
    expect(adjustHolidayCountForBirthday(attached!, birthdayCount, false)).toBe(3.5);
  });

  it('allows exact attachment and restoration from zero', () => {
    expect(adjustHolidayCountForBirthday(0.5, 0.5, true)).toBe(0);
    expect(adjustHolidayCountForBirthday(0, 0.5, false)).toBe(0.5);
    expect(adjustHolidayCountForBirthday(0, 1, false)).toBe(1);
  });

  it.each([0, 0.5])('rejects insufficient count %s rather than clamping', count => {
    expect(adjustHolidayCountForBirthday(count, 1, true)).toBeNull();
  });

  it.each([-1, NaN, Infinity, -Infinity])('rejects invalid existing count %s in both directions', count => {
    expect(adjustHolidayCountForBirthday(count, 1, true)).toBeNull();
    expect(adjustHolidayCountForBirthday(count, 1, false)).toBeNull();
  });

  it.each([0, -0.5, 0.25, 2, NaN, Infinity])('rejects invalid birthday count %s', birthdayCount => {
    expect(adjustHolidayCountForBirthday(3.5, birthdayCount, true)).toBeNull();
    expect(adjustHolidayCountForBirthday(3.5, birthdayCount, false)).toBeNull();
  });
});

describe('expectedLeaveCount', () => {
  const plain = { halfDay: false, useBirthday: false, birthdayCount: 1 };

  it('charges the working days of a plain booking', () => {
    expect(expectedLeaveCount({ ...plain, workingDays: 7 })).toBe(7);
  });

  it.each([
    { workingDays: 7, useBirthday: false },
    { workingDays: 7, useBirthday: true },
    { workingDays: 1, useBirthday: true },
    { workingDays: 0, useBirthday: false },
  ])('charges half a day for a half day regardless of %j', ({ workingDays, useBirthday }) => {
    expect(expectedLeaveCount({ workingDays, halfDay: true, useBirthday, birthdayCount: 1 })).toBe(0.5);
  });

  it('takes a Birthday Day Off from the working days', () => {
    expect(expectedLeaveCount({ workingDays: 7, halfDay: false, useBirthday: true, birthdayCount: 1 })).toBe(6);
  });

  it('takes a half-day Birthday Day Off from the working days', () => {
    expect(expectedLeaveCount({ workingDays: 7, halfDay: false, useBirthday: true, birthdayCount: 0.5 })).toBe(6.5);
  });

  it('never goes below 0 once a birthday is taken off', () => {
    expect(expectedLeaveCount({ workingDays: 1, halfDay: false, useBirthday: true, birthdayCount: 1 })).toBe(0);
    expect(expectedLeaveCount({ workingDays: 0, halfDay: false, useBirthday: true, birthdayCount: 1 })).toBe(0);
    expect(expectedLeaveCount({ workingDays: 0, halfDay: false, useBirthday: true, birthdayCount: 0.5 })).toBe(0);
  });

  it('ignores birthdayCount when no birthday is used', () => {
    expect(expectedLeaveCount({ workingDays: 7, halfDay: false, useBirthday: false, birthdayCount: 1 })).toBe(7);
    expect(expectedLeaveCount({ workingDays: 7, halfDay: false, useBirthday: false, birthdayCount: 0.5 })).toBe(7);
  });
});

describe('removeHolidayWithBirthdayRestoration', () => {
  const host: UserHoliday = {
    id: 'trip', startDate: '2026-05-28', endDate: '2026-06-03',
    occasion: 'Custom week', count: 3.5, type: 'holiday',
  };
  const birthday: UserHoliday = {
    id: 'birthday', startDate: '2026-06-01', endDate: '2026-06-01',
    occasion: 'Birthday', count: 1, type: 'birthday',
  };

  it.each([0.5, 1])('restores a %s-day birthday without recounting a custom week', count => {
    expect(removeHolidayWithBirthdayRestoration([host, { ...birthday, count }], birthday.id))
      .toEqual([{ ...host, count: 3.5 + count }]);
  });

  it('restores a cross-year host by stored calendar date', () => {
    const crossYear = { ...host, startDate: '2026-12-28', endDate: '2027-01-03' };
    const newYear = { ...birthday, startDate: '2027-01-01', endDate: '2027-01-01' };
    expect(removeHolidayWithBirthdayRestoration([crossYear, newYear], birthday.id))
      .toEqual([{ ...crossYear, count: 4.5 }]);
  });

  it('restores only the first regular host and never sick or birthday entries', () => {
    const sick: UserHoliday = { ...host, id: 'sick', type: 'sick' };
    const otherBirthday: UserHoliday = { ...host, id: 'other-birthday', type: 'birthday' };
    const second = { ...host, id: 'second' };
    expect(removeHolidayWithBirthdayRestoration([sick, otherBirthday, host, second, birthday], birthday.id))
      .toEqual([sick, otherBirthday, { ...host, count: 4.5 }, second]);
    expect(removeHolidayWithBirthdayRestoration([sick, otherBirthday, birthday], birthday.id))
      .toEqual([sick, otherBirthday]);
  });

  it('removes a standalone birthday and handles empty input', () => {
    expect(removeHolidayWithBirthdayRestoration([birthday], birthday.id)).toEqual([]);
    expect(removeHolidayWithBirthdayRestoration([], birthday.id)).toEqual([]);
  });

  it.each(['holiday', 'sick'] as const)('removes a %s without changing other counts', type => {
    const target = { ...host, type };
    expect(removeHolidayWithBirthdayRestoration([target, birthday], target.id)).toEqual([birthday]);
  });

  it('leaves all values unchanged for a nonexistent id', () => {
    expect(removeHolidayWithBirthdayRestoration([host, birthday], 'missing')).toEqual([host, birthday]);
  });

  it.each([0, -1, 2, NaN, Infinity])('does not restore invalid birthday count %s', count => {
    expect(removeHolidayWithBirthdayRestoration([host, { ...birthday, count }], birthday.id)).toEqual([host]);
  });

  it.each([-1, NaN, Infinity])('does not alter invalid host count %s', count => {
    const invalidHost = { ...host, count };
    expect(removeHolidayWithBirthdayRestoration([invalidHost, birthday], birthday.id)).toEqual([invalidHost]);
  });

  it('restores a zero-count host and leaves frozen inputs untouched', () => {
    const zeroHost = Object.freeze({ ...host, count: 0 });
    const frozenBirthday = Object.freeze({ ...birthday });
    const holidays = [zeroHost, frozenBirthday];
    Object.freeze(holidays);
    expect(removeHolidayWithBirthdayRestoration(holidays, birthday.id)).toEqual([{ ...host, count: 1 }]);
    expect(holidays).toEqual([{ ...host, count: 0 }, birthday]);
  });
});

describe('birthday host counts and overlapping leave', () => {
  const host = { id: 'host', startDate: '2026-06-08', endDate: '2026-06-12', occasion: 'Trip', count: 3.5 };
  const birthday = { id: 'birthday', startDate: '2026-06-10', endDate: '2026-06-10', occasion: 'Birthday', count: 1, type: 'birthday' as const };

  it('preserves a custom host count when attaching and detaching a full birthday', () => {
    expect(adjustHolidayCountForBirthday(host.count, birthday.count, true)).toBe(2.5);
    expect(adjustHolidayCountForBirthday(host.count, birthday.count, false)).toBe(4.5);
  });

  it('adjusts by only half a day for a half birthday and rejects a negative host count', () => {
    expect(adjustHolidayCountForBirthday(host.count, 0.5, true)).toBe(3);
    expect(adjustHolidayCountForBirthday(host.count, 0.5, false)).toBe(4);
    expect(adjustHolidayCountForBirthday(-1, birthday.count, true)).toBeNull();
  });

  it('returns the full or half birthday fraction when deleting an attached entry', () => {
    expect(removeHolidayWithBirthdayRestoration([host, birthday], birthday.id)).toEqual([{ ...host, count: 4.5 }]);
    expect(removeHolidayWithBirthdayRestoration([host, { ...birthday, count: 0.5, halfDay: 'pm' }], birthday.id)).toEqual([{ ...host, count: 4 }]);
  });

  it('handles empty input, a standalone birthday and deletion of the host', () => {
    expect(removeHolidayWithBirthdayRestoration([], 'missing')).toEqual([]);
    expect(removeHolidayWithBirthdayRestoration([birthday], birthday.id)).toEqual([]);
    expect(removeHolidayWithBirthdayRestoration([host, birthday], host.id)).toEqual([birthday]);
    expect(removeHolidayWithBirthdayRestoration([host], 'missing')).toEqual([host]);
  });

  it('does not restore a deleted half birthday to the opposite half holiday', () => {
    const morning = { ...host, startDate: birthday.startDate, endDate: birthday.endDate, halfDay: 'am' as const, count: 0.5 };
    expect(removeHolidayWithBirthdayRestoration([morning, { ...birthday, count: 0.5, halfDay: 'pm' }], birthday.id)).toEqual([morning]);
  });

  it('prevents sick and birthday overlaps symmetrically while allowing opposite halves', () => {
    const sick = { ...birthday, id: 'sick', type: 'sick' as const };
    expect(hasBirthdaySickOverlap([], birthday)).toBe(false);
    expect(hasBirthdaySickOverlap([sick], birthday)).toBe(true);
    expect(hasBirthdaySickOverlap([birthday], sick)).toBe(true);
    expect(hasBirthdaySickOverlap([sick], birthday, sick.id)).toBe(false);
    expect(hasBirthdaySickOverlap([{ ...sick, halfDay: 'am' }], { ...birthday, halfDay: 'pm' })).toBe(false);
    expect(hasBirthdaySickOverlap([{ ...sick, halfDay: 'am' }], { ...birthday, halfDay: 'am' })).toBe(true);
    expect(hasBirthdaySickOverlap([sick], { ...birthday, startDate: '2026-07-10', endDate: '2026-07-10' })).toBe(false);
  });

  it('deduplicates legacy full sick and birthday days without changing sick rows', () => {
    const sick = { ...birthday, id: 'sick', type: 'sick' as const };
    expect(getBookedDaysForMonth([sick, birthday], 2026, 5, [])).toEqual([
      { day: 10, occasion: 'Birthday', type: 'birthday', fraction: 1 },
    ]);
    expect(sick.count).toBe(1);
  });

  it('keeps the remaining half of full sick or holiday days beside a half birthday', () => {
    for (const type of ['holiday', 'sick'] as const) {
      const other = { ...birthday, id: 'other', occasion: 'Other', type };
      const booked = getBookedDaysForMonth([other, { ...birthday, halfDay: 'am' }], 2026, 5, []);
      expect(booked).toContainEqual({ day: 10, occasion: 'Other', type, fraction: 0.5, halfDay: 'pm' });
      expect(booked.reduce((sum, day) => sum + day.fraction, 0)).toBe(1);
      expect(getBookedDaysForMonth([{ ...other, halfDay: 'am' }, { ...birthday, halfDay: 'am' }], 2026, 5, [])).toHaveLength(1);
      expect(getBookedDaysForMonth([{ ...other, halfDay: 'pm' }, { ...birthday, halfDay: 'am' }], 2026, 5, [])).toHaveLength(2);
    }
  });
});

describe('remaining birthday recommendations', () => {
  const options = { year: 2026, annualAllowance: 0, birthdayLeaveEnabled: true, birthdayLeaveRule: 'exact_or_nearest' as const, birthday: { month: 5, day: 6 } };

  it('recommends a standalone birthday when its bridge exceeds zero or negative allowance', () => {
    for (const annualAllowance of [0, -1]) {
      const plan = planOptimalHolidays({ ...options, annualAllowance });
      const selected = plan.bridges.filter(bridge => bridge.recommended);
      expect(selected).toHaveLength(1);
      expect(selected[0].birthdayDayDate).toBe('2026-05-06');
      expect(selected[0].leaveDaysRequired).toBe(0);
      expect(plan.recommendedUsesBirthday).toBe(true);
      expect(plan.recommendedLeaveDays).toBe(0);
    }
  });

  it('uses the birthday once when an affordable bridge includes it', () => {
    const plan = planOptimalHolidays({ ...options, annualAllowance: 25 });
    expect(plan.bridges.filter(bridge => bridge.recommended && bridge.usesBirthdayDay)).toHaveLength(1);
    expect(plan.bridges.find(bridge => bridge.label === 'Birthday Day Off Break')).toBeUndefined();
  });

  it('spends a day no bridge can use on lengthening a break already booked', () => {
    const plan = planOptimalHolidays({
      year: 2026,
      annualAllowance: 25,
      asOfDate: '2026-11-19',
      existingHolidays: [
        { id: 'twixmas', startDate: '2026-12-29', endDate: '2026-12-31', occasion: 'Christmas', count: 24, type: 'holiday' },
      ],
    });
    const extension = plan.bridges.find(bridge => bridge.id.startsWith('extend_break_'));
    expect(extension).toBeDefined();
    expect(extension?.recommended).toBe(true);
    expect(extension?.datesToBook).toEqual(['2026-12-24']);
    expect(extension?.breakStartDate).toBe('2026-12-24');
    expect(extension?.breakEndDate).toBe('2027-01-03');
    expect(extension?.totalDaysOff).toBe(11);
    expect(extension?.label).toContain('Christmas');
    expect(plan.remainingAllowanceAfterPlan).toBe(0);
  });

  it('extends a bank holiday break when nothing is booked to extend', () => {
    const plan = planOptimalHolidays({
      year: 2026,
      annualAllowance: 1,
      asOfDate: '2026-12-31',
    });
    const extension = plan.bridges.find(bridge => bridge.id.startsWith('extend_break_'));
    expect(extension?.datesToBook).toEqual(['2026-12-31']);
    expect(extension?.breakEndDate).toBe('2027-01-03');
    expect(plan.remainingAllowanceAfterPlan).toBe(0);
  });

  it('excludes sick days from dates to book without consuming annual allowance', () => {
    const plan = planOptimalHolidays({ year: 2026, annualAllowance: 4, existingHolidays: [
      { id: 'sick', startDate: '2026-05-05', endDate: '2026-05-05', occasion: 'Sick', count: 10, type: 'sick' },
    ] });
    expect(plan.bridges.every(bridge => !bridge.datesToBook.includes('2026-05-05'))).toBe(true);
    expect(plan.recommendedLeaveDays).toBeGreaterThan(0);
    expect(plan.recommendedLeaveDays + plan.remainingAllowanceAfterPlan).toBe(4);
  });

  it('never counts a sick day inside a suggested holiday break', () => {
    const sickDate = '2026-05-05';
    const plan = planOptimalHolidays({ ...options, annualAllowance: 25, existingHolidays: [
      { id: 'sick', startDate: sickDate, endDate: sickDate, occasion: 'Sick', count: 1, type: 'sick' },
    ] });
    expect(plan.bridges.length).toBeGreaterThan(0);
    expect(plan.bridges.every(bridge => sickDate < bridge.breakStartDate || sickDate > bridge.breakEndDate)).toBe(true);
  });

  it('does not extend a standalone birthday through adjacent sick leave', () => {
    const plan = planOptimalHolidays({ ...options, existingHolidays: [
      { id: 'sick', startDate: '2026-05-05', endDate: '2026-05-05', occasion: 'Sick', count: 1, type: 'sick' },
    ] });
    const birthday = plan.bridges.find(bridge => bridge.recommended && bridge.usesBirthdayDay);
    expect(birthday?.breakStartDate).toBe('2026-05-06');
    expect(birthday?.totalDaysOff).toBe(1);
  });

  it('does not suggest an already booked sick or holiday birthday date', () => {
    for (const type of ['sick', 'holiday', 'birthday'] as const) {
      const plan = planOptimalHolidays({ ...options, existingHolidays: [
        { id: 'booked', startDate: '2026-05-06', endDate: '2026-05-06', occasion: 'Booked', count: 1, type },
      ] });
      expect(plan.recommendedUsesBirthday).toBe(false);
    }
  });

  it('allows a floating birthday without a configured birth date and with no allowance', () => {
    const plan = planOptimalHolidays({ ...options, birthdayLeaveRule: 'anytime', birthday: null, asOfDate: '2026-12-31' });
    expect(plan.bridges.find(bridge => bridge.recommended)?.birthdayDayDate).toBe('2026-12-31');
  });

  it('respects the as-of date and does not move a birthday past its eligible window', () => {
    expect(planOptimalHolidays({ ...options, asOfDate: '2026-05-06' }).recommendedUsesBirthday).toBe(true);
    expect(planOptimalHolidays({ ...options, asOfDate: '2026-05-07' }).recommendedUsesBirthday).toBe(false);
    expect(planOptimalHolidays({ ...options, asOfDate: '2026-06-01' }).recommendedUsesBirthday).toBe(false);
  });

  it('keeps year-end birthday booking in the leave year while its break spans New Year', () => {
    const plan = planOptimalHolidays({ ...options, birthday: { month: 12, day: 31 }, asOfDate: '2026-12-31' });
    const birthday = plan.bridges.find(bridge => bridge.recommended);
    expect(birthday?.birthdayDayDate).toBe('2026-12-31');
    expect(birthday?.breakEndDate).toBe('2027-01-03');
  });
});

describe('planOptimalHolidays preferences and exact solver', () => {
  it('generates 1-day Friday long-weekend bridges before Monday bank holidays', () => {
    const plan = planOptimalHolidays({ year: 2026, annualAllowance: 2 });
    const oneDayMay = plan.bridges.find(b => b.startDate === '2026-05-01' && b.endDate === '2026-05-01');
    expect(oneDayMay).toBeDefined();
    expect(oneDayMay?.totalDaysOff).toBe(4);
    expect(oneDayMay?.efficiency).toBe(4);
    // With only 2 days left, exact solver picks two 1-day bridges (8 days off) instead of 0
    expect(plan.recommendedLeaveDays).toBe(2);
    expect(plan.recommendedTotalDaysOff).toBeGreaterThanOrEqual(8);
  });

  it('holds back reserveDays and reports reservedDays', () => {
    const plan = planOptimalHolidays({
      year: 2026,
      annualAllowance: 15,
      reserveDays: 5,
    });
    expect(plan.reservedDays).toBe(5);
    expect(plan.recommendedLeaveDays).toBeLessThanOrEqual(10);
    expect(plan.remainingAllowanceAfterPlan).toBeGreaterThanOrEqual(5);

    const clamped = planOptimalHolidays({
      year: 2026,
      annualAllowance: 3,
      reserveDays: 10,
    });
    expect(clamped.reservedDays).toBe(3);
    expect(clamped.recommendedLeaveDays).toBe(0);
    expect(clamped.remainingAllowanceAfterPlan).toBe(3);
  });

  it('respects extendBookedHolidays: false when an Easter block is already booked', () => {
    const easterBooked = [
      {
        id: 'easter-2027',
        startDate: '2027-03-22',
        endDate: '2027-04-02',
        occasion: 'Easter Trip',
        count: 9,
        type: 'holiday' as const,
      },
    ];
    const noExtend = planOptimalHolidays({
      year: 2027,
      annualAllowance: 25,
      existingHolidays: easterBooked,
      extendBookedHolidays: false,
    });
    const recommended = noExtend.bridges.filter(b => b.recommended);
    // None of the recommended bridges should overlap or touch the booked Easter range (2027-03-22..2027-04-02)
    expect(
      recommended.every(b => b.breakEndDate < '2027-03-22' || b.breakStartDate > '2027-04-02'),
    ).toBe(true);
  });

  it('bridges an existing mid-week booked holiday to the weekend when extendBookedHolidays is true', () => {
    const plan = planOptimalHolidays({
      year: 2026,
      annualAllowance: 6,
      existingHolidays: [
        {
          id: 'july-trip',
          startDate: '2026-07-15',
          endDate: '2026-07-17',
          occasion: 'July Trip',
          count: 3,
          type: 'holiday',
        },
      ],
      extendBookedHolidays: true,
    });
    const bookedBridge = plan.bridges.find(
      b => b.startDate === '2026-07-13' && b.endDate === '2026-07-14',
    );
    expect(bookedBridge).toBeDefined();
    expect(bookedBridge?.totalDaysOff).toBe(9);
  });

  it('honours avoidMonths and preferredMonths', () => {
    const avoided = planOptimalHolidays({
      year: 2026,
      annualAllowance: 20,
      avoidMonths: [12],
    });
    const recAvoided = avoided.bridges.filter(b => b.recommended);
    expect(recAvoided.every(b => b.datesToBook.every(d => !d.startsWith('2026-12-')))).toBe(true);

    const preferred = planOptimalHolidays({
      year: 2026,
      annualAllowance: 5,
      preferredMonths: [8],
    });
    const recPref = preferred.bridges.filter(b => b.recommended);
    expect(recPref.some(b => b.datesToBook.some(d => d.startsWith('2026-08-')))).toBe(true);
  });

  it('honours minBreakDays and maxBreakDays', () => {
    const minOnly = planOptimalHolidays({
      year: 2026,
      annualAllowance: 10,
      minBreakDays: 9,
    });
    expect(minOnly.bridges.filter(b => b.recommended).every(b => b.totalDaysOff >= 9)).toBe(true);

    const maxOnly = planOptimalHolidays({
      year: 2026,
      annualAllowance: 15,
      maxBreakDays: 9,
    });
    expect(maxOnly.bridges.filter(b => b.recommended).every(b => b.totalDaysOff <= 9)).toBe(true);
  });

  it('shifts trip distribution between long_breaks and short_breaks styles', () => {
    const longPlan = planOptimalHolidays({
      year: 2026,
      annualAllowance: 14,
      breakStyle: 'long_breaks',
    });
    const shortPlan = planOptimalHolidays({
      year: 2026,
      annualAllowance: 14,
      breakStyle: 'short_breaks',
    });
    const longRec = longPlan.bridges.filter(b => b.recommended);
    const shortRec = shortPlan.bridges.filter(b => b.recommended);
    const maxLong = Math.max(...longRec.map(b => b.totalDaysOff));
    const maxShort = Math.max(...shortRec.map(b => b.totalDaysOff));
    expect(maxLong).toBeGreaterThanOrEqual(maxShort);
    expect(shortRec.length).toBeGreaterThanOrEqual(longRec.length);
  });
});

describe('leave policy: cross-year bridges, carry-over, buy leave, and tax/NHS leave years', () => {
  it('computes calendar and UK tax/NHS leave-year bounds and date attribution', () => {
    const cal = getLeaveYearBounds(2030, 1);
    expect(cal.startIso).toBe('2030-01-01');
    expect(cal.endIso).toBe('2030-12-31');
    expect(cal.label).toBe('2030');
    expect(cal.months).toHaveLength(12);

    const nhs = getLeaveYearBounds(2030, 4);
    expect(nhs.startIso).toBe('2030-04-01');
    expect(nhs.endIso).toBe('2031-03-31');
    expect(nhs.label).toBe('2030/31');
    expect(nhs.months[0]).toEqual({ year: 2030, month: 4 });
    expect(nhs.months[11]).toEqual({ year: 2031, month: 3 });

    expect(leaveYearOfDate('2030-03-31', 4)).toBe(2029);
    expect(leaveYearOfDate('2030-04-01', 4)).toBe(2030);
    expect(getCarryOverExpiryIso(2030, 1, 3)).toBe('2030-03-31');
    expect(getCarryOverExpiryIso(2030, 4, 6)).toBe('2030-06-30');
    expect(getCarryOverExpiryIso(2030, 4, 2)).toBe('2031-02-28');
  });

  it('splits a cross-year booking cleanly across leave-year boundaries', () => {
    const bh = new Set(['2030-12-25', '2030-12-26', '2031-01-01']);
    const hol: UserHoliday = {
      id: 'xyear',
      startDate: '2030-12-30',
      endDate: '2031-01-03',
      occasion: 'New Year',
      count: 4,
      type: 'holiday',
    };
    expect(countHolidayDaysInBounds(hol, '2030-01-01', '2030-12-31', bh)).toBe(2);
    expect(countHolidayDaysInBounds(hol, '2031-01-01', '2031-12-31', bh)).toBe(2);
  });

  it('generates and recommends cross-year Christmas/New Year 2030->2031 bridge using Jan 2-3 from 2031', () => {
    const plan = planOptimalHolidays({
      year: 2030,
      annualAllowance: 25,
      optimizeFor: 'best_value',
      policy: { maxCarryOverDays: 5 },
    });
    const crossYear = plan.bridges.find(
      b => b.recommended && b.label.includes('Christmas') && (b.nextYearLeaveDays ?? 0) > 0,
    );
    expect(crossYear).toBeDefined();
    expect(crossYear!.leaveDaysRequired).toBe(5);
    expect(crossYear!.nextYearLeaveDays).toBe(2);
    expect(crossYear!.datesToBookNextYear).toEqual(['2031-01-02', '2031-01-03']);
    expect(crossYear!.breakStartDate).toBe('2030-12-21');
    expect(crossYear!.breakEndDate).toBe('2031-01-05');
    expect(crossYear!.totalDaysOff).toBe(16);
    expect(crossYear!.returnToWorkDate).toBe('2031-01-06');
  });

  it('keeps spare days to carry over instead of spending them on 1x padding when maxCarryOverDays > 0', () => {
    const noCarry = planOptimalHolidays({
      year: 2030,
      annualAllowance: 32,
      policy: { maxCarryOverDays: 0 },
    });
    const withCarry = planOptimalHolidays({
      year: 2030,
      annualAllowance: 32,
      policy: { maxCarryOverDays: 5 },
    });
    expect(noCarry.recommendedCarryOverDays).toBe(0);
    expect(withCarry.recommendedCarryOverDays).toBeGreaterThan(0);
    expect(withCarry.recommendedCarryOverDays).toBeLessThanOrEqual(5);
    expect(withCarry.recommendedLeaveDays).toBeLessThan(noCarry.recommendedLeaveDays);
  });

  it('tracks carry-over expiry risk when carried-in days are not booked before expiry month', () => {
    const atRisk = planOptimalHolidays({
      year: 2030,
      annualAllowance: 25,
      carriedInDays: 5,
      policy: { maxCarryOverDays: 5, carryOverExpiryMonth: 2 },
    });
    expect(atRisk.carriedInDays).toBe(5);
    expect(atRisk.carryOverExpiryIso).toBe('2030-02-28');
    // Planner uses Jan 2-4 (3 days) before expiry, leaving 2 carried-in days still at risk
    expect(atRisk.carryOverAtRiskDays).toBeGreaterThan(0);

    const safe = planOptimalHolidays({
      year: 2030,
      annualAllowance: 25,
      carriedInDays: 5,
      policy: { maxCarryOverDays: 5, carryOverExpiryMonth: 2 },
      existingHolidays: [
        { id: 'feb', startDate: '2030-02-11', endDate: '2030-02-15', occasion: 'Winter break', count: 5, type: 'holiday' },
      ],
    });
    expect(safe.carryOverAtRiskDays).toBe(0);
  });

  it('recommends buying extra days with net cost and enrolment window when it unlocks >=2x breaks', () => {
    const plan = planOptimalHolidays({
      year: 2026,
      annualAllowance: 10,
      policy: {
        canBuyLeave: true,
        maxBuyDays: 5,
        buyLeaveWindow: 'window',
        buyLeaveWindowMonth: 11,
        buyLeaveSalarySacrifice: true,
      },
      buyLeaveCost: {
        grossPerDay: 200,
        netCostForDays: (days) => days * 116,
      },
    });
    expect(plan.buyRecommendation).not.toBeNull();
    expect(plan.buyRecommendation!.daysToBuy).toBeGreaterThanOrEqual(1);
    expect(plan.buyRecommendation!.daysToBuy).toBeLessThanOrEqual(5);
    expect(plan.buyRecommendation!.marginalEfficiency).toBeGreaterThanOrEqual(2);
    expect(plan.buyRecommendation!.grossCost).toBe(plan.buyRecommendation!.daysToBuy * 200);
    expect(plan.buyRecommendation!.netCost).toBe(plan.buyRecommendation!.daysToBuy * 116);
    expect(plan.buyRecommendation!.windowOpen).toBe(true);
    expect(plan.buyRecommendation!.windowNote).toContain('November');

    const closed = isBuyLeaveWindowOpen('2026-12-05', 2026, normalizeLeavePolicy({
      canBuyLeave: true,
      maxBuyDays: 5,
      buyLeaveWindow: 'window',
      buyLeaveWindowMonth: 11,
    }));
    expect(closed.open).toBe(false);
    expect(closed.windowNote).toContain('closed');
  });

  it('plans an April-March (UK tax / NHS) leave year with Dec 2030 + Jan 2031 inside the same leave year', () => {
    const plan = planOptimalHolidays({
      year: 2030,
      annualAllowance: 25,
      policy: { leaveYearStartMonth: 4 },
    });
    expect(plan.leaveYearStartIso).toBe('2030-04-01');
    expect(plan.leaveYearEndIso).toBe('2031-03-31');
    expect(plan.leaveYearLabel).toBe('2030/31');
    // Dec 2030 + Jan 2-3 2031 are both inside 2030/31, so no next-year borrowing is needed
    const xmasNewYear = plan.bridges.find(
      b => b.label.includes('Christmas') && b.datesToBook.includes('2031-01-02'),
    );
    expect(xmasNewYear).toBeDefined();
    expect(xmasNewYear!.nextYearLeaveDays).toBeUndefined();
  });

  it('suggestBetterNearbyDates finds a better shift within ±7 days for the India 2027 Easter trip without jumping to May', () => {
    // 2027-03-30..2027-04-09 (9 leave days -> 17 days off, 1.9x)
    const tip = suggestBetterNearbyDates({
      startDate: '2027-03-30',
      endDate: '2027-04-09',
    });
    expect(tip).not.toBeNull();
    expect(Math.abs(tip!.shiftDays)).toBeLessThanOrEqual(7);
    expect(tip!.efficiency).toBeGreaterThan(17 / 9);
    // Must stay in March/April, never jump weeks away to May
    expect(tip!.startDate.startsWith('2027-03-')).toBe(true);
  });

  it('suggestBetterNearbyDates returns null when dates are already optimal within ±7 days', () => {
    // 2027-05-04..2027-05-07 (4 leave days around Early May BH -> 9 days off, 2.25x)
    const tip = suggestBetterNearbyDates({
      startDate: '2027-05-04',
      endDate: '2027-05-07',
    });
    expect(tip).toBeNull();
  });

  it('optimizeFor: "best_value" picks the 3.3x Christmas bridge first while "max_days" picks the longer shutdown', () => {
    const bestValue = planOptimalHolidays({
      year: 2026,
      annualAllowance: 25,
      optimizeFor: 'best_value',
    });
    const maxDays = planOptimalHolidays({
      year: 2026,
      annualAllowance: 25,
      optimizeFor: 'max_days',
    });
    const bvXmas = bestValue.bridges.find(b => b.recommended && b.label.includes('Christmas'));
    const mdXmas = maxDays.bridges.find(b => b.recommended && b.label.includes('Christmas'));
    expect(bvXmas).toBeDefined();
    expect(mdXmas).toBeDefined();
    expect(bvXmas!.efficiency).toBeGreaterThan(mdXmas!.efficiency);
    expect(bvXmas!.leaveDaysRequired).toBeLessThan(mdXmas!.leaveDaysRequired);
  });
});
