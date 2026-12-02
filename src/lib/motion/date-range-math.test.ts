import { describe, expect, it } from 'vitest';
import {
  describeMonth,
  epochDayToIso,
  formatDurationLabel,
  formatRangeSummary,
  isoToEpochDay,
  shiftMonth,
} from './date-range-math';
import { createSpring, isSpringSettled, SPRINGS, stepSpring } from './springs';

describe('date-range-math', () => {
  it('round-trips valid ISO dates through UTC epoch days and rejects invalid ones', () => {
    const day = isoToEpochDay('2026-11-18');
    expect(day).not.toBeNull();
    expect(epochDayToIso(day!)).toBe('2026-11-18');

    expect(isoToEpochDay('2026-02-30')).toBeNull();
    expect(isoToEpochDay('not-a-date')).toBeNull();
    expect(isoToEpochDay(null)).toBeNull();
  });

  it('describes months with Monday-first offsets and accurate row counts', () => {
    // June 2026 starts on Monday (offset 0), 30 days -> 5 rows
    const jun = describeMonth(2026, 5);
    expect(jun.offset).toBe(0);
    expect(jun.len).toBe(30);
    expect(jun.rows).toBe(5);

    // February 2027 starts on Monday (offset 0), 28 days -> 4 rows
    const feb = describeMonth(2027, 1);
    expect(feb.offset).toBe(0);
    expect(feb.len).toBe(28);
    expect(feb.rows).toBe(4);

    // August 2026 starts on Saturday (offset 5), 31 days -> 6 rows
    const aug = describeMonth(2026, 7);
    expect(aug.offset).toBe(5);
    expect(aug.len).toBe(31);
    expect(aug.rows).toBe(6);
  });

  it('shifts months across year boundaries cleanly', () => {
    expect(shiftMonth(2026, 11, 1)).toEqual({ year: 2027, month: 0 });
    expect(shiftMonth(2026, 0, -1)).toEqual({ year: 2025, month: 11 });
  });

  it('formats summaries and inclusive/exclusive durations', () => {
    const a = isoToEpochDay('2026-06-10')!;
    const b = isoToEpochDay('2026-06-15')!;
    const c = isoToEpochDay('2026-07-02')!;

    expect(formatRangeSummary(null, null, 'Select start', 'End?')).toBe('Select start');
    expect(formatRangeSummary(a, null, 'Select start', 'End?')).toBe('10 Jun · End?');
    expect(formatRangeSummary(a, b, 'Select start', 'End?')).toBe('10–15 Jun');
    expect(formatRangeSummary(a, c, 'Select start', 'End?')).toBe('10 Jun – 2 Jul');

    expect(formatDurationLabel(a, b, 'nights')).toBe('5 nights');
    expect(formatDurationLabel(a, b, 'days')).toBe('6 days');
    expect(formatDurationLabel(a, a + 1, 'nights')).toBe('1 night');
    expect(formatDurationLabel(a, a, 'days')).toBe('1 day');
  });
});

describe('springs', () => {
  it('converges to target and reports settled', () => {
    const s = createSpring(0, SPRINGS.soft, false);
    s.t = 200;
    for (let i = 0; i < 120; i++) {
      stepSpring(s, 1 / 60);
    }
    expect(s.x).toBeCloseTo(200, 1);
    expect(isSpringSettled(s)).toBe(true);
  });

  it('critically damps without overshoot under reduced motion', () => {
    const s = createSpring(0, SPRINGS.pop, true);
    s.t = 1;
    let maxVal = 0;
    for (let i = 0; i < 120; i++) {
      stepSpring(s, 1 / 60);
      if (s.x > maxVal) maxVal = s.x;
    }
    expect(maxVal).toBeLessThanOrEqual(1.001);
    expect(s.x).toBeCloseTo(1, 2);
  });
});
