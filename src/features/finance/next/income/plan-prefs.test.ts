import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PLAN_PREFS, cycleMonth, isDefaultPlanPrefs, parsePlanPrefs, planPrefsSummary, plannerPrefs, withBreakBounds,
} from './plan-prefs';

describe('parsePlanPrefs', () => {
  it('falls back to the default for anything unreadable', () => {
    expect(parsePlanPrefs(null)).toEqual(DEFAULT_PLAN_PREFS);
    expect(parsePlanPrefs('nonsense')).toEqual(DEFAULT_PLAN_PREFS);
    expect(parsePlanPrefs({ bias: 'everything', breakStyle: 7, reserveDays: 'two' })).toEqual(DEFAULT_PLAN_PREFS);
  });

  it('keeps valid values, clamps the reserve, and drops bad months', () => {
    const p = parsePlanPrefs({
      bias: 'long_christmas', breakStyle: 'long_breaks', reserveDays: 45.7, extendBookedHolidays: false,
      preferredMonths: [7, 7, 13, 8], avoidMonths: [8, 3, 0], minBreakDays: 7.9, maxBreakDays: -1,
    });
    expect(p).toEqual({
      bias: 'long_christmas', breakStyle: 'long_breaks', reserveDays: 30, extendBookedHolidays: false,
      preferredMonths: [7, 8], avoidMonths: [3], minBreakDays: 7, maxBreakDays: null,
    });
  });

  it('drops a longest break shorter than the shortest', () => {
    expect(parsePlanPrefs({ minBreakDays: 9, maxBreakDays: 5 })).toMatchObject({ minBreakDays: 9, maxBreakDays: null });
  });
});

describe('cycleMonth', () => {
  it('goes neither, preferred, avoided, neither', () => {
    const a = cycleMonth(DEFAULT_PLAN_PREFS, 7);
    expect(a).toMatchObject({ preferredMonths: [7], avoidMonths: [] });
    const b = cycleMonth(a, 7);
    expect(b).toMatchObject({ preferredMonths: [], avoidMonths: [7] });
    expect(isDefaultPlanPrefs(cycleMonth(b, 7))).toBe(true);
  });
});

describe('withBreakBounds', () => {
  // Cleared rather than moved: a moved bound would land on a length the sheet does not list.
  it('clears the other bound when shortest would exceed longest', () => {
    const capped = withBreakBounds(DEFAULT_PLAN_PREFS, { max: 5 });
    expect(withBreakBounds(capped, { min: 9 })).toMatchObject({ minBreakDays: 9, maxBreakDays: null });
    const floored = withBreakBounds(DEFAULT_PLAN_PREFS, { min: 9 });
    expect(withBreakBounds(floored, { max: 5 })).toMatchObject({ minBreakDays: null, maxBreakDays: 5 });
    expect(withBreakBounds(floored, { max: null })).toMatchObject({ minBreakDays: 9, maxBreakDays: null });
  });
});

describe('planner options and summary', () => {
  it('passes unset bounds as undefined, and says nothing for the default', () => {
    expect(plannerPrefs(DEFAULT_PLAN_PREFS)).toMatchObject({ minBreakDays: undefined, maxBreakDays: undefined, reserveDays: 0 });
    expect(planPrefsSummary(DEFAULT_PLAN_PREFS)).toBe('');
  });

  it('names every preference that is set, months in calendar order', () => {
    const p = { ...DEFAULT_PLAN_PREFS, bias: 'long_easter' as const, preferredMonths: [8, 7], avoidMonths: [3], reserveDays: 1, minBreakDays: 4, extendBookedHolidays: false };
    expect(planPrefsSummary(p)).toBe('Long Easter · 4+ days off a break · prefers Jul, Aug · avoids Mar · 1 day kept back · booked leave left as it is');
  });
});
