import { calendarParts, getDaysInMonth } from './dates';

/**
 * The date to show for a membership, or null when there is none. A paid one
 * comes round every year, so a date gone by moves on to the next; a free one
 * has run out. `today` and `renewsOn` are `YYYY-MM-DD`.
 */
export const membershipDate = (renewsOn: string | undefined, paid: boolean, today: string): { on: string; ranOut: boolean } | null => {
  const stored = renewsOn ? calendarParts(renewsOn) : undefined;
  if (!renewsOn || !stored) return null;
  if (!paid || renewsOn >= today) return { on: renewsOn, ranOut: renewsOn < today };
  // From the stored day each time, so 29 February is the 28th in most years and the 29th again in the next leap year.
  const inYear = (year: number) =>
    `${year}-${renewsOn.slice(5, 7)}-${String(Math.min(stored.day, getDaysInMonth(year, stored.month - 1))).padStart(2, '0')}`;
  const year = Number(today.slice(0, 4));
  const thisYear = inYear(year);
  return { on: thisYear >= today ? thisYear : inYear(year + 1), ranOut: false };
};
