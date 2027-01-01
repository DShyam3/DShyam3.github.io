import { calendarDateKey, calendarWeekStart } from '@/features/watchlist/calendar';
import type { DiaryDay } from '@/features/watchlist/diary';
import { rowWatches } from '@/features/watchlist/rewatch';

/** Days (newest first) under the Monday of their week, each week with its count of watches. */
export function groupWeeks(days: DiaryDay[]): { week: string; days: DiaryDay[]; watches: number }[] {
  const weeks = new Map<string, { week: string; days: DiaryDay[]; watches: number }>();
  for (const day of days) {
    const week = calendarDateKey(calendarWeekStart(new Date(`${day.day}T12:00:00`)));
    const group = weeks.get(week) ?? { week, days: [], watches: 0 };
    group.days.push(day);
    group.watches += day.rows.reduce((sum, row) => sum + rowWatches(row), 0);
    weeks.set(week, group);
  }
  return [...weeks.values()];
}

/** The newest two weeks start open. `changed` holds only the choices against that: "-week" shut, "week" opened. */
export const isWeekOpen = (changed: string[], week: string, index: number): boolean =>
  index < 2 ? !changed.includes(`-${week}`) : changed.includes(week);

export const toggleWeek = (changed: string[], week: string, index: number): string[] => {
  const mark = index < 2 ? `-${week}` : week;
  const rest = changed.filter((entry) => entry !== week && entry !== `-${week}`);
  return changed.includes(mark) ? rest : [...rest, mark];
};

/** Minutes as "12h 5m" / "45m" / "0m". Unlike formatRuntime, zero is shown. */
export function formatMinutes(minutes: number): string {
  const total = Math.round(minutes);
  const hours = Math.floor(total / 60);
  return hours > 0 ? `${hours}h ${total % 60}m` : `${total}m`;
}

/** "Wed 12 Nov 2026" from a YYYY-MM-DD. */
export function formatDayHeading(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  }).format(new Date(y, m - 1, d, 12));
}

/** A total, prefixed "at least" when some runtimes are unknown. */
export function formatTotal(minutes: number, unknownRuntime: number): string {
  return `${unknownRuntime > 0 ? 'at least ' : ''}${formatMinutes(minutes)}`;
}
