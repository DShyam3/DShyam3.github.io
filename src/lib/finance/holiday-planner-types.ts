/**
 * Types and label constants of the optimal annual-leave bridge planner.
 *
 * Pure; see docs/finance/PLAN.md 7.I.
 */

import type { UkHolidayRegion } from './holiday-bank';
import type { BirthdayDate, BirthdayLeaveRule, LeavePolicy, UserHoliday } from './holiday-core';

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
