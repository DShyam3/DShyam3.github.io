import { epochDay } from './dates';

type Trip = { start_date: string | null; end_date: string | null; status: string };

/** Pass only the owner's trips. Calendar dates include both departure and return. */
export function travelDays(trips: readonly Trip[], today: string, birthDate?: string) {
  const now = epochDay(today);
  if (now === undefined) throw new RangeError('Expected a valid calendar date for today.');
  const yearStart = epochDay(today.slice(0, 4) + '-01-01')!;
  const birth = epochDay(birthDate ?? '');
  const daysAlive = birth !== undefined && birth <= now ? now - birth : null;

  let undated = 0;
  const ranges: { start: number; end: number }[] = [];
  for (const trip of trips) {
    if (trip.status !== 'completed') continue;
    const start = epochDay(trip.start_date ?? '');
    const end = epochDay(trip.end_date ?? '');
    if (start === undefined || end === undefined || end < start) undated++;
    else if (start <= now) ranges.push({ start, end: Math.min(end, now) });
  }

  let away = 0;
  let thisYear = 0;
  let lifetimeAway = 0;
  let nextDay = -Infinity;
  for (const { start, end } of ranges.sort((a, b) => a.start - b.start)) {
    // Only count the part of this trip beyond previously covered dates.
    const first = Math.max(start, nextDay);
    if (first > end) continue;
    nextDay = end + 1;
    away += nextDay - first;
    thisYear += Math.max(0, nextDay - Math.max(first, yearStart));
    if (birth !== undefined) lifetimeAway += Math.max(0, nextDay - Math.max(first, birth));
  }

  return {
    away, thisYear, undated, daysAlive,
    lifetimeAway: daysAlive === null ? null : lifetimeAway,
    percentAway: daysAlive === null ? null : 100 * lifetimeAway / (daysAlive + 1),
  };
}
