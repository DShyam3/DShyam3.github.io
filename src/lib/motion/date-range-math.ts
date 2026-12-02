/**
 * Pure UTC epoch-day arithmetic and formatting for DateRangePicker.
 * Zero timezone or DST drift: every calendar date maps 1:1 to an integer day index.
 */

export interface DateRangeValue {
  start: string | null;
  end: string | null;
}

export interface MonthDescriptor {
  year: number;
  /** 0-indexed month (0 = January, 11 = December). */
  month: number;
  name: string;
  short: string;
  /** Monday-first column offset of the 1st of the month (0 = Mon .. 6 = Sun). */
  offset: number;
  /** Number of days in the month (28..31). */
  len: number;
  /** Number of 7-day rows needed to display this month (4..6). */
  rows: number;
  /** Epoch day of the 1st of this month. */
  first: number;
}

const MS_PER_DAY = 86_400_000;
const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isoToEpochDay(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const m = ISO_RE.exec(iso.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const utc = Date.UTC(y, mo, d);
  const check = new Date(utc);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo || check.getUTCDate() !== d) {
    return null;
  }
  return Math.floor(utc / MS_PER_DAY);
}

export function epochDayToIso(day: number): string {
  const d = new Date(day * MS_PER_DAY);
  const y = d.getUTCFullYear();
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
  const da = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${mo}-${da}`;
}

export function todayEpochDay(): number {
  const now = new Date();
  return Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / MS_PER_DAY);
}

export function describeMonth(year: number, month: number): MonthDescriptor {
  const normalized = new Date(Date.UTC(year, month, 1));
  const y = normalized.getUTCFullYear();
  const mo = normalized.getUTCMonth();
  const len = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
  const offset = (normalized.getUTCDay() + 6) % 7; // Monday = 0
  const rows = Math.ceil((offset + len) / 7);
  const first = Math.floor(normalized.getTime() / MS_PER_DAY);
  return {
    year: y,
    month: mo,
    name: normalized.toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' }),
    short: normalized.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' }),
    offset,
    len,
    rows,
    first,
  };
}

export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const d = new Date(Date.UTC(year, month + delta, 1));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
}

export function formatShortDay(day: number, includeYear = false): string {
  const d = new Date(day * MS_PER_DAY);
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(includeYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  });
}

export function formatRangeSummary(
  startDay: number | null,
  endDay: number | null,
  startPrompt: string,
  endPrompt: string,
): string {
  if (startDay === null) return startPrompt;
  const startDate = new Date(startDay * MS_PER_DAY);
  if (endDay === null) {
    return `${formatShortDay(startDay)} · ${endPrompt}`;
  }
  const endDate = new Date(endDay * MS_PER_DAY);
  const sameYear = startDate.getUTCFullYear() === endDate.getUTCFullYear();
  const sameMonth = sameYear && startDate.getUTCMonth() === endDate.getUTCMonth();
  if (startDay === endDay) {
    return formatShortDay(startDay, true);
  }
  if (sameMonth) {
    return `${startDate.getUTCDate()}–${formatShortDay(endDay)}`;
  }
  return `${formatShortDay(startDay, !sameYear)} – ${formatShortDay(endDay, !sameYear)}`;
}

export function formatDurationLabel(
  startDay: number,
  endDay: number,
  mode: 'nights' | 'days',
): string {
  const diff = Math.max(0, endDay - startDay);
  if (mode === 'nights') {
    return `${diff} ${diff === 1 ? 'night' : 'nights'}`;
  }
  const inclusive = diff + 1;
  return `${inclusive} ${inclusive === 1 ? 'day' : 'days'}`;
}
