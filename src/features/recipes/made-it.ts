import { formatDayMonth } from '@/lib/format-date';

export const NEXT_TIME_MAX = 500;

/** One time a recipe was cooked: a recipe_cooks row. */
export interface Cook {
  id: string;
  made_on: string;
  rating: number | null;
  next_time: string | null;
}

/** 12 Dec, with the year only when it is not this one. */
export const cookDay = (iso: string, today: string) => formatDayMonth(iso, { withYear: iso.slice(0, 4) !== today.slice(0, 4) });

/** "Made 3 times, last on 12 Dec". Cooks come newest first; null when there are none. */
export function madeSummary(cooks: Cook[], today: string): string | null {
  if (!cooks.length) return null;
  const last = cookDay(cooks[0].made_on, today);
  return cooks.length === 1 ? `Made once, on ${last}` : `Made ${cooks.length} times, last on ${last}`;
}

/** The newest "next time" that was written, which a later cook without one does not hide. */
export function latestNote(cooks: Cook[]): string | null {
  return cooks.find((cook) => cook.next_time)?.next_time ?? null;
}
