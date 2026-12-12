/**
 * Optimal annual-leave bridge planner around UK bank holidays, weekends, and
 * birthday days off.
 *
 * Pure; see REHAUL_PLAN.md 7.I.
 */

import { calendarParts, isoOfEpochDay } from './dates';
import {
  computeUkBankHolidaysForYear,
  resolveBankHolidaysForYear,
  type UkHolidayRegion,
} from './holiday-bank';
import {
  calendarDays,
  countHolidayDaysInBounds,
  formatHolidayDates,
  getBirthdayLeaveWindow,
  getCarryOverExpiryIso,
  getLeaveYearBounds,
  isBuyLeaveWindowOpen,
  normalizeLeavePolicy,
  utcMidnight,
  type BirthdayDate,
  type BirthdayLeaveRule,
  type LeavePolicy,
  type UserHoliday,
} from './holiday-core';

export type OptimalLeaveBias =
  | 'balanced'
  | 'long_christmas'
  | 'long_easter'
  | 'summer_focus';

export type OptimalBreakStyle = 'balanced' | 'long_breaks' | 'short_breaks';

export type OptimalLeaveObjective = 'max_days' | 'best_value';

export const OPTIMAL_BREAK_STYLES: readonly OptimalBreakStyle[] = [
  'balanced',
  'long_breaks',
  'short_breaks',
];

export const OPTIMAL_BREAK_STYLE_LABELS: Record<
  OptimalBreakStyle,
  { label: string; shortLabel: string; description: string }
> = {
  balanced: {
    label: 'Max Total Days Off',
    shortLabel: 'Max days',
    description: 'Maximises total days off across your available allowance.',
  },
  long_breaks: {
    label: 'Fewer, Longer Trips',
    shortLabel: 'Longer trips',
    description: 'Prefers extended 9–16 day shutdowns over shorter long weekends.',
  },
  short_breaks: {
    label: 'More Frequent Breaks',
    shortLabel: 'Frequent breaks',
    description: 'Spreads leave across more 4–9 day breaks throughout the year.',
  },
};

export const OPTIMAL_LEAVE_BIASES: readonly OptimalLeaveBias[] = [
  'balanced',
  'long_christmas',
  'long_easter',
  'summer_focus',
];

export const OPTIMAL_LEAVE_BIAS_LABELS: Record<
  OptimalLeaveBias,
  { label: string; shortLabel: string; description: string }
> = {
  balanced: {
    label: 'Balanced (Max Efficiency)',
    shortLabel: 'Balanced',
    description: 'Maximises total days off per leave day spent across the whole year.',
  },
  long_christmas: {
    label: 'Long Christmas Shutdown',
    shortLabel: 'Long Christmas',
    description: 'Reserves leave first for the Ultimate 15–18 day Christmas & New Year shutdown, trading off lower-priority bridges if needed.',
  },
  long_easter: {
    label: 'Long Easter Mega-Break',
    shortLabel: 'Long Easter',
    description: 'Reserves leave first for the combined 16-day Easter shutdown across Good Friday and Easter Monday.',
  },
  summer_focus: {
    label: 'May & Summer Focus',
    shortLabel: 'Summer Focus',
    description: 'Prioritises May, Spring, and Late Summer bank-holiday bridges first.',
  },
};

/** Formats a single `YYYY-MM-DD` date in UK format (`4 Jan 27` or `Mon 4 Jan 27`). */
export const formatUkDate = (iso: string, includeWeekday = false): string => {
  if (!calendarParts(iso)) return '';
  return utcMidnight(iso)
    .toLocaleDateString('en-GB', {
      ...(includeWeekday ? { weekday: 'short' } : {}),
      day: 'numeric',
      month: 'short',
      year: '2-digit',
      timeZone: 'UTC',
    })
    .replace(/,\s*/g, ' ');
};

/** Collapses an array of `YYYY-MM-DD` dates to book into UK range segments
 *  (e.g. `21 Dec - 24 Dec 26 + 29 Dec - 31 Dec 26`). */
export const formatDatesToBookUk = (dates: string[]): string => {
  const valid = [...new Set(dates.filter(d => Boolean(calendarParts(d))))].sort();
  if (valid.length === 0) return '';

  const segments: Array<{ start: string; end: string }> = [];
  let segStart = valid[0];
  let prevIso = valid[0];
  let prevEpoch = calendarParts(valid[0])!.epoch;

  for (let i = 1; i < valid.length; i++) {
    const curIso = valid[i];
    const curParts = calendarParts(curIso);
    if (!curParts) continue;
    if (curParts.epoch === prevEpoch + 1) {
      prevIso = curIso;
      prevEpoch = curParts.epoch;
      continue;
    }
    segments.push({ start: segStart, end: prevIso });
    segStart = curIso;
    prevIso = curIso;
    prevEpoch = curParts.epoch;
  }
  segments.push({ start: segStart, end: prevIso });

  return segments.map(s => formatHolidayDates(s.start, s.end)).join(' + ');
};

export interface OptimalHolidayBridge {
  id: string;
  clusterId?: string;
  label: string;
  startDate: string;
  endDate: string;
  breakStartDate: string;
  breakEndDate: string;
  /** Exact working days (`YYYY-MM-DD`) that need to be booked as leave (including birthday day if used). */
  datesToBook: string[];
  /** Working days in the *next* leave year when a boundary bridge crosses into `year + 1`. */
  datesToBookNextYear?: string[];
  /** First working day back at work after `breakEndDate` (`YYYY-MM-DD`). */
  returnToWorkDate: string;
  /** Optional tier (1 = Efficient 3-Day Bridge, 2 = Balanced 4-5 Day Stretch, 3 = Ultimate 7-8 Day Shutdown). */
  tier?: 1 | 2 | 3;
  /** Human-readable tier badge, e.g. "Tier 1 · Efficient Bridge". */
  tierLabel?: string;
  /** Standard annual leave days required from *this* leave year (excludes the 1 birthday day when usesBirthdayDay is true). */
  leaveDaysRequired: number;
  /** Annual leave days drawn from *next* leave year for a cross-year boundary bridge (0 or omitted otherwise). */
  nextYearLeaveDays?: number;
  /** Total working days booked across both years (leaveDaysRequired + nextYearLeaveDays + (usesBirthdayDay ? 1 : 0)). */
  workingDaysBooked: number;
  /** Total consecutive calendar days off from breakStartDate to breakEndDate inclusive. */
  totalDaysOff: number;
  /** Ratio of totalDaysOff to workingDaysBooked, rounded to 2 decimal places. */
  efficiency: number;
  usesBirthdayDay: boolean;
  birthdayDayDate?: string;
  bankHolidayNames: string[];
  recommended: boolean;
}

export interface PlanOptimalHolidaysOptions {
  year: number;
  region?: UkHolidayRegion;
  /** Annual leave allowance in days (e.g. 25). */
  annualAllowance: number;
  /** Optional explicit bank holiday dates for `year` (falls back to `computeUkBankHolidaysForYear`). */
  bankHolidays?: string[];
  /** Optional bank holiday title map for `year`. */
  bankHolidaysMap?: Record<string, string>;
  /** Existing booked holidays (used to exclude already-booked ranges and deduct already-used holiday allowance). */
  existingHolidays?: UserHoliday[];
  birthdayLeaveEnabled?: boolean;
  birthdayLeaveRule?: BirthdayLeaveRule;
  birthday?: BirthdayDate | null;
  bias?: OptimalLeaveBias;
  /** How to balance trip length vs. frequency (default: 'balanced'). */
  breakStyle?: OptimalBreakStyle;
  /** Whether to maximise total days off across your allowance ('max_days') or prioritise highest-efficiency deals ('best_value'). */
  optimizeFor?: OptimalLeaveObjective;
  /** Leave days to keep unallocated as a reserve for ad-hoc days off (default: 0). */
  reserveDays?: number;
  /** Whether bridge candidates and spare-day extensions may build onto already-booked holidays (default: true). */
  extendBookedHolidays?: boolean;
  /** 1-indexed months (1..12) to favour when selecting breaks. */
  preferredMonths?: number[];
  /** 1-indexed months (1..12) to avoid booking working days in. */
  avoidMonths?: number[];
  /** Minimum consecutive calendar days off for a recommended bridge. */
  minBreakDays?: number;
  /** Maximum consecutive calendar days off for a recommended bridge. */
  maxBreakDays?: number;
  /** Optional reference date (`YYYY-MM-DD`) to plan only remaining bridges from `asOfDate` onwards. */
  asOfDate?: string;
  /** Employer leave policy (leave year start month, carry-over cap/expiry, buying extra days). */
  policy?: Partial<LeavePolicy>;
  /** Unused days carried in from the previous leave year (clamped to policy.maxCarryOverDays). */
  carriedInDays?: number;
  /** Whether boundary bridges may borrow 1–4 working days from the start of the next leave year (default: true). */
  allowCrossYearBridges?: boolean;
  /** Optional cost model for evaluating buying extra leave days. */
  buyLeaveCost?: BuyLeaveCostModel;
}

export interface BuyLeaveCostModel {
  /** Gross salary deduction per bought leave day (e.g. grossSalary / 260). */
  grossPerDay: number;
  /** Net take-home cost of buying `days` leave days (after tax/NI/student loan savings when salary sacrifice). */
  netCostForDays: (days: number) => number;
}

export interface BuyLeaveRecommendation {
  daysToBuy: number;
  extraDaysOff: number;
  marginalEfficiency: number;
  grossCost: number | null;
  netCost: number | null;
  netCostPerDayOff: number | null;
  windowOpen: boolean;
  windowNote: string | null;
  /** Bridges unlocked or upgraded compared to the base-allowance plan. */
  unlockedBridges: OptimalHolidayBridge[];
}

