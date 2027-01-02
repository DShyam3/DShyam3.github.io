import type { DiaryDay } from './diary';
import { rowWatches } from './rewatch';

export type HeatmapLevel = 0 | 1 | 2 | 3 | 4;

export interface HeatmapCell {
  day: string;
  weekIndex: number;
  /** 0 = Mon .. 6 = Sun */
  weekday: number;
  watches: number;
  minutes: number;
  level: HeatmapLevel;
}

export interface HeatmapMonthLabel {
  month: number;
  label: string;
  weekIndex: number;
}

export interface DiaryHeatmapYear {
  year: number;
  weeks: number;
  cells: HeatmapCell[];
  months: HeatmapMonthLabel[];
  activeDays: number;
  totalWatches: number;
  totalMinutes: number;
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** Intensity bucket 0..4 from minutes watched (or watch count when runtime is unknown). */
export function heatmapLevel(minutes: number, watches: number): HeatmapLevel {
  if (watches <= 0) return 0;
  if (minutes >= 240 || watches >= 5) return 4;
  if (minutes >= 120 || watches >= 3) return 3;
  if (minutes >= 50 || watches >= 2) return 2;
  return 1;
}

function isoDateUtc(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

/**
 * Builds a Monday-first 52/53-week calendar heatmap for `year` from grouped
 * DiaryDay entries. Pure deterministic arithmetic over local YYYY-MM-DD keys.
 */
export function buildDiaryHeatmap(days: readonly DiaryDay[], year: number): DiaryHeatmapYear {
  const byDay = new Map<string, { watches: number; minutes: number }>();
  const prefix = `${year}-`;
  for (const entry of days) {
    if (!entry.day.startsWith(prefix)) continue;
    const watches = entry.rows.reduce((sum, row) => sum + rowWatches(row), 0);
    byDay.set(entry.day, { watches, minutes: entry.minutes });
  }

  const jan1 = new Date(Date.UTC(year, 0, 1));
  // Convert JS Sun=0..Sat=6 to Mon=0..Sun=6
  const startOffset = (jan1.getUTCDay() + 6) % 7;
  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const totalDays = isLeap ? 366 : 365;

  const cells: HeatmapCell[] = [];
  const months: HeatmapMonthLabel[] = [];
  let activeDays = 0;
  let totalWatches = 0;
  let totalMinutes = 0;
  let lastMonth = -1;

  for (let i = 0; i < totalDays; i += 1) {
    const current = new Date(Date.UTC(year, 0, 1 + i));
    const m = current.getUTCMonth();
    const d = current.getUTCDate();
    const day = isoDateUtc(year, m, d);
    const slot = startOffset + i;
    const weekIndex = Math.floor(slot / 7);
    const weekday = slot % 7;

    if (m !== lastMonth) {
      months.push({ month: m, label: MONTH_SHORT[m], weekIndex });
      lastMonth = m;
    }

    const stats = byDay.get(day);
    const watches = stats?.watches ?? 0;
    const minutes = stats?.minutes ?? 0;
    if (watches > 0) {
      activeDays += 1;
      totalWatches += watches;
      totalMinutes += minutes;
    }

    cells.push({
      day,
      weekIndex,
      weekday,
      watches,
      minutes,
      level: heatmapLevel(minutes, watches),
    });
  }

  const weeks = cells.length > 0 ? cells[cells.length - 1].weekIndex + 1 : 52;

  return {
    year,
    weeks,
    cells,
    months,
    activeDays,
    totalWatches,
    totalMinutes,
  };
}
