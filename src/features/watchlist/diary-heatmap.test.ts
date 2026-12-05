import { describe, expect, it } from 'vitest';
import type { DiaryDay } from './diary';
import { buildDiaryHeatmap, heatmapLevel } from './diary-heatmap';

function makeDay(day: string, watches: number, minutes: number): DiaryDay {
  return {
    day,
    minutes,
    unknownRuntime: 0,
    rows: [
      {
        key: `movie:1:${day}`,
        kind: 'movie',
        titleId: '1',
        title: 'Example',
        poster: null,
        minutes,
        unknownRuntime: 0,
        label: '',
        latestAt: `${day}T20:00:00Z`,
        records: Array.from({ length: watches }, (_, idx) => ({
          kind: 'movie' as const,
          id: idx + 1,
          watchedAt: `${day}T20:00:00Z`,
          runtime: Math.round(minutes / Math.max(1, watches)),
          titleId: '1',
          title: 'Example',
          poster: null,
          genres: [],
          platform: null,
        })),
      },
    ],
  };
}

describe('buildDiaryHeatmap', () => {
  it('builds 365 cells for a non-leap year and 366 for a leap year', () => {
    expect(buildDiaryHeatmap([], 2026).cells).toHaveLength(365);
    expect(buildDiaryHeatmap([], 2024).cells).toHaveLength(366);
  });

  it('aggregates active days, watches, minutes, and intensity levels for the target year only', () => {
    const days: DiaryDay[] = [
      makeDay('2026-01-01', 1, 40),
      makeDay('2026-06-15', 3, 150),
      makeDay('2026-12-05', 5, 260),
      makeDay('2025-12-31', 2, 120),
    ];

    const map = buildDiaryHeatmap(days, 2026);
    expect(map.activeDays).toBe(3);
    expect(map.totalWatches).toBe(9);
    expect(map.totalMinutes).toBe(450);
    expect(map.months).toHaveLength(12);

    const jan1 = map.cells.find((c) => c.day === '2026-01-01');
    const jun15 = map.cells.find((c) => c.day === '2026-06-15');
    const dec5 = map.cells.find((c) => c.day === '2026-12-05');
    expect(jan1?.level).toBe(1);
    expect(jun15?.level).toBe(3);
    expect(dec5?.level).toBe(4);
  });

  it('computes intensity levels cleanly', () => {
    expect(heatmapLevel(0, 0)).toBe(0);
    expect(heatmapLevel(30, 1)).toBe(1);
    expect(heatmapLevel(95, 1)).toBe(2);
    expect(heatmapLevel(140, 2)).toBe(3);
    expect(heatmapLevel(250, 3)).toBe(4);
  });
});