export interface OptimalHolidayPlan {
  year: number;
  bias: OptimalLeaveBias;
  leaveYearStartIso: string;
  leaveYearEndIso: string;
  leaveYearLabel: string;
  bridges: OptimalHolidayBridge[];
  recommendedLeaveDays: number;
  recommendedNextYearLeaveDays: number;
  recommendedTotalDaysOff: number;
  recommendedUsesBirthday: boolean;
  remainingAllowanceAfterPlan: number;
  reservedDays: number;
  carriedInDays: number;
  carryOverExpiryIso: string | null;
  carryOverAtRiskDays: number;
  recommendedCarryOverDays: number;
  buyRecommendation: BuyLeaveRecommendation | null;
}

/** Computes optimal annual-leave bridges around bank holidays, weekends, and
 *  an optional birthday day off for any calendar year. */
export function planOptimalHolidays(options: PlanOptimalHolidaysOptions): OptimalHolidayPlan {
  const { year } = options;
  const bias: OptimalLeaveBias = options.bias ?? 'balanced';
  const breakStyle: OptimalBreakStyle = options.breakStyle ?? 'balanced';
  const optimizeFor: OptimalLeaveObjective = options.optimizeFor ?? 'max_days';
  const extendBookedHolidays = options.extendBookedHolidays ?? true;
  const safeAllowance = Number.isFinite(options.annualAllowance) ? Math.max(0, options.annualAllowance) : 0;
  const requestedReserve = Number.isFinite(options.reserveDays) ? Math.max(0, Math.floor(options.reserveDays!)) : 0;
  const preferredMonthsSet = new Set<number>(
    (options.preferredMonths ?? []).filter(m => Number.isInteger(m) && m >= 1 && m <= 12),
  );
  const avoidMonthsSet = new Set<number>(
    (options.avoidMonths ?? []).filter(m => Number.isInteger(m) && m >= 1 && m <= 12),
  );
  const minBreakDays =
    Number.isFinite(options.minBreakDays) && options.minBreakDays! > 0
      ? Math.floor(options.minBreakDays!)
      : null;
  const maxBreakDays =
    Number.isFinite(options.maxBreakDays) && options.maxBreakDays! > 0
      ? Math.floor(options.maxBreakDays!)
      : null;

  const policy = normalizeLeavePolicy(options.policy);
  const allowCrossYearBridges = options.allowCrossYearBridges ?? true;
  const bounds = getLeaveYearBounds(year, policy.leaveYearStartMonth);
  const { startIso: yearStartIso, endIso: yearEndIso, endYear, label: leaveYearLabel } = bounds;
  const rawCarriedIn = Number.isFinite(options.carriedInDays) ? Math.max(0, options.carriedInDays!) : 0;
  const carriedInDays = policy.maxCarryOverDays > 0 ? Math.min(rawCarriedIn, policy.maxCarryOverDays) : 0;
  const carryOverExpiryIso =
    carriedInDays > 0
      ? getCarryOverExpiryIso(year, policy.leaveYearStartMonth, policy.carryOverExpiryMonth)
      : null;

  if (!Number.isInteger(year) || year < 1900 || year > 9999) {
    return {
      year,
      bias,
      leaveYearStartIso: `${year}-01-01`,
      leaveYearEndIso: `${year}-12-31`,
      leaveYearLabel: String(year),
      bridges: [],
      recommendedLeaveDays: 0,
      recommendedNextYearLeaveDays: 0,
      recommendedTotalDaysOff: 0,
      recommendedUsesBirthday: false,
      remainingAllowanceAfterPlan: safeAllowance,
      reservedDays: Math.min(safeAllowance, requestedReserve),
      carriedInDays: 0,
      carryOverExpiryIso: null,
      carryOverAtRiskDays: 0,
      recommendedCarryOverDays: 0,
      buyRecommendation: null,
    };
  }

  const asOfParts = options.asOfDate ? calendarParts(options.asOfDate) : null;
  const activeAsOfIso =
    asOfParts && options.asOfDate! >= yearStartIso && options.asOfDate! <= yearEndIso
      ? options.asOfDate!
      : null;

  const region = options.region ?? 'england-and-wales';
  const bhYears = [...new Set([year - 1, year, endYear, endYear + 1])];
  const allBhSet = new Set<string>();
  const allBhMap: Record<string, string> = {};
  for (const y of bhYears) {
    if (y === year && (options.bankHolidays || options.bankHolidaysMap)) {
      const resolved = resolveBankHolidaysForYear(y, region, options.bankHolidays, options.bankHolidaysMap);
      for (const d of resolved.dates) allBhSet.add(d);
      for (const [k, v] of Object.entries(resolved.map)) allBhMap[k] = v;
    } else {
      const computed = computeUkBankHolidaysForYear(y, region);
      for (const e of computed) {
        allBhSet.add(e.date);
        allBhMap[e.date] = e.title;
      }
    }
  }
  const leaveYearBhDates = [...allBhSet].filter(d => d >= yearStartIso && d <= yearEndIso).sort();
  const leaveYearBhMap: Record<string, string> = {};
  for (const d of leaveYearBhDates) leaveYearBhMap[d] = allBhMap[d] || 'Bank Holiday';

  const existing = options.existingHolidays ?? [];
  const bookedDatesSet = new Set<string>();
  const sickDatesSet = new Set<string>();
  let usedHolidayDays = 0;
  let alreadyHasBirthdayInYear = false;

  for (const hol of existing) {
    const startInBounds = hol.startDate >= yearStartIso && hol.startDate <= yearEndIso;
    if (hol.type === 'birthday' && startInBounds) {
      alreadyHasBirthdayInYear = true;
    } else if (hol.type !== 'sick' && hol.type !== 'birthday') {
      usedHolidayDays += countHolidayDaysInBounds(hol, yearStartIso, yearEndIso, allBhSet);
    }
    for (const day of calendarDays(hol.startDate, hol.endDate)) {
      if (!day.weekend && !allBhSet.has(day.iso)) {
        bookedDatesSet.add(day.iso);
        if (hol.type === 'sick') sickDatesSet.add(day.iso);
      }
    }
  }

  const totalYearAllowance = safeAllowance + carriedInDays;
  const availableAllowance = Math.max(0, totalYearAllowance - usedHolidayDays);
  const reservedDays = Math.min(availableAllowance, requestedReserve);
  const planningAllowance = Math.max(0, availableAllowance - reservedDays);
  const canUseBirthday = Boolean(options.birthdayLeaveEnabled) && !alreadyHasBirthdayInYear;
  const birthdayRule: BirthdayLeaveRule = options.birthdayLeaveRule ?? 'within_week';
  const birthdayCalendarYear =
    options.birthday && options.birthday.month < policy.leaveYearStartMonth ? endYear : year;
  const birthdayWindow = canUseBirthday
    ? getBirthdayLeaveWindow(birthdayCalendarYear, birthdayRule, options.birthday, leaveYearBhDates)
    : null;

  const isNonWorkingOrBooked = (iso: string, extraBooked?: Set<string>): boolean => {
    if (!calendarParts(iso) || sickDatesSet.has(iso)) return false;
    const wd = utcMidnight(iso).getUTCDay();
    if (wd === 0 || wd === 6) return true;
    if (allBhSet.has(iso) || bookedDatesSet.has(iso)) return true;
    return Boolean(extraBooked?.has(iso));
  };

  // Calendar dates already off due to existing non-sick booked holidays (plus their attached weekends/BH)
  const existingBookedBreakDates = new Set<string>();
  const nonSickBookedDates = new Set<string>();
  for (const iso of bookedDatesSet) {
    if (sickDatesSet.has(iso)) continue;
    nonSickBookedDates.add(iso);
    const parts = calendarParts(iso);
    if (!parts) continue;
    let s = parts.epoch;
    while (isNonWorkingOrBooked(isoOfEpochDay(s - 1))) s--;
    let e = parts.epoch;
    while (isNonWorkingOrBooked(isoOfEpochDay(e + 1))) e++;
    for (let ep = s; ep <= e; ep++) existingBookedBreakDates.add(isoOfEpochDay(ep));
  }

  interface RawCandidate {
    customId?: string;
    clusterId?: string;
    startDate: string;
    endDate: string;
    /** All working days booked across this break (in-year + any cross-year next-year days). */
    workDays: string[];
    /** Subset of `workDays` falling in the *next* leave year (> yearEndIso). */
    nextYearWorkDays: string[];
    breakStartDate: string;
    breakEndDate: string;
    returnToWorkDate: string;
    totalDaysOff: number;
    /** Newly gained calendar days off not already part of an existing booked holiday break. */
    incrementalDaysOff: number;
    /** True when this break merges with an already-booked non-sick holiday. */
    extendsBookedHoliday: boolean;
    bankHolidayNames: string[];
    label: string;
    tier?: 1 | 2 | 3;
    tierLabel?: string;
    usesBirthdayDay: boolean;
    birthdayDayDate?: string;
    /** Leave days charged to *this* leave year. */
    leaveDaysRequired: number;
  }

  const candidateMap = new Map<string, RawCandidate>();

  const deriveBridgeLabel = (
    startDate: string,
    breakStartDate: string,
    breakEndDate: string,
    bhDatesInBreak: string[],
  ): string => {
    const titles = bhDatesInBreak.map(d => allBhMap[d]).filter(Boolean);
    const hasGoodFriday = titles.includes('Good Friday');
    const hasEasterMonday = titles.includes('Easter Monday');
    if (hasGoodFriday || hasEasterMonday) {
      const goodFridayIso = bhDatesInBreak.find(d => allBhMap[d] === 'Good Friday');
      if (goodFridayIso && startDate < goodFridayIso) {
        return 'Easter (Pre-Easter Week)';
      }
      return 'Easter (Post-Easter Week)';
    }
    if (
      titles.includes('Christmas Day') ||
      titles.includes('Boxing Day') ||
      (breakStartDate.startsWith(`${year}-12-`) && breakEndDate.startsWith(`${year + 1}-01-`))
    ) {
      return 'Christmas & New Year Break';
    }
    if (titles.length > 0) {
      return `${titles[0]} Bridge`;
    }
    return 'Holiday Bridge';
  };

  interface SpanMeta {
    customLabel?: string;
    tier?: 1 | 2 | 3;
    tierLabel?: string;
    /** Allow up to 4 working days immediately after `yearEndIso` to be borrowed from next leave year. */
    allowNextYearDays?: boolean;
  }

  const addCandidateSpan = (rawStartIso: string, rawEndIso: string, meta?: SpanMeta) => {
    const inYearWorkDays: string[] = [];
    const nextYearWorkDays: string[] = [];
    for (const day of calendarDays(rawStartIso, rawEndIso)) {
      if (sickDatesSet.has(day.iso)) return;
      if (day.iso < yearStartIso) continue;
      if (day.iso > yearEndIso) {
        if (!meta?.allowNextYearDays || !allowCrossYearBridges) continue;
        if (!day.weekend && !allBhSet.has(day.iso) && !bookedDatesSet.has(day.iso)) {
          nextYearWorkDays.push(day.iso);
        }
        continue;
      }
      if (!day.weekend && !allBhSet.has(day.iso) && !bookedDatesSet.has(day.iso)) {
        inYearWorkDays.push(day.iso);
      }
    }
    if (inYearWorkDays.length === 0 || nextYearWorkDays.length > 4) return;
    const workDays = [...inYearWorkDays, ...nextYearWorkDays];

    const startDate = workDays[0];
    const endDate = workDays[workDays.length - 1];
    const key = `${startDate}:${endDate}`;
    const existingCand = candidateMap.get(key);
    if (existingCand) {
      if (meta?.customLabel) existingCand.label = meta.customLabel;
      if (meta?.tier) existingCand.tier = meta.tier;
      if (meta?.tierLabel) existingCand.tierLabel = meta.tierLabel;
      return;
    }

    const workSet = new Set(workDays);
    const startParts = calendarParts(startDate);
    const endParts = calendarParts(endDate);
    if (!startParts || !endParts) return;

    let breakStartEpoch = startParts.epoch;
    while (isNonWorkingOrBooked(isoOfEpochDay(breakStartEpoch - 1), workSet)) {
      breakStartEpoch--;
    }

    let breakEndEpoch = endParts.epoch;
    while (isNonWorkingOrBooked(isoOfEpochDay(breakEndEpoch + 1), workSet)) {
      breakEndEpoch++;
    }

    const breakStartDate = isoOfEpochDay(breakStartEpoch);
    const breakEndDate = isoOfEpochDay(breakEndEpoch);
    const returnToWorkDate = isoOfEpochDay(breakEndEpoch + 1);
    const totalDaysOff = breakEndEpoch - breakStartEpoch + 1;
    if (totalDaysOff <= workDays.length) return;

    const bhDatesInBreak: string[] = [];
    let overlapBookedBreak = 0;
    let extendsBookedHoliday = false;
    for (let ep = breakStartEpoch; ep <= breakEndEpoch; ep++) {
      const iso = isoOfEpochDay(ep);
      if (allBhSet.has(iso)) bhDatesInBreak.push(iso);
      if (existingBookedBreakDates.has(iso)) overlapBookedBreak++;
      if (nonSickBookedDates.has(iso)) extendsBookedHoliday = true;
    }
    const incrementalDaysOff = Math.max(workDays.length, totalDaysOff - overlapBookedBreak);
    const bankHolidayNames = [...new Set(bhDatesInBreak.map(d => allBhMap[d] || 'Bank Holiday'))];
    const label = meta?.customLabel ?? deriveBridgeLabel(startDate, breakStartDate, breakEndDate, bhDatesInBreak);

    candidateMap.set(key, {
      startDate,
      endDate,
      workDays,
      nextYearWorkDays,
      breakStartDate,
      breakEndDate,
      returnToWorkDate,
      totalDaysOff,
      incrementalDaysOff,
      extendsBookedHoliday,
      bankHolidayNames,
      label,
      ...(meta?.tier ? { tier: meta.tier } : {}),
      ...(meta?.tierLabel ? { tierLabel: meta.tierLabel } : {}),
      usesBirthdayDay: false,
      leaveDaysRequired: inYearWorkDays.length,
    });
  };

  // Generate Monday-Friday week spans and 1-day long-weekend bridges around every bank holiday in the leave year
  for (const bhDate of leaveYearBhDates) {
    // Skip Dec 25/26/27/28 here so Christmas Tiers 1, 2, 3 are added cleanly below
    if (bhDate.startsWith(`${year}-12-2`)) continue;
    const parts = calendarParts(bhDate);
    if (!parts) continue;
    const wd = utcMidnight(bhDate).getUTCDay();
    const offsetToMon = (wd + 6) % 7;
    const monIso = isoOfEpochDay(parts.epoch - offsetToMon);
    const friIso = isoOfEpochDay(parts.epoch - offsetToMon + 4);
    const clampedStart = monIso < yearStartIso ? yearStartIso : monIso;
    const clampedEnd = friIso > yearEndIso ? yearEndIso : friIso;
    addCandidateSpan(clampedStart, clampedEnd);
    if (allowCrossYearBridges && friIso > yearEndIso) {
      addCandidateSpan(clampedStart, friIso, { allowNextYearDays: true });
    }

    // 1-day long weekend: Friday before a Monday bank holiday (1 leave day -> 4 days off, 4.0x)
    const bhTitle = leaveYearBhMap[bhDate] || 'Bank Holiday';
    if (wd === 1 && bhTitle !== 'Easter Monday') {
      const prevFriIso = isoOfEpochDay(parts.epoch - 3);
      if (prevFriIso >= yearStartIso && prevFriIso <= yearEndIso) {
        addCandidateSpan(prevFriIso, prevFriIso, {
          customLabel: `${bhTitle} Long Weekend`,
          tier: 1,
          tierLabel: '1-Day Long Weekend',
        });
      }
    }
  }

  // Generate 1-3 day bridge candidates connecting existing booked holidays to adjacent weekends/bank holidays
  if (extendBookedHolidays) {
    for (const hol of existing) {
      if (hol.type === 'sick') continue;
      const startParts = calendarParts(hol.startDate);
      const endParts = calendarParts(hol.endDate);
      if (!startParts || !endParts) continue;
      if (hol.endDate < yearStartIso || hol.startDate > yearEndIso) continue;

      // Gap immediately before the booked holiday up to the preceding weekend/BH (1-3 working days)
      const preGap: string[] = [];
      for (let step = 1; step <= 4; step++) {
        const iso = isoOfEpochDay(startParts.epoch - step);
        if (isNonWorkingOrBooked(iso)) break;
        if (sickDatesSet.has(iso)) {
          preGap.length = 0;
          break;
        }
        preGap.unshift(iso);
      }
      if (preGap.length >= 1 && preGap.length <= 3) {
        const occasion = hol.occasion?.trim() || 'Booked Holiday';
        addCandidateSpan(preGap[0], preGap[preGap.length - 1], {
          customLabel: `Extend ${occasion}`,
          tier: 1,
          tierLabel: 'Booked Holiday Bridge',
        });
      }

      // Gap immediately after the booked holiday up to the following weekend/BH (1-3 working days)
      const postGap: string[] = [];
      for (let step = 1; step <= 4; step++) {
        const iso = isoOfEpochDay(endParts.epoch + step);
        if (isNonWorkingOrBooked(iso)) break;
        if (sickDatesSet.has(iso)) {
          postGap.length = 0;
          break;
        }
        postGap.push(iso);
      }
      if (postGap.length >= 1 && postGap.length <= 3) {
        const occasion = hol.occasion?.trim() || 'Booked Holiday';
        addCandidateSpan(postGap[0], postGap[postGap.length - 1], {
          customLabel: `Extend ${occasion}`,
          tier: 1,
          tierLabel: 'Booked Holiday Bridge',
        });
      }
    }
  }

  // Easter Tiers (Tier 1 Pre-Easter, Tier 1 Post-Easter, Tier 3 16-Day Easter Mega-Break)
  const goodFridays = leaveYearBhDates.filter(d => leaveYearBhMap[d] === 'Good Friday');
  for (const goodFridayIso of goodFridays) {
    const gfParts = calendarParts(goodFridayIso);
    if (!gfParts) continue;
    const monBeforeGf = isoOfEpochDay(gfParts.epoch - 4);
    const thuBeforeGf = isoOfEpochDay(gfParts.epoch - 1);
    addCandidateSpan(monBeforeGf, thuBeforeGf, {
      customLabel: 'Easter (Pre-Easter Week)',
      tier: 1,
      tierLabel: 'Tier 1 · Pre-Easter 4-Day Bridge',
    });

    const expectedEasterMonIso = isoOfEpochDay(gfParts.epoch + 3);
    if (allBhSet.has(expectedEasterMonIso)) {
      const emParts = calendarParts(expectedEasterMonIso);
      if (emParts) {
        const tueAfterEm = isoOfEpochDay(emParts.epoch + 1);
        const friAfterEm = isoOfEpochDay(emParts.epoch + 4);
        const crossesBoundary = friAfterEm > yearEndIso;
        addCandidateSpan(tueAfterEm, friAfterEm, {
          customLabel: 'Easter (Post-Easter Week)',
          tier: 1,
          tierLabel: 'Tier 1 · Post-Easter 4-Day Bridge',
          allowNextYearDays: crossesBoundary,
        });
        addCandidateSpan(monBeforeGf, friAfterEm, {
          customLabel: 'Easter (16-Day Mega-Break)',
          tier: 3,
          tierLabel: 'Tier 3 · 16-Day Easter Shutdown',
          allowNextYearDays: crossesBoundary,
        });
      }
    }
  }

  // Christmas Tiers (Tier 1: Efficient Bridge, Tier 2: Balanced Stretch, Tier 3: Ultimate Shutdown)
  const xmasParts = calendarParts(`${year}-12-25`);
  if (xmasParts) {
    const xmasWd = utcMidnight(`${year}-12-25`).getUTCDay();
    const offsetToMon = (xmasWd + 6) % 7;
    const xmasMonEpoch = xmasParts.epoch - offsetToMon;
    const xmasMonIso = isoOfEpochDay(xmasMonEpoch);
    const prevWeekMonIso = isoOfEpochDay(xmasMonEpoch - 7);

    // Count unbooked working days in xmasMonIso .. Dec 24
    const preXmasWorkDays: string[] = [];
    for (const day of calendarDays(xmasMonIso, `${year}-12-24`)) {
      if (!day.weekend && !allBhSet.has(day.iso) && !bookedDatesSet.has(day.iso)) {
        preXmasWorkDays.push(day.iso);
      }
    }

    // Tier 1: Twixmas working days only (between Christmas/Boxing Day and New Year)
    addCandidateSpan(`${year}-12-25`, `${year}-12-31`, {
      customLabel: 'Christmas & New Year (3-Day Bridge)',
      tier: 1,
      tierLabel: 'Tier 1 · Efficient Bridge',
    });

    if (preXmasWorkDays.length >= 3) {
      // Tier 2: last 2 pre-Christmas working days + Twixmas (5 working days -> 12 days off)
      addCandidateSpan(preXmasWorkDays[preXmasWorkDays.length - 2], `${year}-12-31`, {
        customLabel: 'Christmas & New Year (Balanced Stretch)',
        tier: 2,
        tierLabel: 'Tier 2 · Balanced Stretch',
      });
      // Tier 3: full Christmas week + Twixmas (7–8 working days -> 16 days off)
      addCandidateSpan(xmasMonIso, `${year}-12-31`, {
        customLabel: 'Christmas & New Year (Ultimate Shutdown)',
        tier: 3,
        tierLabel: 'Tier 3 · Ultimate Shutdown',
      });
    } else if (preXmasWorkDays.length >= 1) {
      // Tier 2: 1–2 pre-Christmas working days + Twixmas (4–5 working days -> 11–12 days off)
      addCandidateSpan(xmasMonIso, `${year}-12-31`, {
        customLabel: 'Christmas & New Year (Balanced Stretch)',
        tier: 2,
        tierLabel: 'Tier 2 · Balanced Stretch',
      });
      // Tier 3: preceding Monday + Christmas week + Twixmas
      addCandidateSpan(prevWeekMonIso, `${year}-12-31`, {
        customLabel: 'Christmas & New Year (Ultimate Shutdown)',
        tier: 3,
        tierLabel: 'Tier 3 · Ultimate Shutdown',
      });
    } else {
      // Dec 25 is Monday: Tier 2 takes Thu+Fri before Christmas + Twixmas; Tier 3 takes full prior week + Twixmas
      addCandidateSpan(isoOfEpochDay(xmasMonEpoch - 4), `${year}-12-31`, {
        customLabel: 'Christmas & New Year (Balanced Stretch)',
        tier: 2,
        tierLabel: 'Tier 2 · Balanced Stretch',
      });
      addCandidateSpan(prevWeekMonIso, `${year}-12-31`, {
        customLabel: 'Christmas & New Year (Ultimate Shutdown)',
        tier: 3,
        tierLabel: 'Tier 3 · Ultimate Shutdown',
      });
    }

    // Cross-year (or post-New-Year for non-Jan leave years) extension into the first working week of Jan `year + 1`:
    // e.g. 2030->2031 where Wed 1 Jan is a BH and Thu–Fri 2–3 Jan bridge straight into Sat–Sun 4–5 Jan.
    const jan1Parts = calendarParts(`${year + 1}-01-01`);
    if (jan1Parts) {
      const jan1Wd = utcMidnight(`${year + 1}-01-01`).getUTCDay(); // 0=Sun..6=Sat
      // If Jan 1 is Mon..Thu (1..4), the Friday of that week is 1..4 days after Jan 1.
      if (jan1Wd >= 1 && jan1Wd <= 4) {
        const janFriIso = isoOfEpochDay(jan1Parts.epoch + (5 - jan1Wd));
        const crossesBoundary = janFriIso > yearEndIso;
        if (!crossesBoundary || allowCrossYearBridges) {
          addCandidateSpan(`${year}-12-25`, janFriIso, {
            customLabel: 'Christmas & New Year (New Year Bridge)',
            tier: 1,
            tierLabel: crossesBoundary ? 'Cross-Year Bridge' : 'Tier 1 · New Year Bridge',
            allowNextYearDays: crossesBoundary,
          });
          if (preXmasWorkDays.length >= 1) {
            addCandidateSpan(xmasMonIso, janFriIso, {
              customLabel: 'Christmas & New Year (Cross-Year Shutdown)',
              tier: 2,
              tierLabel: crossesBoundary ? 'Cross-Year Shutdown' : 'Tier 2 · New Year Shutdown',
              allowNextYearDays: crossesBoundary,
            });
          }
        }
      }
    }
  }

  // Filter out candidates in the past when `asOfDate` is in the leave year
  if (activeAsOfIso) {
    for (const [key, cand] of candidateMap.entries()) {
      if (cand.endDate < activeAsOfIso || cand.workDays.some(d => d < activeAsOfIso)) {
        candidateMap.delete(key);
      }
    }
  }

  // Integrate birthday day off
  if (canUseBirthday && birthdayWindow && birthdayWindow.eligibleDates.length > 0) {
    const validEligibleDates = activeAsOfIso
      ? birthdayWindow.eligibleDates.filter(d => d >= activeAsOfIso)
      : birthdayWindow.eligibleDates;
    const eligibleSet = new Set(validEligibleDates);

    // Find candidate bridges that contain an eligible birthday working day
    const matchingCandidates = [...candidateMap.values()].filter(c =>
      c.workDays.some(d => eligibleSet.has(d)),
    );

    if (matchingCandidates.length > 0 && (birthdayRule !== 'anytime' || birthdayWindow.birthdayIso)) {
      matchingCandidates.sort((a, b) => {
        const aHasExact = birthdayWindow.birthdayIso && a.workDays.includes(birthdayWindow.birthdayIso) ? 1 : 0;
        const bHasExact = birthdayWindow.birthdayIso && b.workDays.includes(birthdayWindow.birthdayIso) ? 1 : 0;
        if (aHasExact !== bHasExact) return bHasExact - aHasExact;
        return b.totalDaysOff / b.workDays.length - a.totalDaysOff / a.workDays.length;
      });
      const primary = matchingCandidates[0];
      const matchDate =
        (birthdayWindow.birthdayIso && primary.workDays.includes(birthdayWindow.birthdayIso)
          ? birthdayWindow.birthdayIso
          : primary.workDays.find(d => eligibleSet.has(d))) ?? primary.workDays[0];
      for (const cand of matchingCandidates) {
        if (cand.workDays.includes(matchDate) && matchDate <= yearEndIso) {
          cand.usesBirthdayDay = true;
          cand.birthdayDayDate = matchDate;
          cand.leaveDaysRequired = Math.max(0, cand.workDays.length - cand.nextYearWorkDays.length - 1);
        }
      }
    } else if (birthdayRule === 'anytime' && !birthdayWindow.birthdayIso && validEligibleDates.length > 0) {
      // Floating 'anytime' rule with no specific birthday date set: apply to best Tier 1 bridge
      const allCandidates = [...candidateMap.values()]
        .filter(c => (!c.tier || c.tier === 1) && c.workDays.some(d => d <= yearEndIso))
        .sort((a, b) => b.totalDaysOff / b.workDays.length - a.totalDaysOff / a.workDays.length);
      if (allCandidates.length > 0) {
        const best = allCandidates[0];
        best.usesBirthdayDay = true;
        best.birthdayDayDate = best.workDays.find(d => d <= yearEndIso) ?? best.workDays[0];
        best.leaveDaysRequired = Math.max(0, best.workDays.length - best.nextYearWorkDays.length - 1);
      }
    }
  }

  // When planning from after the first month of the leave year and spare allowance exceeds
  // the remaining bank-holiday bridges, emit up to 2 high-efficiency non-bank-holiday stretches
  const yearStartParts = calendarParts(yearStartIso);
  const yearEndParts = calendarParts(yearEndIso);
  const secondMonthStartIso = yearStartParts ? isoOfEpochDay(yearStartParts.epoch + 31) : `${year}-02-01`;
  if (activeAsOfIso && activeAsOfIso >= secondMonthStartIso && planningAllowance > 0 && yearEndParts) {
    const bhBreakDates = new Set<string>();
    for (const cand of candidateMap.values()) {
      for (const d of calendarDays(cand.breakStartDate, cand.breakEndDate)) {
        bhBreakDates.add(d.iso);
      }
    }

    const usedStretchDates = new Set<string>();
    const monthNameOf = (iso: string): string =>
      utcMidnight(iso).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' });

    // 1. Long Weekend Bridge (Fri + Mon across a weekend -> 4 days off for 2 leave days, efficiency 2.0)
    const lwScanEnd = isoOfEpochDay(yearEndParts.epoch - 11);
    for (const day of calendarDays(activeAsOfIso, lwScanEnd)) {
      const wd = utcMidnight(day.iso).getUTCDay();
      if (wd !== 5) continue; // look for Friday
      const friParts = calendarParts(day.iso);
      if (!friParts) continue;
      const satIso = isoOfEpochDay(friParts.epoch + 1);
      const sunIso = isoOfEpochDay(friParts.epoch + 2);
      const monIso = isoOfEpochDay(friParts.epoch + 3);
      if (monIso > yearEndIso) break;
      const monParts = calendarParts(monIso);
      if (avoidMonthsSet.has(friParts.month) || (monParts && avoidMonthsSet.has(monParts.month))) continue;

      const spanIsos = [day.iso, satIso, sunIso, monIso];
      if (
        spanIsos.some(d => allBhSet.has(d) || bookedDatesSet.has(d) || bhBreakDates.has(d))
      ) {
        continue;
      }

      const workDays = [day.iso, monIso];
      const workSet = new Set(workDays);
      let breakStartEpoch = friParts.epoch;
      while (isNonWorkingOrBooked(isoOfEpochDay(breakStartEpoch - 1), workSet)) {
        breakStartEpoch--;
      }
      let breakEndEpoch = friParts.epoch + 3;
      while (isNonWorkingOrBooked(isoOfEpochDay(breakEndEpoch + 1), workSet)) {
        breakEndEpoch++;
      }
      const breakStartDate = isoOfEpochDay(breakStartEpoch);
      const breakEndDate = isoOfEpochDay(breakEndEpoch);
      const returnToWorkDate = isoOfEpochDay(breakEndEpoch + 1);
      const totalDaysOff = breakEndEpoch - breakStartEpoch + 1;

      candidateMap.set(`${day.iso}:${monIso}`, {
        customId: `rem_long_weekend_${day.iso}`,
        clusterId: 'rem_long_weekend',
        startDate: day.iso,
        endDate: monIso,
        workDays,
        nextYearWorkDays: [],
        breakStartDate,
        breakEndDate,
        returnToWorkDate,
        totalDaysOff,
        incrementalDaysOff: totalDaysOff,
        extendsBookedHoliday: false,
        bankHolidayNames: [],
        label: `${monthNameOf(day.iso)} Long Weekend`,
        tier: 1,
        tierLabel: '2-Day Weekend Bridge',
        usesBirthdayDay: false,
        leaveDaysRequired: 2,
      });
      for (const d of calendarDays(breakStartDate, breakEndDate)) {
        usedStretchDates.add(d.iso);
      }
      break;
    }

    // 2. Full Week Nine-Day Break (Mon..Fri between two weekends -> 9 days off for 5 leave days, efficiency 1.8)
    const weekScanEnd = isoOfEpochDay(yearEndParts.epoch - 13);
    for (const day of calendarDays(activeAsOfIso, weekScanEnd)) {
      const wd = utcMidnight(day.iso).getUTCDay();
      if (wd !== 1) continue; // look for Monday
      const monParts = calendarParts(day.iso);
      if (!monParts) continue;
      const friIso = isoOfEpochDay(monParts.epoch + 4);
      if (friIso > yearEndIso) break;

      const weekDays: string[] = [];
      let blocked = false;
      for (let offset = 0; offset <= 4; offset++) {
        const curIso = isoOfEpochDay(monParts.epoch + offset);
        const curParts = calendarParts(curIso);
        if (
          allBhSet.has(curIso) ||
          bookedDatesSet.has(curIso) ||
          bhBreakDates.has(curIso) ||
          usedStretchDates.has(curIso) ||
          (curParts && avoidMonthsSet.has(curParts.month))
        ) {
          blocked = true;
          break;
        }
        weekDays.push(curIso);
      }
      if (blocked || weekDays.length !== 5) continue;

      const workSet = new Set(weekDays);
      let breakStartEpoch = monParts.epoch;
      while (isNonWorkingOrBooked(isoOfEpochDay(breakStartEpoch - 1), workSet)) {
        breakStartEpoch--;
      }
      let breakEndEpoch = monParts.epoch + 4;
      while (isNonWorkingOrBooked(isoOfEpochDay(breakEndEpoch + 1), workSet)) {
        breakEndEpoch++;
      }
      const breakStartDate = isoOfEpochDay(breakStartEpoch);
      const breakEndDate = isoOfEpochDay(breakEndEpoch);
      const returnToWorkDate = isoOfEpochDay(breakEndEpoch + 1);
      const totalDaysOff = breakEndEpoch - breakStartEpoch + 1;

      candidateMap.set(`${day.iso}:${friIso}`, {
        customId: `rem_week_stretch_${day.iso}`,
        clusterId: 'rem_week_stretch',
        startDate: day.iso,
        endDate: friIso,
        workDays: weekDays,
        nextYearWorkDays: [],
        breakStartDate,
        breakEndDate,
        returnToWorkDate,
        totalDaysOff,
        incrementalDaysOff: totalDaysOff,
        extendsBookedHoliday: false,
        bankHolidayNames: [],
        label: `${monthNameOf(day.iso)} 9-Day Week Break`,
        tier: 2,
        tierLabel: '5-Day Week Bridge',
        usesBirthdayDay: false,
        leaveDaysRequired: 5,
      });
      break;
    }
  }

  // Exact Multiple-Choice Knapsack DP over overlapping break clusters.
  // Two candidates conflict if their break spans overlap (prevents double-counting shared weekends/BH).
  const isCandidateEligible = (cand: RawCandidate): boolean => {
    if (!extendBookedHolidays && cand.extendsBookedHoliday) return false;
    if (avoidMonthsSet.size > 0 && cand.workDays.some(d => {
      const p = calendarParts(d);
      return p ? avoidMonthsSet.has(p.month) : false;
    })) {
      return false;
    }
    if (minBreakDays !== null && cand.totalDaysOff < minBreakDays) return false;
    if (maxBreakDays !== null && cand.totalDaysOff > maxBreakDays) return false;
    return true;
  };

  const scoreCandidate = (cand: RawCandidate): number => {
    const totalLeaveBooked = Math.max(1, cand.leaveDaysRequired + cand.nextYearWorkDays.length);
    let score: number;
    if (optimizeFor === 'best_value') {
      // Best-value mode: reward efficiency surplus above a 1.8x baseline across ALL days booked
      // (including any next-year days), so 21 Dec–5 Jan (5d + 2d next yr -> 16 off) beats stopping
      // on 1 Jan (5d -> 12 off) and beats stretching to 10d -> 19 off, without double-penalising.
      const surplus = cand.incrementalDaysOff - totalLeaveBooked * 1.8;
      score =
        Math.round(surplus * 200) +
        Math.round((cand.incrementalDaysOff / totalLeaveBooked) * 120) +
        cand.incrementalDaysOff * 10;
    } else {
      // Max-days mode: maximise incremental days off gained, charging a 1-day baseline (100 pts)
      // for each next-year day borrowed so cross-year extensions only win when they add >=2x days.
      score = cand.incrementalDaysOff * 100;
      score += Math.round((cand.incrementalDaysOff / totalLeaveBooked) * 12);
      if (cand.nextYearWorkDays.length > 0) {
        score -= cand.nextYearWorkDays.length * 100;
      }
    }
    if (cand.leaveDaysRequired === 0) score += 2000;

    // Prioritise using carried-in days before their expiry date when an expiry month is set
    if (carryOverExpiryIso && carriedInDays > 0) {
      const beforeExpiry = cand.workDays.filter(d => d <= carryOverExpiryIso).length;
      if (beforeExpiry > 0) {
        score += Math.min(beforeExpiry, carriedInDays) * 150;
      }
    }

    // Strategy bias
    if (bias === 'long_christmas') {
      if (cand.label.includes('Christmas')) {
        if (cand.tier === 3) score += 1400;
        else if (cand.tier === 2) score += 700;
        else score += 300;
      }
    } else if (bias === 'long_easter') {
      if (cand.label.includes('Easter')) {
        if (cand.tier === 3) score += 1400;
        else score += 400;
      }
    } else if (bias === 'summer_focus') {
      const month = parseInt(cand.startDate.slice(5, 7), 10);
      if (month >= 5 && month <= 8) score += Math.max(1, cand.leaveDaysRequired) * 350;
    }

    // Break style preference
    if (breakStyle === 'long_breaks') {
      if (cand.totalDaysOff >= 12) score += 550;
      else if (cand.totalDaysOff >= 9) score += 280;
      else if (cand.totalDaysOff <= 4) score -= 120;
    } else if (breakStyle === 'short_breaks') {
      if (cand.totalDaysOff <= 9) score += 260;
      if (cand.totalDaysOff <= 5) score += 120;
      if (cand.totalDaysOff >= 12) score -= 220;
    }

    // Preferred months boost (scaled per leave day so preferred months win evenly across bridge sizes)
    if (preferredMonthsSet.size > 0) {
      const hitsPreferred = cand.workDays.some(d => {
        const p = calendarParts(d);
        return p ? preferredMonthsSet.has(p.month) : false;
      });
      if (hitsPreferred) score += Math.max(1, cand.leaveDaysRequired) * 250;
    }

    return score;
  };

  const eligibleCandidates = [...candidateMap.values()]
    .filter(isCandidateEligible)
    .sort((a, b) => a.breakStartDate.localeCompare(b.breakStartDate) || a.startDate.localeCompare(b.startDate));

  // Partition into connected clusters of overlapping [breakStartDate, breakEndDate] intervals
  const clusters: RawCandidate[][] = [];
  let currentCluster: RawCandidate[] = [];
  let currentMaxEnd = '';
  for (const cand of eligibleCandidates) {
    if (currentCluster.length === 0 || cand.breakStartDate <= currentMaxEnd) {
      currentCluster.push(cand);
      if (cand.breakEndDate > currentMaxEnd) currentMaxEnd = cand.breakEndDate;
    } else {
      clusters.push(currentCluster);
      currentCluster = [cand];
      currentMaxEnd = cand.breakEndDate;
    }
  }
  if (currentCluster.length > 0) clusters.push(currentCluster);

  const selectedKeys = new Set<string>();
  const usedWorkDays = new Set<string>();
  let recommendedLeaveDays = 0;
  let recommendedNextYearLeaveDays = 0;
  let recommendedTotalDaysOff = 0;
  let recommendedUsesBirthday = false;
  let buyRecommendation: BuyLeaveRecommendation | null = null;

  const toPublicBridge = (cand: RawCandidate, idx: number, recommended: boolean): OptimalHolidayBridge => {
    const workingDaysBooked = cand.workDays.length;
    const efficiency = Math.round((cand.totalDaysOff / workingDaysBooked) * 100) / 100;
    return {
      id: cand.customId ?? `bridge-${year}-${idx}-${cand.startDate}-${cand.endDate}`,
      ...(cand.clusterId ? { clusterId: cand.clusterId } : {}),
      label: cand.label,
      startDate: cand.startDate,
      endDate: cand.endDate,
      breakStartDate: cand.breakStartDate,
      breakEndDate: cand.breakEndDate,
      datesToBook: cand.workDays,
      ...(cand.nextYearWorkDays.length > 0 ? { datesToBookNextYear: cand.nextYearWorkDays } : {}),
      returnToWorkDate: cand.returnToWorkDate,
      ...(cand.tier ? { tier: cand.tier } : {}),
      ...(cand.tierLabel ? { tierLabel: cand.tierLabel } : {}),
      leaveDaysRequired: cand.leaveDaysRequired,
      ...(cand.nextYearWorkDays.length > 0 ? { nextYearLeaveDays: cand.nextYearWorkDays.length } : {}),
      workingDaysBooked,
      totalDaysOff: cand.totalDaysOff,
      efficiency,
      usesBirthdayDay: cand.usesBirthdayDay,
      ...(cand.birthdayDayDate ? { birthdayDayDate: cand.birthdayDayDate } : {}),
      bankHolidayNames: cand.bankHolidayNames,
      recommended,
    };
  };

  if (clusters.length > 0) {
    const baseBudgetCap = Math.max(0, Math.floor(planningAllowance));
    const extraBuyCap = policy.canBuyLeave && policy.maxBuyDays > 0 ? policy.maxBuyDays : 0;
    const budgetCap = baseBudgetCap + extraBuyCap;
    const width = budgetCap + 1;
    // dpScore[bday][cost] = best score; choice[clusterIdx][bday][cost] = chosen candidate or null
    let prevScore: [number[], number[]] = [
      new Array<number>(width).fill(-Infinity),
      new Array<number>(width).fill(-Infinity),
    ];
    prevScore[0][0] = 0;

    const backtrace: Array<[Array<RawCandidate | null>, Array<RawCandidate | null>]> = [];

    for (const cluster of clusters) {
      const nextScore: [number[], number[]] = [
        [...prevScore[0]],
        [...prevScore[1]],
      ];
      const nextChoice: [Array<RawCandidate | null>, Array<RawCandidate | null>] = [
        new Array<RawCandidate | null>(width).fill(null),
        new Array<RawCandidate | null>(width).fill(null),
      ];

      for (const cand of cluster) {
        const cost = cand.leaveDaysRequired;
        if (cost > budgetCap) continue;
        const val = scoreCandidate(cand);
        const usesBday = cand.usesBirthdayDay ? 1 : 0;

        for (let prevBday = 0; prevBday <= 1; prevBday++) {
          const nextBday = prevBday + usesBday;
          if (nextBday > 1) continue;
          for (let prevCost = 0; prevCost + cost <= budgetCap; prevCost++) {
            const base = prevScore[prevBday][prevCost];
            if (base === -Infinity) continue;
            const totalScore = base + val;
            const targetCost = prevCost + cost;
            if (totalScore > nextScore[nextBday][targetCost]) {
              nextScore[nextBday][targetCost] = totalScore;
              nextChoice[nextBday][targetCost] = cand;
            }
          }
        }
      }

      prevScore = nextScore;
      backtrace.push(nextChoice);
    }

    const reconstruct = (maxCost: number): { chosen: RawCandidate[]; score: number; daysOff: number } => {
      let bestScore = -Infinity;
      let bestBday = 0;
      let bestCost = 0;
      for (let bday = 0; bday <= 1; bday++) {
        for (let cost = 0; cost <= maxCost; cost++) {
          if (prevScore[bday][cost] > bestScore) {
            bestScore = prevScore[bday][cost];
            bestBday = bday;
            bestCost = cost;
          }
        }
      }
      let curBday = bestBday;
      let curCost = bestCost;
      const chosen: RawCandidate[] = [];
      for (let i = clusters.length - 1; i >= 0; i--) {
        const picked = backtrace[i][curBday][curCost];
        if (picked) {
          chosen.push(picked);
          curCost -= picked.leaveDaysRequired;
          if (picked.usesBirthdayDay) curBday -= 1;
        }
      }
      const daysOff = chosen.reduce((sum, c) => sum + c.incrementalDaysOff, 0);
      return { chosen, score: bestScore, daysOff };
    };

    const baseResult = reconstruct(baseBudgetCap);
    for (const cand of baseResult.chosen) {
      selectedKeys.add(`${cand.startDate}:${cand.endDate}`);
      for (const d of cand.workDays) usedWorkDays.add(d);
      recommendedLeaveDays += cand.leaveDaysRequired;
      recommendedNextYearLeaveDays += cand.nextYearWorkDays.length;
      recommendedTotalDaysOff += cand.totalDaysOff;
      if (cand.usesBirthdayDay) recommendedUsesBirthday = true;
    }

    // Evaluate buying 1..maxBuyDays extra leave when employer policy allows it
    if (extraBuyCap > 0) {
      const buyWindow = isBuyLeaveWindowOpen(activeAsOfIso ?? options.asOfDate, year, policy);
      let bestBuy: { k: number; extraDaysOff: number; marginal: number; chosen: RawCandidate[] } | null = null;
      for (let k = 1; k <= extraBuyCap; k++) {
        const bought = reconstruct(baseBudgetCap + k);
        const extraDaysOff = bought.daysOff - baseResult.daysOff;
        if (extraDaysOff <= 0) continue;
        const marginal = Math.round((extraDaysOff / k) * 100) / 100;
        // Only recommend buying days when each bought day unlocks at least 2 days off
        if (marginal < 2) continue;
        if (
          !bestBuy ||
          marginal > bestBuy.marginal ||
          (marginal === bestBuy.marginal && extraDaysOff > bestBuy.extraDaysOff)
        ) {
          bestBuy = { k, extraDaysOff, marginal, chosen: bought.chosen };
        }
      }
      if (bestBuy) {
        const baseKeySet = new Set(baseResult.chosen.map(c => `${c.startDate}:${c.endDate}`));
        const unlockedBridges = bestBuy.chosen
          .filter(c => !baseKeySet.has(`${c.startDate}:${c.endDate}`))
          .sort((a, b) => a.startDate.localeCompare(b.startDate))
          .map((c, idx) => toPublicBridge(c, idx, true));
        const costModel = options.buyLeaveCost;
        const grossCost =
          costModel && Number.isFinite(costModel.grossPerDay) && costModel.grossPerDay > 0
            ? Math.round(costModel.grossPerDay * bestBuy.k * 100) / 100
            : null;
        const rawNet = costModel ? costModel.netCostForDays(bestBuy.k) : null;
        const netCost =
          rawNet !== null && Number.isFinite(rawNet) && rawNet > 0
            ? Math.round(rawNet * 100) / 100
            : null;
        const netCostPerDayOff =
          netCost !== null && bestBuy.extraDaysOff > 0
            ? Math.round((netCost / bestBuy.extraDaysOff) * 100) / 100
            : null;
        buyRecommendation = {
          daysToBuy: bestBuy.k,
          extraDaysOff: bestBuy.extraDaysOff,
          marginalEfficiency: bestBuy.marginal,
          grossCost,
          netCost,
          netCostPerDayOff,
          windowOpen: buyWindow.open,
          windowNote: buyWindow.windowNote,
          unlockedBridges,
        };
      }
    }
  }

  // The benefit is still usable when no affordable selected bridge used it.
  if (!recommendedUsesBirthday && birthdayWindow) {
    // Create a standalone 1-day Birthday Day Off Break
    const unbookedEligible = birthdayWindow.eligibleDates.filter(d => {
      if (activeAsOfIso && d < activeAsOfIso) return false;
      if (bookedDatesSet.has(d) || usedWorkDays.has(d)) return false;
      const p = calendarParts(d);
      if (p && avoidMonthsSet.has(p.month)) return false;
      return true;
    });
    if (unbookedEligible.length > 0) {
      const isMonOrFri = (iso: string) => {
        const wd = utcMidnight(iso).getUTCDay();
        return wd === 1 || wd === 5;
      };
      const chosenDate =
        (birthdayWindow.birthdayIso &&
        unbookedEligible.includes(birthdayWindow.birthdayIso) &&
        isMonOrFri(birthdayWindow.birthdayIso)
          ? birthdayWindow.birthdayIso
          : unbookedEligible.find(isMonOrFri) ??
            (birthdayWindow.birthdayIso && unbookedEligible.includes(birthdayWindow.birthdayIso)
              ? birthdayWindow.birthdayIso
              : unbookedEligible[0]));

      const parts = calendarParts(chosenDate);
      if (parts) {
        const singleSet = new Set([chosenDate]);
        let breakStartEpoch = parts.epoch;
        while (isNonWorkingOrBooked(isoOfEpochDay(breakStartEpoch - 1), singleSet)) {
          breakStartEpoch--;
        }
        let breakEndEpoch = parts.epoch;
        while (isNonWorkingOrBooked(isoOfEpochDay(breakEndEpoch + 1), singleSet)) {
          breakEndEpoch++;
        }
        const breakStartDate = isoOfEpochDay(breakStartEpoch);
        const breakEndDate = isoOfEpochDay(breakEndEpoch);
        const returnToWorkDate = isoOfEpochDay(breakEndEpoch + 1);
        const totalDaysOff = breakEndEpoch - breakStartEpoch + 1;
        const bhDatesInBreak: string[] = [];
        for (let ep = breakStartEpoch; ep <= breakEndEpoch; ep++) {
          const iso = isoOfEpochDay(ep);
          if (allBhSet.has(iso)) bhDatesInBreak.push(iso);
        }
        const bankHolidayNames = [...new Set(bhDatesInBreak.map(d => allBhMap[d] || 'Bank Holiday'))];

        const key = `${chosenDate}:${chosenDate}`;
        selectedKeys.add(key);
        recommendedUsesBirthday = true;
        recommendedTotalDaysOff += totalDaysOff;
        candidateMap.set(key, {
          startDate: chosenDate,
          endDate: chosenDate,
          workDays: [chosenDate],
          nextYearWorkDays: [],
          breakStartDate,
          breakEndDate,
          returnToWorkDate,
          totalDaysOff,
          incrementalDaysOff: totalDaysOff,
          extendsBookedHoliday: false,
          bankHolidayNames,
          label: 'Birthday Day Off Break',
          usesBirthdayDay: true,
          birthdayDayDate: chosenDate,
          leaveDaysRequired: 0,
        });
      }
    }
  }

  // Allowance no bridge can use goes on the working days that lengthen an anchored
  // break (bank holiday, recommended bridge, or booked leave if extendBookedHolidays
  // is enabled), prioritising highest marginal days gained rather than raw block length.
  let spareAllowance = Math.max(0, Math.floor(planningAllowance - recommendedLeaveDays));
  if (spareAllowance > 0) {
    const planned = new Set<string>();
    const selectedBreakDates = new Set<string>();
    for (const key of selectedKeys) {
      const cand = candidateMap.get(key);
      if (!cand) continue;
      for (const d of cand.workDays) planned.add(d);
      for (const d of calendarDays(cand.breakStartDate, cand.breakEndDate)) selectedBreakDates.add(d.iso);
    }
    const isAnchorDay = (iso: string): boolean =>
      allBhSet.has(iso) ||
      planned.has(iso) ||
      (extendBookedHolidays && bookedDatesSet.has(iso) && !sickDatesSet.has(iso));
    const blockAround = (epoch: number): { start: number; end: number } => {
      let start = epoch;
      while (isNonWorkingOrBooked(isoOfEpochDay(start - 1), planned)) start--;
      let end = epoch;
      while (isNonWorkingOrBooked(isoOfEpochDay(end + 1), planned)) end++;
      return { start, end };
    };
    const anchoredSpanLength = (epoch: number): number => {
      const iso = isoOfEpochDay(epoch);
      if (!isNonWorkingOrBooked(iso, planned)) return 0;
      const { start, end } = blockAround(epoch);
      for (let ep = start; ep <= end; ep++) {
        if (isAnchorDay(isoOfEpochDay(ep))) return end - start + 1;
      }
      return 0;
    };

    const extensionDays: string[] = [];
    const scanStart = activeAsOfIso ?? yearStartIso;
    const minSpendInYear = Math.max(0, Math.floor(planningAllowance) - policy.maxCarryOverDays);
    let spentSoFar = recommendedLeaveDays;
    while (spareAllowance > 0) {
      let best: { iso: string; gain: number; preferred: number; lengthPref: number } | null = null;
      for (const day of calendarDays(scanStart, yearEndIso)) {
        if (day.weekend || allBhSet.has(day.iso) || bookedDatesSet.has(day.iso) || planned.has(day.iso)) continue;
        const parts = calendarParts(day.iso);
        if (!parts || avoidMonthsSet.has(parts.month)) continue;
        const leftAnchored = anchoredSpanLength(parts.epoch - 1);
        const rightAnchored = anchoredSpanLength(parts.epoch + 1);
        planned.add(day.iso);
        const { start, end } = blockAround(parts.epoch);
        planned.delete(day.iso);
        let anchored = false;
        let touchesBooked = false;
        for (let ep = start; ep <= end; ep++) {
          const epIso = isoOfEpochDay(ep);
          if (ep !== parts.epoch && isAnchorDay(epIso)) anchored = true;
          if (nonSickBookedDates.has(epIso)) touchesBooked = true;
        }
        if (!anchored) continue;
        if (!extendBookedHolidays && touchesBooked) continue;
        const length = end - start + 1;
        if (minBreakDays !== null && length < minBreakDays) continue;
        if (maxBreakDays !== null && length > maxBreakDays) continue;
        const gain = Math.max(1, length - (leftAnchored + rightAnchored));
        const preferred = preferredMonthsSet.has(parts.month) ? 1 : 0;
        const lengthPref = breakStyle === 'long_breaks' ? length : -length;
        if (
          !best ||
          gain > best.gain ||
          (gain === best.gain && preferred > best.preferred) ||
          (gain === best.gain && preferred === best.preferred && lengthPref > best.lengthPref)
        ) {
          best = { iso: day.iso, gain, preferred, lengthPref };
        }
      }
      if (!best) break;
      // In best-value mode, or when remaining spare days can safely carry over into next leave year,
      // don't burn them on low-return (1x) padding.
      if (
        (optimizeFor === 'best_value' && best.gain < 2) ||
        (policy.maxCarryOverDays > 0 && spentSoFar >= minSpendInYear && best.gain < 2)
      ) {
        break;
      }
      extensionDays.push(best.iso);
      planned.add(best.iso);
      spentSoFar++;
      spareAllowance--;
    }

    // Days that ended up in the same break are booked as one extension.
    const groups = new Map<number, string[]>();
    for (const iso of extensionDays) {
      const parts = calendarParts(iso);
      if (!parts) continue;
      const { start } = blockAround(parts.epoch);
      groups.set(start, [...(groups.get(start) ?? []), iso]);
    }
    for (const days of groups.values()) {
      const workDays = [...days].sort();
      const startDate = workDays[0];
      const endDate = workDays[workDays.length - 1];
      const startParts = calendarParts(startDate);
      if (!startParts) continue;
      const { start, end } = blockAround(startParts.epoch);
      const breakStartDate = isoOfEpochDay(start);
      const breakEndDate = isoOfEpochDay(end);
      const bhDatesInBreak: string[] = [];
      for (let ep = start; ep <= end; ep++) {
        const iso = isoOfEpochDay(ep);
        if (allBhSet.has(iso)) bhDatesInBreak.push(iso);
      }
      const bankHolidayNames = [...new Set(bhDatesInBreak.map(d => allBhMap[d] || 'Bank Holiday'))];
      const baseLabel = deriveBridgeLabel(startDate, breakStartDate, breakEndDate, bhDatesInBreak);
      const label =
        baseLabel === 'Holiday Bridge'
          ? `Extend Break from ${formatUkDate(breakStartDate)}`
          : `Extend ${baseLabel.replace(/ Bridge$/, ' Break')}`;
      const totalDaysOff = end - start + 1;
      // A break around a recommended bridge is already in the total; only the
      // days this adds are new. A break around booked leave counts whole.
      const overlapsSelected = [...selectedBreakDates].some(d => d >= breakStartDate && d <= breakEndDate);

      const key = `${startDate}:${endDate}`;
      selectedKeys.add(key);
      recommendedLeaveDays += workDays.length;
      recommendedTotalDaysOff += overlapsSelected ? workDays.length : totalDaysOff;
      candidateMap.set(key, {
        customId: `extend_break_${startDate}`,
        startDate,
        endDate,
        workDays,
        nextYearWorkDays: [],
        breakStartDate,
        breakEndDate,
        returnToWorkDate: isoOfEpochDay(end + 1),
        totalDaysOff,
        incrementalDaysOff: overlapsSelected ? workDays.length : totalDaysOff,
        extendsBookedHoliday: !overlapsSelected,
        bankHolidayNames,
        label,
        tierLabel: 'Spare Allowance Extension',
        usesBirthdayDay: false,
        leaveDaysRequired: workDays.length,
      });
    }
  }

  const bridges: OptimalHolidayBridge[] = [...candidateMap.values()]
    .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.workDays.length - b.workDays.length)
    .map((cand, idx) => toPublicBridge(cand, idx, selectedKeys.has(`${cand.startDate}:${cand.endDate}`)));

  const remainingAllowanceAfterPlan = Math.max(0, availableAllowance - recommendedLeaveDays);
  const recommendedCarryOverDays =
    policy.maxCarryOverDays > 0 ? Math.min(policy.maxCarryOverDays, remainingAllowanceAfterPlan) : 0;

  let carryOverAtRiskDays = 0;
  if (carryOverExpiryIso && carriedInDays > 0) {
    let usedBeforeExpiry = 0;
    for (const hol of existing) {
      if (hol.type === 'sick' || hol.type === 'birthday') continue;
      usedBeforeExpiry += countHolidayDaysInBounds(hol, yearStartIso, carryOverExpiryIso, allBhSet);
    }
    for (const b of bridges) {
      if (!b.recommended) continue;
      for (const d of b.datesToBook) {
        if (d >= yearStartIso && d <= carryOverExpiryIso && d !== b.birthdayDayDate) {
          usedBeforeExpiry++;
        }
      }
    }
    carryOverAtRiskDays = Math.max(0, carriedInDays - usedBeforeExpiry);
  }

  return {
    year,
    bias,
    leaveYearStartIso: yearStartIso,
    leaveYearEndIso: yearEndIso,
    leaveYearLabel,
    bridges,
    recommendedLeaveDays,
    recommendedNextYearLeaveDays,
    recommendedTotalDaysOff,
    recommendedUsesBirthday,
    remainingAllowanceAfterPlan,
    reservedDays,
    carriedInDays,
    carryOverExpiryIso,
    carryOverAtRiskDays,
    recommendedCarryOverDays,
    buyRecommendation,
  };
}

