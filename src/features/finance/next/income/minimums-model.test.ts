import { describe, expect, it } from 'vitest';
import { compareToMinimums, MINIMUM_LEAVE_BEFORE_BANK_HOLIDAYS, MINIMUM_LEAVE_DAYS, qualifyingEarnings } from './minimums-model';

const job = { salary: 55_000, hoursPerDay: 8, leaveDays: 25, bankHolidays: 8, personalPensionPercent: 5, employerPensionPercent: 3 };
const byKey = (rows: ReturnType<typeof compareToMinimums>) => Object.fromEntries(rows.map(r => [r.key, r]));

describe('qualifyingEarnings', () => {
  it('takes the band between the limits', () => {
    expect(qualifyingEarnings(55_000)).toBe(44_030);
    expect(qualifyingEarnings(20_000)).toBe(13_760);
    expect(qualifyingEarnings(5_000)).toBe(0);
    expect(qualifyingEarnings(Number.NaN)).toBe(0);
  });
});

describe('compareToMinimums', () => {
  it('sets pay, leave and pension against the 2026/27 minimums', () => {
    const r = byKey(compareToMinimums(job));
    expect(r.hourly).toMatchObject({ minimum: 12.71, yours: 26.44, gap: 13.73 });
    expect(r.yearly).toMatchObject({ minimum: 26_436.8, yours: 55_000 });
    expect(MINIMUM_LEAVE_DAYS).toBe(28);
    expect(MINIMUM_LEAVE_BEFORE_BANK_HOLIDAYS).toBe(20);
    expect(r.leave).toMatchObject({ minimum: 28, yours: 33, gap: 5, worth: 1057.69 });
    expect(r.employer).toMatchObject({ minimum: 1320.9, yours: 1650, gap: 329.1 });
    expect(r.total).toMatchObject({ minimum: 3522.4, yours: 4400 });
  });
  it('shows a shortfall as a negative gap and gives no worth to missing days', () => {
    const r = byKey(compareToMinimums({ ...job, salary: 20_000, hoursPerDay: 7.5, leaveDays: 12, employerPensionPercent: 2 }));
    expect(r.hourly.gap).toBeLessThan(0);
    expect(r.leave).toMatchObject({ yours: 20, gap: -8 });
    expect(r.leave.worth).toBeUndefined();
    expect(r.employer).toMatchObject({ minimum: 412.8, yours: 400, gap: -12.8 });
  });
  it('shows no pension floor below the auto-enrolment trigger', () => {
    const keys = compareToMinimums({ salary: 8_000, hoursPerDay: 7.5, leaveDays: 20, bankHolidays: 8, personalPensionPercent: 0, employerPensionPercent: 0 }).map(r => r.key);
    expect(keys).toEqual(['hourly', 'yearly', 'leave']);
    expect(compareToMinimums({ salary: 10_000, hoursPerDay: 7.5, leaveDays: 20, bankHolidays: 8, personalPensionPercent: 5, employerPensionPercent: 3 }).map(r => r.key)).toContain('employer');
  });
  it('drops the pay rows without a day length and survives nonsense', () => {
    expect(compareToMinimums({ ...job, hoursPerDay: 0 }).map(r => r.key)).toEqual(['leave', 'employer', 'total']);
    const rows = compareToMinimums({ ...job, hoursPerDay: 0, salary: Number.NaN });
    expect(rows.map(r => r.key)).toEqual(['leave']);
    expect(rows.every(r => Number.isFinite(r.gap))).toBe(true);
  });
});
