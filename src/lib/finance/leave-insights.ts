/**
 * Leave insights for one year: the breaks actually booked, how efficient they
 * were, what a perfect plan of the same size would have done, and what the rest
 * of the allowance can still add.
 *
 * Pure; same conventions as the leave tracker and `planOptimalHolidays`. A
 * booking's year is the year of its start date; sick and birthday leave never
 * count against the allowance. Dates are calendar days handled in UTC.
 */

import { calendarParts, isoOfEpochDay } from './dates';
import { computeUkBankHolidaysForYear, resolveBankHolidaysForYear, type UkHolidayRegion } from './holiday-bank';
import {
  calendarDays,
  countHolidayDaysInBounds,
  getLeaveYearBounds,
  HALF_DAY,
  isHalfDay,
  leaveYearOfDate,
  normalizeLeavePolicy,
  utcMidnight,
  type BirthdayDate,
  type BirthdayLeaveRule,
  type LeavePolicy,
  type UserHoliday,
} from './holiday-core';
import { planOptimalHolidays } from './holiday-planner';

export interface LeaveBreak {
  startDate: string;
  endDate: string;
  leaveDays: number;
  daysOff: number;
  efficiency: number;
  occasions: string[];
  usesBirthday: boolean;
  status: 'taken' | 'in-progress' | 'upcoming';
}

export type LeaveIssue =
  | { kind: 'duplicate'; ids: string[]; occasions: string[]; days: number }
  | { kind: 'invalid-range'; ids: string[]; occasions: string[]; count: number }
  | { kind: 'overbooked'; over: number };

export interface LeavePlanSummary {
  leaveDays: number;
  /** Leave days the planner was given (floored allowance, plus the birthday day if enabled). */
  budget: number;
  daysOff: number;
  efficiency: number | null;
  breaks: { label: string; startDate: string; endDate: string; leaveDays: number; daysOff: number; usesBirthday: boolean }[];
}

export interface LeaveYearInsight {
  year: number;
  allowance: number;
  allowanceUsed: number;
  remaining: number;
  sickDays: number;
  breaks: LeaveBreak[];
  leaveDays: number;
  daysOff: number;
  efficiency: number | null;
  best: LeavePlanSummary | null;
  projected: (LeavePlanSummary & { totalLeaveDays: number; totalDaysOff: number }) | null;
  issues: LeaveIssue[];
}

