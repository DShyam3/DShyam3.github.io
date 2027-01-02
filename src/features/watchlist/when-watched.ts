import { median } from './tonight-picker';
import type { Season, WatchlistItem } from './watchlist-types';
import { dayNumber } from './year-review';

/**
 * When things get watched, all years together. Only a watch with a date of its
 * own counts: most old rows were dated by copying the release date, which says
 * when it came out and not when it was seen. A day here runs from 5:00 to 5:00,
 * so an evening that ends after midnight is one day.
 */

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'] as const;
/** From 5:00, 12:00, 17:00 and 21:00. Night runs on to 5:00. */
export const DAY_PARTS = ['Morning', 'Afternoon', 'Evening', 'Night'] as const;

/** Dates are kept from the first month with this many, so one old film does not open an empty year. */
const MIN_FIRST_MONTH = 5;
/** Days with a known time before the time of day is shown. */
const MIN_TIMED_DAYS = 20;
/** Seasons of a series before a typical length is named. */
const MIN_RUNS = 3;
const MINUTE = 60_000;
const HALF_DAY = 720 * MINUTE;
const NIGHT_END = 5;
/** Watches marked within ten minutes of each other are one sitting; more than five hours of them is catching up on old ones. */
const SITTING_GAP = 10 * MINUTE;
const MAX_SITTING_MINUTES = 300;

export interface SeasonRun {
  titleId: string;
  title: string;
  season: number;
  episodes: number;
  /** First to last watch, both counted. */
  days: number;
  /** YYYY-MM-DD */
  ended: string;
  /** Begun before the last episode was out, so the broadcaster set the pace. */
  asAired: boolean;
}

export interface WhenWatched {
  /** YYYY-MM */
  since: string;
  watches: number;
  /** Dated, but by copying the release date or by catching up on many at once. */
  leftOut: number;
  /** Minutes, as WEEKDAYS. */
  weekdays: number[];
  /** Minutes in an average finished month, as SEASONS. Null: no such month yet. */
  seasons: (number | null)[];
  /** Days with a watch in that part, as DAY_PARTS. Null: too few times known. */
  dayParts: number[] | null;
  /** Latest first. */
  runs: SeasonRun[];
  /** Middle length in days of the seasons that were all out at the start. */
  typicalDays: number | null;
}

interface Watch {
  at: number;
  /** YYYY-MM-DD */
  day: string;
  /** Null for a date with no time. */
  hour: number | null;
  minutes: number;
  sitting: number;
  caughtUp: boolean;
}