export interface NearbyDateSuggestionOptions {
  startDate: string;
  endDate: string;
  region?: UkHolidayRegion;
  /** Optional explicit/fetched bank holiday dates. */
  bankHolidays?: string[];
  /** Existing holidays (sick days and non-overlapping bookings are avoided). */
  existingHolidays?: readonly UserHoliday[];
  /** Maximum calendar days to shift the start date earlier or later (default: 7). */
  maxShiftDays?: number;
}

export interface NearbyDateSuggestion {
  /** First working day to book (`YYYY-MM-DD`). */
  startDate: string;
  /** Last working day to book (`YYYY-MM-DD`). */
  endDate: string;
  /** First calendar day off including attached weekends/bank holidays. */
  breakStartDate: string;
  /** Last calendar day off including attached weekends/bank holidays. */
  breakEndDate: string;
  leaveDays: number;
  totalDaysOff: number;
  efficiency: number;
  /** Calendar day shift relative to the original first working day (negative = earlier, positive = later). */
  shiftDays: number;
  /** Human-readable explanation of why these nearby dates are a better deal. */
  reason: string;
}

/**
 * Checks whether shifting a planned or booked holiday by up to `maxShiftDays` (default ±7 days)
 * yields a meaningfully better deal (more days off for the same leave, fewer leave days for
 * nearly the same break, or +1 day bridging into ≥3 extra days off).
 */
