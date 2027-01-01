import { describe, expect, it } from 'vitest';
import { formatDayHeading, formatMinutes, formatTotal, groupWeeks, isWeekOpen, toggleWeek } from './format';
import type { DiaryDay } from '@/features/watchlist/diary';

describe('diary formatting', () => {
  it('formats minutes', () => {
    expect(formatMinutes(0)).toBe('0m');
    expect(formatMinutes(45)).toBe('45m');
    expect(formatMinutes(725)).toBe('12h 5m');
    expect(formatMinutes(130)).toBe('2h 10m');
  });
  it('prefixes at least when runtimes are unknown', () => {
    expect(formatTotal(130, 0)).toBe('2h 10m');
    expect(formatTotal(130, 2)).toBe('at least 2h 10m');
  });
  it('formats a day heading', () => {
    expect(formatDayHeading('2026-11-12')).toMatch(/Thu.*12 Nov 2026/);
  });
});

describe('diary weeks', () => {
  const day = (date: string, watches: number) => ({ day: date, rows: [{ records: Array(watches).fill({}) }] }) as unknown as DiaryDay;

  it('groups days by their Monday and counts watches', () => {
    const weeks = groupWeeks([day('2026-03-09', 1), day('2026-03-08', 2), day('2026-03-02', 3)]);
    expect(weeks.map(({ week, watches }) => [week, watches])).toEqual([['2026-03-09', 1], ['2026-03-02', 5]]);
  });

  it('opens the newest two weeks and remembers a change either way', () => {
    expect([0, 1, 2].map((index) => isWeekOpen([], '2026-03-02', index))).toEqual([true, true, false]);
    const shut = toggleWeek([], '2026-03-02', 0);
    expect(isWeekOpen(shut, '2026-03-02', 0)).toBe(false);
    expect(toggleWeek(shut, '2026-03-02', 0)).toEqual([]);
    const opened = toggleWeek([], '2026-02-02', 3);
    expect(isWeekOpen(opened, '2026-02-02', 3)).toBe(true);
    // A week that has since become older keeps no stale "shut" mark over an opening.
    expect(toggleWeek(shut, '2026-03-02', 2)).toEqual(['2026-03-02']);
  });
});
