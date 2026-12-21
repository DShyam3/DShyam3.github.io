import { describe, expect, it } from 'vitest';
import { calendarDays, type UserHoliday } from './holiday-core';
import { summarizeLeaveYear } from './leave-insights';
import { planOptimalHolidays } from './holiday-planner';

const hol = (id: string, startDate: string, endDate: string, count: number, extra: Partial<UserHoliday> = {}): UserHoliday => ({
  id,
  startDate,
  endDate,
  occasion: 'Ski trip',
  count,
  ...extra,
});

const base = { year: 2026, asOf: '2026-01-05', allowance: 25 };

describe('summarizeLeaveYear', () => {
  it('returns zeros for no bookings and still projects the full allowance', () => {
    const r = summarizeLeaveYear({ ...base, holidays: [] });
    expect(r).toMatchObject({ allowanceUsed: 0, remaining: 25, sickDays: 0, leaveDays: 0, daysOff: 0, efficiency: null, best: null, issues: [] });
    expect(r.breaks).toEqual([]);
    expect(r.projected).not.toBeNull();
    expect(r.projected!.leaveDays).toBeGreaterThan(0);
    expect(r.projected!.totalLeaveDays).toBe(r.projected!.leaveDays);
  });

  it('wraps a Mon-Fri week in its weekends', () => {
    const r = summarizeLeaveYear({ ...base, holidays: [hol('a', '2026-06-01', '2026-06-05', 5)] });
    expect(r.breaks).toHaveLength(1);
    expect(r.breaks[0]).toMatchObject({
      startDate: '2026-05-30',
      endDate: '2026-06-07',
      leaveDays: 5,
      daysOff: 9,
      efficiency: 1.8,
      occasions: ['Ski trip'],
      usesBirthday: false,
      status: 'upcoming',
    });
    expect(r.efficiency).toBe(1.8);
  });

  it('absorbs bank holidays either side of a single day (Easter 2026)', () => {
    const r = summarizeLeaveYear({ ...base, holidays: [hol('a', '2026-04-07', '2026-04-07', 1)] });
    expect(r.breaks[0]).toMatchObject({ startDate: '2026-04-03', endDate: '2026-04-07', leaveDays: 1, daysOff: 5 });
  });

  it('keeps a break crossing New Year in the year it started', () => {
    const holidays = [hol('a', '2026-12-21', '2027-01-01', 7)];
    const y26 = summarizeLeaveYear({ ...base, holidays });
    const y27 = summarizeLeaveYear({ ...base, year: 2027, holidays });
    expect(y26.breaks[0]).toMatchObject({ startDate: '2026-12-19', endDate: '2027-01-03', leaveDays: 7, daysOff: 16 });
    expect(y27.breaks).toEqual([]);
    expect(y26.allowanceUsed).toBe(7);
    expect(y27.allowanceUsed).toBe(0);
  });

  it('splits a break that takes leave from both years, and counts its days off once', () => {
    // 28 Dec 2026 is the Boxing Day substitute, so 3 working days fall in 2026 and 5 in 2027.
    const holidays = [hol('a', '2026-12-28', '2027-01-08', 8)];
    const y26 = summarizeLeaveYear({ ...base, holidays });
    const y27 = summarizeLeaveYear({ ...base, year: 2027, holidays });
    expect(y26.breaks[0]).toMatchObject({ leaveDays: 8, leaveDaysInYear: y26.allowanceUsed });
    expect(y26.allowanceUsed).toBe(3);
    expect(y26.continuing).toEqual([]);
    expect(y27.breaks).toEqual([]);
    expect(y27.continuing).toHaveLength(1);
    expect(y27.continuing[0]).toMatchObject({ leaveDays: 8, leaveDaysInYear: y27.allowanceUsed, startDate: y26.breaks[0].startDate });
    expect(y27.allowanceUsed).toBe(5);
    expect(y27.daysOff).toBe(0);
  });

  it('splits by the leave year of the policy, not the calendar year', () => {
    const holidays = [hol('a', '2027-03-30', '2027-04-02', 4)];
    const policy = { leaveYearStartMonth: 4 };
    const started = summarizeLeaveYear({ ...base, year: 2026, holidays, policy });
    const next = summarizeLeaveYear({ ...base, year: 2027, holidays, policy });
    expect(started.breaks[0]).toMatchObject({ leaveDays: 4, leaveDaysInYear: 2 });
    expect(next.continuing[0]).toMatchObject({ leaveDays: 4, leaveDaysInYear: 2 });
  });

  it('merges a birthday day on a holiday without charging the allowance twice', () => {
    const r = summarizeLeaveYear({
      ...base,
      holidays: [
        hol('a', '2026-08-27', '2026-09-02', 3),
        hol('b', '2026-08-27', '2026-08-27', 1, { type: 'birthday', occasion: 'Birthday' }),
      ],
    });
    expect(r.breaks).toHaveLength(1);
    expect(r.breaks[0]).toMatchObject({ startDate: '2026-08-27', endDate: '2026-09-02', leaveDays: 4, usesBirthday: true });
    expect(r.allowanceUsed).toBe(3);
    expect(r.issues.some(i => i.kind === 'duplicate')).toBe(false);
  });

  it('flags two identical bookings as a duplicate and counts each day once', () => {
    const holidays = [hol('a', '2027-03-30', '2027-04-09', 9), hol('b', '2027-03-30', '2027-04-09', 9)];
    const r = summarizeLeaveYear({ ...base, year: 2027, holidays });
    expect(r.allowanceUsed).toBe(18);
    expect(r.remaining).toBe(7);
    expect(r.issues).toContainEqual({ kind: 'duplicate', ids: ['a', 'b'], occasions: ['Ski trip', 'Ski trip'], days: 9 });
    expect(r.breaks).toHaveLength(1);
    expect(r.breaks[0]).toMatchObject({ startDate: '2027-03-26', endDate: '2027-04-11', daysOff: 17, leaveDays: 9 });
  });

  it('reports an inverted range, charges its count, and keeps it out of breaks', () => {
    const r = summarizeLeaveYear({ ...base, holidays: [hol('bad', '2026-06-05', '2026-06-01', 5)] });
    expect(r.issues).toEqual([{ kind: 'invalid-range', ids: ['bad'], occasions: ['Ski trip'], count: 5 }]);
    expect(r.breaks).toEqual([]);
    expect(r.allowanceUsed).toBe(5); // the tracker charges it, so the figure must match
  });

  it('sums sick days and never makes them breaks', () => {
    const r = summarizeLeaveYear({ ...base, holidays: [hol('s', '2026-03-02', '2026-03-04', 3, { type: 'sick', occasion: 'Flu' })] });
    expect(r.sickDays).toBe(3);
    expect(r.breaks).toEqual([]);
    expect(r.allowanceUsed).toBe(0);
  });

  it('flags overbooking', () => {
    const r = summarizeLeaveYear({ ...base, holidays: [hol('a', '2026-06-01', '2026-06-05', 27)] });
    expect(r.remaining).toBe(-2);
    expect(r.issues).toContainEqual({ kind: 'overbooked', over: 2 });
    expect(r.projected).toBeNull();
  });

  it('reports overbooking only for the asOf year onwards', () => {
    const over = (year: number) => summarizeLeaveYear({ ...base, year, holidays: [hol('a', `${year}-06-01`, `${year}-06-05`, 27)] }).issues;
    expect(over(2025)).toEqual([]);
    expect(over(2026)).toContainEqual({ kind: 'overbooked', over: 2 });
  });

  it('makes each half day its own break', () => {
    const r = summarizeLeaveYear({
      ...base,
      holidays: [hol('a', '2026-06-02', '2026-06-02', 0.5, { halfDay: 'am' }), hol('b', '2026-06-03', '2026-06-03', 0.5, { halfDay: 'pm' })],
    });
    expect(r.breaks).toHaveLength(2);
    expect(r.breaks.every(b => b.leaveDays === 0.5 && b.daysOff === 0.5)).toBe(true);
    expect(r.allowanceUsed).toBe(1);
    expect(r.issues).toEqual([]);
  });

  it('marks status relative to asOf', () => {
    const holidays = [hol('a', '2026-06-01', '2026-06-05', 5)];
    expect(summarizeLeaveYear({ ...base, asOf: '2026-07-01', holidays }).breaks[0].status).toBe('taken');
    expect(summarizeLeaveYear({ ...base, asOf: '2026-06-02', holidays }).breaks[0].status).toBe('in-progress');
  });

  it('gives a best plan at least as good as a plain week, within the same budget', () => {
    const r = summarizeLeaveYear({ ...base, asOf: '2026-12-09', holidays: [hol('a', '2026-06-01', '2026-06-05', 5), hol('b', '2026-09-07', '2026-09-18', 10)] });
    expect(r.leaveDays).toBe(15);
    expect(r.best).not.toBeNull();
    expect(r.best!.leaveDays).toBeLessThanOrEqual(15);
    expect(r.best!.daysOff).toBeGreaterThanOrEqual(r.daysOff);
    const week = summarizeLeaveYear({ ...base, holidays: [hol('a', '2026-06-01', '2026-06-05', 5)] });
    expect(week.best!.daysOff).toBeGreaterThanOrEqual(9);
  });

  it('projects only for current or future years with allowance left', () => {
    const holidays = [hol('a', '2025-06-02', '2025-06-06', 5)];
    expect(summarizeLeaveYear({ ...base, year: 2025, asOf: '2026-01-05', holidays }).projected).toBeNull();
    const full = summarizeLeaveYear({ ...base, allowance: 5, holidays: [hol('a', '2026-06-01', '2026-06-05', 5)] });
    expect(full.projected).toBeNull();
    const open = summarizeLeaveYear({ ...base, year: 2027, holidays: [] });
    expect(open.projected).not.toBeNull();
  });

  it('does not double-count planned days that join a booked trip', () => {
    const r = summarizeLeaveYear({ ...base, asOf: '2026-09-01', holidays: [hol('a', '2026-09-14', '2026-09-17', 4)] });
    const p = r.projected!;
    expect(r.breaks[0]).toMatchObject({ startDate: '2026-09-12', endDate: '2026-09-17' });
    // Independent merge: booked break plus every other recommended bridge, joined where they touch.
    const planned = p.breaks.map(b => [b.startDate, b.endDate] as const);
    const touches = planned.filter(([s, e]) => e >= '2026-09-11' && s <= '2026-09-19');
    expect(touches.length).toBeGreaterThan(0);
    const ivs = [['2026-09-12', '2026-09-17'] as const, ...planned].sort((x, y) => x[0].localeCompare(y[0]));
    const day = (iso: string) => Date.parse(iso) / 86_400_000;
    let union = 0;
    let curS = '';
    let curE = '';
    for (const [s, e] of ivs) {
      if (curE && day(s) <= day(curE) + 1) {
        if (e > curE) curE = e;
      } else {
        if (curE) union += day(curE) - day(curS) + 1;
        curS = s;
        curE = e;
      }
    }
    union += day(curE) - day(curS) + 1;
    expect(p.totalDaysOff).toBe(union);
    expect(p.totalDaysOff).toBeLessThan(r.daysOff + p.breaks.reduce((s, b) => s + b.daysOff, 0));
    expect(p.daysOff).toBe(p.totalDaysOff - r.daysOff);
    expect(p.totalLeaveDays).toBe(r.leaveDays + p.leaveDays);
  });

  it('gives the best plan a budget that reflects a floored allowance', () => {
    const r = summarizeLeaveYear({
      ...base,
      asOf: '2026-12-09',
      holidays: [hol('a', '2026-06-01', '2026-06-05', 5), hol('h', '2026-07-01', '2026-07-01', 0.5, { halfDay: 'am' })],
    });
    expect(r.leaveDays).toBe(5.5);
    expect(r.best!.budget).toBe(5);
    expect(r.best!.leaveDays).toBeLessThanOrEqual(r.best!.budget);
  });

  it('uses fetched bank holidays per year, falling back to computed ones', () => {
    // 2026-06-01 is a Monday; marking it a fetched bank holiday makes it non-working.
    const holidays = [hol('a', '2026-06-01', '2026-06-05', 5)];
    const plain = summarizeLeaveYear({ ...base, holidays });
    const fetched = summarizeLeaveYear({ ...base, holidays, fetchedBankHolidays: ['2026-06-01', '2025-12-25'] });
    expect(plain.breaks[0].leaveDays).toBe(5);
    expect(fetched.breaks[0].leaveDays).toBe(4);
    const legacy = summarizeLeaveYear({ ...base, holidays, bankHolidays: ['2026-06-01'] });
    expect(legacy.breaks[0].leaveDays).toBe(4);
  });

  it('projects against an explicit plan (e.g. best_value) instead of defaulting to max_days', () => {
    const holidays = [hol('a', '2026-06-01', '2026-06-05', 5)];
    const bestValuePlan = planOptimalHolidays({
      year: 2026,
      annualAllowance: 25,
      existingHolidays: holidays,
      asOfDate: '2026-01-05',
      optimizeFor: 'best_value',
    });
    const withDefault = summarizeLeaveYear({ ...base, holidays });
    const withActive = summarizeLeaveYear({ ...base, holidays, plan: bestValuePlan });
    expect(withActive.projected!.leaveDays).toBe(
      bestValuePlan.recommendedLeaveDays + (bestValuePlan.recommendedUsesBirthday ? 1 : 0),
    );
    expect(withActive.projected!.totalLeaveDays).toBe(5 + withActive.projected!.leaveDays);
    expect(withActive.projected!.totalLeaveDays).toBeLessThan(withDefault.projected!.totalLeaveDays);
  });

  describe('the gain from a plan', () => {
    const england = 'england-and-wales' as const;
    const plannedFor = (
      year: number,
      holidays: UserHoliday[],
      optimizeFor: 'best_value' | 'max_days',
      allowance = 25,
      extra: { policy?: { leaveYearStartMonth: number }; birthday?: { month: number; day: number }; birthdayLeaveEnabled?: boolean } = {},
    ) => {
      const asOf = '2026-12-18';
      const plan = planOptimalHolidays({
        year, annualAllowance: allowance, existingHolidays: holidays, region: england, optimizeFor, asOfDate: year === 2026 ? asOf : undefined, ...extra,
      });
      return { plan, r: summarizeLeaveYear({ year, asOf, allowance, holidays, region: england, plan, ...extra }) };
    };
    /** Calendar days inside the recommended breaks and outside the booked one, counted one by one. */
    const newDaysOff = (plan: ReturnType<typeof planOptimalHolidays>, bookedStart: string, bookedEnd: string) =>
      new Set(
        plan.bridges
          .filter(b => b.recommended)
          .flatMap(b => [...calendarDays(b.breakStartDate, b.breakEndDate)].map(d => d.iso))
          .filter(d => d < bookedStart || d > bookedEnd),
      ).size;

    it('leaves out days already booked when a planned break joins them', () => {
      const { plan, r } = plannedFor(2026, [hol('a', '2026-12-21', '2026-12-24', 4)], 'best_value', 25, {
        birthdayLeaveEnabled: true, birthday: { month: 12, day: 30 },
      });
      // 19-28 December is booked; 29-31 December joins it to the New Year weekend.
      expect(r.daysOff).toBe(10);
      expect(plan.bridges.filter(b => b.recommended).map(b => b.totalDaysOff)).toEqual([16]);
      expect(r.projected).toMatchObject({ leaveDays: 3, daysOff: 6, totalLeaveDays: 7, totalDaysOff: 16 });
    });

    it('counts a planned break joined to leave that began in the year before', () => {
      const { plan, r } = plannedFor(2027, [hol('a', '2026-12-29', '2027-01-05', 5)], 'best_value');
      expect(r.daysOff).toBe(0);
      expect(plan.bridges.some(b => b.recommended && b.startDate === '2027-01-06')).toBe(true);
      expect(r.projected!.daysOff).toBe(newDaysOff(plan, '2026-12-25', '2027-01-05'));
      expect(r.projected!.totalDaysOff).toBe(37);
    });

    it('does not count leave booked in the year after as a gain', () => {
      const { plan, r } = plannedFor(2026, [hol('a', '2027-01-04', '2027-01-08', 5)], 'max_days');
      expect(r.projected!.daysOff).toBe(newDaysOff(plan, '2027-01-01', '2027-01-10'));
    });

    it('counts days borrowed from next leave year as leave', () => {
      const { plan, r } = plannedFor(2028, [], 'max_days', 5);
      expect(plan.recommendedNextYearLeaveDays).toBeGreaterThan(0);
      expect(r.projected!.leaveDays).toBe(plan.recommendedLeaveDays + plan.recommendedNextYearLeaveDays);
      expect(r.projected!.efficiency).toBe(Math.round((r.projected!.daysOff / r.projected!.leaveDays) * 100) / 100);
    });

    it('never gives the best plan more days than the leave it is compared with', () => {
      // Five days in a year whose end would otherwise borrow four more from January.
      const r = summarizeLeaveYear({ ...base, year: 2028, holidays: [hol('a', '2028-06-05', '2028-06-09', 5)], region: england });
      expect(r.leaveDays).toBe(5);
      // Nine days, four of them borrowed, would give 24.
      expect(r.best).toMatchObject({ leaveDays: 5, daysOff: 18 });
    });
  });
});