export function suggestBetterNearbyDates(
  options: NearbyDateSuggestionOptions,
): NearbyDateSuggestion | null {
  const startParts = calendarParts(options.startDate);
  const endParts = calendarParts(options.endDate);
  if (!startParts || !endParts || endParts.epoch < startParts.epoch) return null;
  const maxShiftDays = Math.max(1, Math.min(14, Math.floor(options.maxShiftDays ?? 7)));
  const region = options.region ?? 'england-and-wales';

  const bhSet = new Set<string>();
  for (const y of new Set([startParts.year - 1, startParts.year, endParts.year, endParts.year + 1])) {
    for (const d of resolveBankHolidaysForYear(y, region, options.bankHolidays).dates) bhSet.add(d);
  }
  const isWeekendOrBh = (iso: string): boolean => {
    const wd = utcMidnight(iso).getUTCDay();
    return wd === 0 || wd === 6 || bhSet.has(iso);
  };

  // Current working days inside [startDate, endDate]
  const curWorkEpochs: number[] = [];
  for (let ep = startParts.epoch; ep <= endParts.epoch; ep++) {
    if (!isWeekendOrBh(isoOfEpochDay(ep))) curWorkEpochs.push(ep);
  }
  const curLeave = curWorkEpochs.length;
  if (curLeave === 0 || curLeave > 30) return null;

  const firstWorkEpoch = curWorkEpochs[0];
  const lastWorkEpoch = curWorkEpochs[curWorkEpochs.length - 1];

  const expandBreak = (firstEp: number, lastEp: number): { startEp: number; endEp: number } => {
    let s = firstEp;
    while (isWeekendOrBh(isoOfEpochDay(s - 1))) s--;
    let e = lastEp;
    while (isWeekendOrBh(isoOfEpochDay(e + 1))) e++;
    return { startEp: s, endEp: e };
  };

  const curBreak = expandBreak(firstWorkEpoch, lastWorkEpoch);
  const curDaysOff = curBreak.endEp - curBreak.startEp + 1;
  const curEff = curDaysOff / curLeave;

  // Avoid sick days always, and avoid other booked holidays that don't overlap this trip
  const blockedEpochs = new Set<number>();
  for (const hol of options.existingHolidays ?? []) {
    const hs = calendarParts(hol.startDate);
    const he = calendarParts(hol.endDate);
    if (!hs || !he || he.epoch < hs.epoch) continue;
    const overlapsSelf = hol.type !== 'sick' && hs.epoch <= endParts.epoch && he.epoch >= startParts.epoch;
    if (overlapsSelf) continue;
    for (let ep = hs.epoch; ep <= he.epoch; ep++) {
      if (!isWeekendOrBh(isoOfEpochDay(ep))) blockedEpochs.add(ep);
    }
  }

  const targetCounts = [curLeave, ...(curLeave >= 3 ? [curLeave - 1] : []), curLeave + 1];
  let best: (NearbyDateSuggestion & { score: number }) | null = null;

  const scanMin = curBreak.startEp - maxShiftDays;
  const scanMax = firstWorkEpoch + maxShiftDays;

  for (const targetLeave of targetCounts) {
    for (let candStart = scanMin; candStart <= scanMax; candStart++) {
      if (candStart === firstWorkEpoch && targetLeave === curLeave) continue;
      // Candidate must begin on a working day
      if (isWeekendOrBh(isoOfEpochDay(candStart))) continue;

      const workEps: number[] = [];
      let blocked = false;
      for (let ep = candStart; workEps.length < targetLeave && ep <= candStart + targetLeave * 3 + 10; ep++) {
        if (isWeekendOrBh(isoOfEpochDay(ep))) continue;
        if (blockedEpochs.has(ep)) {
          blocked = true;
          break;
        }
        workEps.push(ep);
      }
      if (blocked || workEps.length !== targetLeave) continue;

      const candFirst = workEps[0];
      const candLast = workEps[workEps.length - 1];
      const candBreak = expandBreak(candFirst, candLast);
      const breakShift = candBreak.startEp - curBreak.startEp;
      if (Math.abs(breakShift) > maxShiftDays) continue;
      const candDaysOff = candBreak.endEp - candBreak.startEp + 1;
      const candEff = candDaysOff / targetLeave;

      // Must meaningfully improve on the current choice
      const sameLeaveBetter =
        targetLeave === curLeave &&
        (candDaysOff >= curDaysOff + 2 || (candDaysOff >= curDaysOff + 1 && candEff >= curEff + 0.15));
      const fewerLeaveBetter =
        targetLeave === curLeave - 1 &&
        candDaysOff >= curDaysOff - 1 &&
        candEff >= curEff + 0.1;
      const oneMoreBigJump =
        targetLeave === curLeave + 1 &&
        candDaysOff - curDaysOff >= 3 &&
        candEff >= curEff + 0.1;

      if (!sameLeaveBetter && !fewerLeaveBetter && !oneMoreBigJump) continue;

      const score =
        (fewerLeaveBetter ? 260 : 0) +
        (candDaysOff - curDaysOff) * 45 +
        (candEff - curEff) * 160 -
        Math.abs(breakShift) * 6;

      if (!best || score > best.score) {
        const shiftText =
          breakShift === 0
            ? 'Adjust dates'
            : breakShift < 0
              ? `Shift ${Math.abs(breakShift)} ${Math.abs(breakShift) === 1 ? 'day' : 'days'} earlier`
              : `Shift ${breakShift} ${breakShift === 1 ? 'day' : 'days'} later`;
        const effStr = `${(Math.round(candEff * 10) / 10).toFixed(1)}×`;
        const benefit = fewerLeaveBetter
          ? `saves 1 day of leave (${candDaysOff} days off, ${effStr})`
          : sameLeaveBetter
            ? `+${candDaysOff - curDaysOff} extra days off for the same leave (${effStr})`
            : `+1 leave day adds +${candDaysOff - curDaysOff} days off (${effStr})`;

        best = {
          startDate: isoOfEpochDay(candFirst),
          endDate: isoOfEpochDay(candLast),
          breakStartDate: isoOfEpochDay(candBreak.startEp),
          breakEndDate: isoOfEpochDay(candBreak.endEp),
          leaveDays: targetLeave,
          totalDaysOff: candDaysOff,
          efficiency: Math.round(candEff * 100) / 100,
          shiftDays: breakShift,
          reason: `${shiftText}: ${benefit}`,
          score,
        };
      }
    }
  }

  if (!best) return null;
  const { score: _score, ...suggestion } = best;
  return suggestion;
}
