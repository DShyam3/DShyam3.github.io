/**
 * Dates, written the way they are written here.
 *
 * The UK writes 28/08/2026. Rendering an ISO string raw gives 2026-08-28, and
 * a stray `en-US` locale gives 8/28/2026 — which is not merely unfamiliar but
 * genuinely ambiguous, since 05/06 is two different days depending on who
 * wrote it.
 *
 * One place, so the answer is the same everywhere.
 */

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Accepts an ISO string, a timestamp, or a Date; returns null for nonsense.
 *
 * A bare `YYYY-MM-DD` is a calendar day, not an instant: `new Date()` would
 * read it as UTC midnight, which is the previous evening anywhere west of
 * UTC, so it is built as local midnight on that day instead.
 */
const asDate = (value: string | number | Date | null | undefined): Date | null => {
  if (value === null || value === undefined || value === '') return null;
  const day = typeof value === 'string' ? ISO_DAY.exec(value) : null;
  if (day) {
    const [y, m, d] = [Number(day[1]), Number(day[2]), Number(day[3])];
    const local = new Date(y, m - 1, d);
    return local.getFullYear() === y && local.getMonth() === m - 1 && local.getDate() === d ? local : null;
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

/** 28/08/2026. The default for anything showing a specific day. */
export const formatDate = (value: string | number | Date | null | undefined): string => {
  const date = asDate(value);
  if (!date) return '';
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}/${date.getFullYear()}`;
};

/** 28 August 2026, for places with room and a reason to be readable. */
export const formatDateLong = (value: string | number | Date | null | undefined): string => {
  const date = asDate(value);
  if (!date) return '';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
};

/** Aug 2026, for axis ticks and group headings. */
export const formatMonthYear = (value: string | number | Date | null | undefined): string => {
  const date = asDate(value);
  if (!date) return '';
  return date.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
};

/** 7 Sept, or 7 Sept 2026 with `withYear`, for lists where the year is worth saying only sometimes. */
export const formatDayMonth = (
  value: string | number | Date | null | undefined,
  { withYear }: { withYear?: boolean } = {},
): string => {
  const date = asDate(value);
  if (!date) return '';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: withYear ? 'numeric' : undefined });
};

/**
 * 22 Dec 25, or Mon 22 Dec 25 with `withWeekday`, for dense lists.
 *
 * The year is written by hand: CLDR 49 (ICU 79) prints en-GB `year: '2-digit'`
 * as ’25 and older data as 25, so the text would depend on the browser.
 */
export const formatShortDate = (
  value: string | number | Date | null | undefined,
  { withWeekday }: { withWeekday?: boolean } = {},
): string => {
  const date = asDate(value);
  if (!date) return '';
  const parts = new Intl.DateTimeFormat('en-GB', {
    weekday: withWeekday ? 'short' : undefined,
    day: 'numeric',
    month: 'short',
  })
    .formatToParts(date)
    .filter((part) => part.type !== 'literal')
    .map((part) => part.value);
  return [...parts, String(date.getFullYear() % 100).padStart(2, '0')].join(' ');
};

/** "just now" / "12m ago" / "2h ago" / "3d ago", then a plain date. */
export const formatRelativeTime = (
  value: string | number | Date | null | undefined,
  now: number = Date.now(),
): string => {
  const date = asDate(value);
  if (!date) return '';
  const diffMs = now - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(diffMs / 3600000);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(diffMs / 86400000);
  if (days < 7) return `${days}d ago`;
  return formatDate(date);
};