export interface LeaveInsightOptions {
  year: number;
  asOf: string;
  allowance: number;
  holidays: readonly UserHoliday[];
  region?: UkHolidayRegion;
  bankHolidays?: string[];
  bankHolidaysMap?: Record<string, string>;
  /** Fetched bank holidays for any years; each of year-1..year+1 uses its own, else computed. */
  fetchedBankHolidays?: string[];
  fetchedBankHolidaysMap?: Record<string, string>;
  birthdayLeaveEnabled?: boolean;
  birthdayLeaveRule?: BirthdayLeaveRule;
  birthday?: BirthdayDate | null;
  policy?: Partial<LeavePolicy>;
  carriedInDays?: number;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;
const num = (n: number): number => (Number.isFinite(n) ? n : 0);
const yearOf = (iso: string): number | undefined => calendarParts(iso)?.year;
const typeOf = (h: UserHoliday) => h.type ?? 'holiday';

/** An unparseable or inverted range is invalid. */
const isValid = (h: UserHoliday): boolean => {
  const s = calendarParts(h.startDate);
  const e = calendarParts(h.endDate);
  return !!s && !!e && e.epoch >= s.epoch;
};

export function leaveInsightYears(holidays: readonly UserHoliday[], asOf: string): number[] {
  const asOfYear = yearOf(asOf);
  const years = new Set<number>();
  if (asOfYear !== undefined) {
    years.add(asOfYear);
    years.add(asOfYear + 1);
  }
  for (const h of holidays) {
    const y = yearOf(h.startDate);
    if (y !== undefined && isValid(h) && typeOf(h) !== 'sick') years.add(y);
  }
  return [...years].sort((a, b) => b - a);
}

export function summarizeLeaveYear(options: LeaveInsightOptions): LeaveYearInsight {
  const { year, asOf, allowance, region } = options;
  const policy = normalizeLeavePolicy(options.policy);
  const bounds = getLeaveYearBounds(year, policy.leaveYearStartMonth);
  const { startIso: yearStartIso, endIso: yearEndIso, endYear } = bounds;
  const asOfLeaveYear = leaveYearOfDate(asOf, policy.leaveYearStartMonth) ?? year;
  const rawCarriedIn = Number.isFinite(options.carriedInDays) ? Math.max(0, options.carriedInDays!) : 0;
  const carriedInDays = policy.maxCarryOverDays > 0 ? Math.min(rawCarriedIn, policy.maxCarryOverDays) : 0;
  const effectiveAllowance = allowance + carriedInDays;

  const valid = options.holidays.filter(isValid);
  const issues: LeaveIssue[] = [];

  // Each year prefers fetched dates; the legacy bankHolidays override applies to `year` only.
  const resolveYear = (y: number) =>
    y === year && options.bankHolidays
      ? resolveBankHolidaysForYear(y, region, options.bankHolidays, options.bankHolidaysMap)
      : resolveBankHolidaysForYear(y, region, options.fetchedBankHolidays, options.fetchedBankHolidaysMap);
  const bhYears = [...new Set([year - 1, year, endYear, endYear + 1])];
  const bh = new Set<string>(bhYears.flatMap(y => resolveYear(y).dates));
  const lo = `${year - 1}-01-01`;
  const hi = `${endYear + 1}-12-31`;

  const inYear = valid.filter(h => h.startDate >= yearStartIso && h.startDate <= yearEndIso);
  // Attribute working days across leave-year boundaries cleanly; inverted ranges stay in allowanceUsed.
  const allowanceUsed = options.holidays
    .filter(h => typeOf(h) === 'holiday')
    .reduce((sum, h) => {
      if (!isValid(h)) {
        return h.startDate >= yearStartIso && h.startDate <= yearEndIso ? sum + num(h.count) : sum;
      }
      return sum + countHolidayDaysInBounds(h, yearStartIso, yearEndIso, bh);
    }, 0);
  const sickDays = inYear.filter(h => typeOf(h) === 'sick').reduce((sum, h) => sum + num(h.count), 0);
  const isWeekend = (iso: string): boolean => {
    const wd = utcMidnight(iso).getUTCDay();
    return wd === 0 || wd === 6;
  };
  const isWorking = (iso: string): boolean => !isWeekend(iso) && !bh.has(iso);
  /** Booked working days of one booking, clamped to the window the bank holidays cover. */
  const workingDaysOf = (h: UserHoliday): string[] => {
    const days: string[] = [];
    const start = h.startDate < lo ? lo : h.startDate;
    const end = h.endDate > hi ? hi : h.endDate;
    for (const d of calendarDays(start, end)) if (isWorking(d.iso)) days.push(d.iso);
    return days;
  };

  const status = (start: string, end: string): LeaveBreak['status'] =>
    end < asOf ? 'taken' : start > asOf ? 'upcoming' : 'in-progress';

  const makeBreak = (start: string, end: string, bookings: UserHoliday[], leaveDays: number, daysOff: number): LeaveBreak => ({
    startDate: start,
    endDate: end,
    leaveDays,
    daysOff,
    efficiency: round2(daysOff / leaveDays),
    occasions: [...new Set(bookings.map(h => h.occasion))],
    usesBirthday: bookings.some(h => typeOf(h) === 'birthday'),
    status: status(start, end),
  });

  // --- Breaks ---------------------------------------------------------------
  const nonSick = valid.filter(h => typeOf(h) !== 'sick');
  const booked = new Map<string, UserHoliday[]>(); // full-day booked working day -> bookings
  const allBreaks: LeaveBreak[] = [];

  for (const h of nonSick) {
    if (isHalfDay(h)) {
      if (isWorking(h.startDate) && h.startDate >= lo && h.startDate <= hi) {
        allBreaks.push(makeBreak(h.startDate, h.startDate, [h], HALF_DAY, HALF_DAY));
      }
      continue;
    }
    for (const iso of workingDaysOf(h)) booked.set(iso, [...(booked.get(iso) ?? []), h]);
  }

  /** Merges booked working days into breaks, absorbing the weekends and bank holidays between and around them. */
  const mergeRuns = (bookedDays: Iterable<string>) => {
    const set = new Set(bookedDays);
    const isOff = (iso: string): boolean => isWeekend(iso) || bh.has(iso) || set.has(iso);
    const sorted = [...set].sort();
    const runs: { start: string; end: string; days: string[]; daysOff: number }[] = [];
    let runEnd = '';
    for (const first of sorted) {
      if (first <= runEnd) continue;
      const epoch = calendarParts(first)!.epoch;
      let s = epoch;
      while (isOff(isoOfEpochDay(s - 1)) && isoOfEpochDay(s - 1) >= lo) s--;
      let e = epoch;
      while (isOff(isoOfEpochDay(e + 1)) && isoOfEpochDay(e + 1) <= hi) e++;
      const start = isoOfEpochDay(s);
      const end = isoOfEpochDay(e);
      runEnd = end;
      runs.push({ start, end, days: sorted.filter(d => d >= start && d <= end), daysOff: e - s + 1 });
    }
    return runs;
  };
  /** Days off of the runs whose first booked day falls in this leave year. */
  const yearDaysOff = (runs: ReturnType<typeof mergeRuns>): number =>
    runs.filter(r => r.days[0] >= yearStartIso && r.days[0] <= yearEndIso).reduce((sum, r) => sum + r.daysOff, 0);

  const sortedBooked = [...booked.keys()].sort();
  for (const r of mergeRuns(sortedBooked)) {
    const bookings = [...new Set(r.days.flatMap(d => booked.get(d)!))];
    allBreaks.push(makeBreak(r.start, r.end, bookings, r.days.length, r.daysOff));
  }

  const breaks = allBreaks
    .filter(b => {
      // A break belongs to the leave year of its first booked working day; a lone half day is that day.
      const firstBooked = sortedBooked.find(d => d >= b.startDate && d <= b.endDate) ?? b.startDate;
      return firstBooked >= yearStartIso && firstBooked <= yearEndIso;
    })
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  const leaveDays = breaks.reduce((s, b) => s + b.leaveDays, 0);
  const daysOff = breaks.reduce((s, b) => s + b.daysOff, 0);

  // --- Issues ---------------------------------------------------------------
  for (const h of options.holidays) {
    if (!isValid(h) && h.startDate >= yearStartIso && h.startDate <= yearEndIso) issues.push({ kind: 'invalid-range', ids: [h.id], occasions: [h.occasion], count: typeOf(h) === 'holiday' ? num(h.count) : 0 });
  }
  // A birthday inside a holiday is how the tracker books it, so only like kinds clash.
  const clashable = nonSick.map(h => ({ h, days: new Map(workingDaysOf(h).map(d => [d, isHalfDay(h) ? h.halfDay : 'both'] as const)) }));
  for (let i = 0; i < clashable.length; i++) {
    for (let j = i + 1; j < clashable.length; j++) {
      const a = clashable[i];
      const b = clashable[j];
      if ((typeOf(a.h) === 'birthday') !== (typeOf(b.h) === 'birthday')) continue;
      let shared = 0;
      for (const [d, half] of a.days) {
        const other = b.days.get(d);
        if (other === undefined) continue;
        if (half !== 'both' && other !== 'both') {
          if (half === other) shared += HALF_DAY;
        } else shared += half === 'both' && other === 'both' ? 1 : HALF_DAY;
      }
      if (shared <= 0) continue;
      const earlierStart = a.h.startDate <= b.h.startDate ? a.h.startDate : b.h.startDate;
      if (earlierStart < yearStartIso || earlierStart > yearEndIso) continue;
      issues.push({ kind: 'duplicate', ids: [a.h.id, b.h.id], occasions: [a.h.occasion, b.h.occasion], days: shared });
    }
  }
  // Today's allowance setting says nothing about a past year.
  if (year >= asOfLeaveYear && allowanceUsed > effectiveAllowance) issues.push({ kind: 'overbooked', over: allowanceUsed - effectiveAllowance });

  // --- Best (hindsight) and projected ---------------------------------------
  const planYearBh = resolveYear(year);
  const planBase = {
    year,
    region,
    bankHolidays: planYearBh.dates,
    bankHolidaysMap: planYearBh.map,
    birthdayLeaveRule: options.birthdayLeaveRule,
    birthday: options.birthday,
    policy,
  };
  /** Plan summary whose days off come from merging the plan's own booked days, not the planner's per-bridge sum. */
  const summarize = (plan: ReturnType<typeof planOptimalHolidays>, budget: number, extraDays: Iterable<string>, daysOffOf: (runs: ReturnType<typeof mergeRuns>) => number): LeavePlanSummary => {
    const total = plan.recommendedLeaveDays + (plan.recommendedUsesBirthday ? 1 : 0);
    const planDaysOff = daysOffOf(mergeRuns([...extraDays, ...plan.bridges.filter(b => b.recommended).flatMap(b => b.datesToBook)]));
    return {
      leaveDays: total,
      budget,
      daysOff: planDaysOff,
      efficiency: total > 0 ? round2(planDaysOff / total) : null,
      breaks: plan.bridges
        .filter(b => b.recommended)
        .map(b => ({
          label: b.label,
          startDate: b.breakStartDate,
          endDate: b.breakEndDate,
          leaveDays: b.leaveDaysRequired + (b.usesBirthdayDay ? 1 : 0),
          daysOff: b.totalDaysOff,
          usesBirthday: b.usesBirthdayDay,
        })),
    };
  };

  let best: LeavePlanSummary | null = null;
  if (leaveDays > 0) {
    const birthdayUsed = breaks.some(b => b.usesBirthday);
    const standard = Math.floor(leaveDays - (birthdayUsed ? 1 : 0));
    best = summarize(
      planOptimalHolidays({ ...planBase, existingHolidays: [], annualAllowance: standard, birthdayLeaveEnabled: birthdayUsed }),
      standard + (birthdayUsed ? 1 : 0),
      [],
      yearDaysOff,
    );
  }

  const remaining = effectiveAllowance - allowanceUsed;
  let projected: LeaveYearInsight['projected'] = null;
  if (year >= asOfLeaveYear && remaining > 0) {
    const plan = planOptimalHolidays({
      ...planBase,
      existingHolidays: valid,
      annualAllowance: allowance,
      carriedInDays,
      birthdayLeaveEnabled: options.birthdayLeaveEnabled,
      asOfDate: year === asOfLeaveYear ? asOf : undefined,
    });
    const budget = Math.floor(effectiveAllowance) + (options.birthdayLeaveEnabled ? 1 : 0);
    // Merge the planned days into the booked calendar so a bridge joining booked leave is not counted twice;
    // half-day breaks stand alone and stay in the total.
    const halfDaysOff = breaks.filter(b => b.leaveDays === HALF_DAY && b.daysOff === HALF_DAY).reduce((sum, b) => sum + b.daysOff, 0);
    const merged = summarize(plan, budget, sortedBooked, runs => yearDaysOff(runs) + halfDaysOff);
    const gain = merged.daysOff - daysOff;
    projected = {
      ...merged,
      daysOff: gain,
      efficiency: merged.leaveDays > 0 ? round2(gain / merged.leaveDays) : null,
      totalLeaveDays: leaveDays + merged.leaveDays,
      totalDaysOff: merged.daysOff,
    };
  }

  return {
    year,
    allowance: effectiveAllowance,
    allowanceUsed,
    remaining,
    sickDays,
    breaks,
    leaveDays,
    daysOff,
    efficiency: leaveDays > 0 ? round2(daysOff / leaveDays) : null,
    best,
    projected,
    issues,
  };
}