export function buildWhenWatched(
  items: readonly WatchlistItem[],
  { now = new Date(), timeZone = 'Europe/London' }: { now?: Date; timeZone?: string } = {},
): WhenWatched | null {
  // Swedish writes a local date and time as 2026-11-12 21:30:00.
  const local = new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short', timeStyle: 'medium' });
  const dated: Watch[] = [];
  const shelf: { item: WatchlistItem; season: Season; seen: Watch[] }[] = [];
  const runs: SeasonRun[] = [];
  let leftOut = 0;

  const read = (entry: { watched?: boolean; watched_at?: string | null; release_date?: string; runtime?: number }): Watch | null => {
    const at = entry.watched && entry.watched_at ? Date.parse(entry.watched_at) : NaN;
    if (Number.isNaN(at)) return null;
    const [day, time] = local.format(at).split(' ');
    // `set_watched` stores a release date at noon UTC, and a picked day at noon here. The two differ
    // in summer, which also finds a copy whose release date was corrected later.
    const noon = time === '12:00:00';
    const noonUtc = at % HALF_DAY === 0 && at % (2 * HALF_DAY) !== 0;
    if ((noonUtc && !noon) || (noon && day === entry.release_date?.slice(0, 10))) {
      leftOut += 1;
      return null;
    }
    // Noon or midnight to the second is a date with no time.
    const hour = noon || at % HALF_DAY === 0 ? null : Number(time.slice(0, 2));
    const watch = {
      at, hour, minutes: entry.runtime ?? 0, sitting: 0, caughtUp: false,
      day: hour !== null && hour < NIGHT_END ? local.format(at - HALF_DAY).slice(0, 10) : day,
    };
    dated.push(watch);
    return watch;
  };

  for (const item of items) {
    if (item.category === 'Movies') read(item);
    if (item.category !== 'TV Shows') continue;
    for (const season of item.seasons ?? []) shelf.push({ item, season, seen: season.episodes.map(read).filter((watch) => watch !== null) });
  }

  dated.sort((a, b) => a.at - b.at);
  const sittings: Watch[][] = [];
  dated.forEach((watch, i) => {
    if (i === 0 || watch.at - dated[i - 1].at > SITTING_GAP) sittings.push([]);
    watch.sitting = sittings.length;
    sittings[sittings.length - 1].push(watch);
  });
  for (const sitting of sittings) {
    if (sitting.reduce((sum, { minutes }) => sum + minutes, 0) <= MAX_SITTING_MINUTES) continue;
    for (const watch of sitting) watch.caughtUp = true;
    leftOut += sitting.length;
  }
  const watches = dated.filter(({ caughtUp }) => !caughtUp);

  for (const { item, season, seen } of shelf) {
    // A season marked in one sitting has no length, and one with a date missing has no known start or end.
    if (season.season_number < 1 || seen.length < season.episodes.length || seen.some(({ caughtUp }) => caughtUp)) continue;
    if (new Set(seen.map(({ sitting }) => sitting)).size < 2) continue;
    const days = seen.map(({ day }) => day).sort();
    const [first, last] = [days[0], days[days.length - 1]];
    runs.push({
      titleId: item.id,
      title: item.title,
      season: season.season_number,
      episodes: seen.length,
      days: dayNumber(last) - dayNumber(first) + 1,
      ended: last,
      asAired: season.episodes.some((episode) => (episode.release_date ?? '').slice(0, 10) > first),
    });
  }

  const monthCounts = new Map<string, number>();
  for (const { day } of watches) monthCounts.set(day.slice(0, 7), (monthCounts.get(day.slice(0, 7)) ?? 0) + 1);
  const since = [...monthCounts].filter(([, count]) => count >= MIN_FIRST_MONTH).map(([month]) => month).sort()[0];
  if (!since) return null;
  const kept = watches.filter(({ day }) => day.slice(0, 7) >= since);

  const weekdays = WEEKDAYS.map(() => 0);
  const months = new Map<string, number>();
  const parts = DAY_PARTS.map(() => new Set<string>());
  for (const { day, hour, minutes } of kept) {
    // Day 0 of the calendar, 1 January 1970, was a Thursday.
    weekdays[(dayNumber(day) + 3) % 7] += minutes;
    months.set(day.slice(0, 7), (months.get(day.slice(0, 7)) ?? 0) + minutes);
    if (hour !== null) parts[hour < NIGHT_END || hour >= 21 ? 3 : hour < 12 ? 0 : hour < 17 ? 1 : 2].add(day);
  }

  // Every finished month counts, also one with nothing watched.
  const totals = SEASONS.map(() => ({ minutes: 0, months: 0 }));
  const thisMonth = local.format(now).slice(0, 7);
  for (let [year, month] = since.split('-').map(Number); ; month === 12 ? (year += 1, month = 1) : (month += 1)) {
    const key = `${year}-${String(month).padStart(2, '0')}`;
    if (key >= thisMonth) break;
    const total = totals[Math.floor(((month + 9) % 12) / 3)];
    total.minutes += months.get(key) ?? 0;
    total.months += 1;
  }

  const ownPace = runs.filter((run) => !run.asAired);
  return {
    since,
    watches: kept.length,
    leftOut,
    weekdays,
    seasons: totals.map((total) => (total.months > 0 ? total.minutes / total.months : null)),
    dayParts: new Set(parts.flatMap((days) => [...days])).size >= MIN_TIMED_DAYS ? parts.map((days) => days.size) : null,
    runs: runs.sort((a, b) => b.ended.localeCompare(a.ended) || a.title.localeCompare(b.title) || b.season - a.season),
    typicalDays: ownPace.length >= MIN_RUNS ? median(ownPace.map((run) => run.days)) : null,
  };
}
