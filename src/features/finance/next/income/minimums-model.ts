/**
 * A job set against this tax year's UK legal minimums: pay against the
 * National Living Wage, days off against statutory leave, pension against the
 * auto-enrolment minimum. Rules over settings, nothing generated.
 */
import { UK_AUTO_ENROLMENT } from '@/lib/finance/uk-tax-core';
import { UK_RULES_NOW } from '@/lib/finance/uk-tax-years';

export const UK_MINIMUMS = {
  /** National Living Wage, 21 and over. */
  hourlyWage: UK_RULES_NOW.livingWage,
  /** Statutory leave is 5.6 weeks, at most 28 days; bank holidays may count toward it. */
  leaveWeeks: 5.6,
  leaveCapDays: 28,
  /** Auto-enrolment shares of qualifying earnings: the employer's, and both together. */
  employerPensionShare: 0.03,
  totalPensionShare: 0.08,
} as const;

/** Paid days in a salaried year: 52 weeks of 5 days, leave included, because a salary pays for it. */
export const PAID_DAYS_A_YEAR = 260;
/** Statutory leave for a five-day week, bank holidays included. */
export const MINIMUM_LEAVE_DAYS = Math.min(UK_MINIMUMS.leaveWeeks * 5, UK_MINIMUMS.leaveCapDays);
/** Bank holidays in a usual England & Wales year. */
export const USUAL_BANK_HOLIDAYS = 8;
/** The statutory minimum as people are offered it: days to book, on top of the bank holidays. */
export const MINIMUM_LEAVE_BEFORE_BANK_HOLIDAYS = MINIMUM_LEAVE_DAYS - USUAL_BANK_HOLIDAYS;

const finite = (n: number) => (Number.isFinite(n) ? n : 0);
const pence = (n: number) => Math.round(n * 100) / 100;

/** The part of a salary auto-enrolment minimums are a share of. */
export const qualifyingEarnings = (salary: number): number =>
  Math.max(0, Math.min(finite(salary), UK_AUTO_ENROLMENT.upperQualifyingEarnings) - UK_AUTO_ENROLMENT.lowerQualifyingEarnings);

export interface MinimumsInput {
  salary: number;
  hoursPerDay: number;
  /** Paid leave a year, bank holidays not counted. */
  leaveDays: number;
  bankHolidays: number;
  /** Shares of the whole salary, as settings hold them. */
  personalPensionPercent: number;
  employerPensionPercent: number;
}

export interface MinimumRow {
  key: 'hourly' | 'yearly' | 'leave' | 'employer' | 'total';
  label: string;
  unit: 'gbp' | 'days';
  minimum: number;
  yours: number;
  /** Yours less the minimum; below zero is under the legal floor. */
  gap: number;
  /** What the extra is worth a year, in pounds, where that means something. */
  worth?: number;
}

/**
 * One row per minimum. A missing or zero day length is no basis for an hourly
 * rate, so pay rows are left out; below the auto-enrolment trigger, so are the
 * pension rows. Assumes a five-day week, as the rest of the finance settings do.
 */
export const compareToMinimums = (m: MinimumsInput): MinimumRow[] => {
  const salary = Math.max(0, finite(m.salary));
  const hours = finite(m.hoursPerDay);
  const dayRate = salary / PAID_DAYS_A_YEAR;
  const qe = qualifyingEarnings(salary);
  const row = (key: MinimumRow['key'], label: string, unit: MinimumRow['unit'], minimum: number, yours: number, worth?: number): MinimumRow => ({
    key, label, unit, minimum, yours, gap: pence(yours - minimum), ...(worth !== undefined ? { worth } : {}),
  });

  const rows: MinimumRow[] = [];
  if (hours > 0) {
    const paidHours = PAID_DAYS_A_YEAR * hours;
    rows.push(row('hourly', 'Pay an hour', 'gbp', UK_MINIMUMS.hourlyWage, pence(salary / paidHours)));
    rows.push(row('yearly', 'Pay a year', 'gbp', pence(UK_MINIMUMS.hourlyWage * paidHours), pence(salary)));
  }
  const days = Math.max(0, finite(m.leaveDays)) + Math.max(0, finite(m.bankHolidays));
  const extraDays = days - MINIMUM_LEAVE_DAYS;
  rows.push(row('leave', 'Days off, with bank holidays', 'days', MINIMUM_LEAVE_DAYS, days, extraDays > 0 ? pence(extraDays * dayRate) : undefined));
  // Below the earnings trigger an employer has no duty to enrol, so there is no pension floor to show.
  if (salary < UK_AUTO_ENROLMENT.earningsTrigger) return rows;
  const employer = pence((salary * Math.max(0, finite(m.employerPensionPercent))) / 100);
  const minEmployer = pence(qe * UK_MINIMUMS.employerPensionShare);
  rows.push(row('employer', 'Employer pension', 'gbp', minEmployer, employer));
  const total = pence((salary * (Math.max(0, finite(m.personalPensionPercent)) + Math.max(0, finite(m.employerPensionPercent)))) / 100);
  rows.push(row('total', 'Pension, both together', 'gbp', pence(qe * UK_MINIMUMS.totalPensionShare), total));
  return rows;
};
