/**
 * Watching something again. The first watch stays where it always was; these
 * are the later ones, each a plain YYYY-MM-DD. The day is used as written and
 * never converted through an instant, so no time zone can move it.
 */
import type { Diary, DiaryDay, DiaryRow } from './diary';
import { localNoonIso } from './watched-when';

export interface Rewatch {
  id: number;
  kind: 'movie' | 'show';
  /** movies.id or tv_shows.id, as the library writes them. */
  titleId: string;
  /** Shows only; null is the whole series. */
  seasonNumber: number | null;
  watchedOn: string;
  title: string;
  poster: string | null;
  /** Films only; a series or season rewatch has no counted runtime. */
  runtime: number | null;
}

interface SeasonLike {
  season_number: number;
  episodes: readonly { episode_number: number; release_date?: string | null }[];
}

/**
 * What of a series may be logged again, the one to offer first at the front:
 * the whole series (null) once every released season is finished, then each
 * finished season, latest first. Specials never hold the whole series back.
 */
export function rewatchChoices(
  seasons: readonly SeasonLike[],
  isWatched: (season: number, episode: number) => boolean,
  today: string,
): (number | null)[] {
  const finished: number[] = [];
  let unfinished = false;
  for (const { season_number: season, episodes } of seasons) {
    const watched = episodes.map((ep) => isWatched(season, ep.episode_number));
    const released = episodes.some((ep, i) => watched[i] || (!!ep.release_date && ep.release_date.slice(0, 10) <= today));
    if (!released) continue;
    // An episode with no date and no watch is not held against the season.
    if (watched.some(Boolean) && episodes.every((ep, i) => watched[i] || !ep.release_date)) finished.push(season);
    else if (season > 0) unfinished = true;
  }
  finished.sort((a, b) => b - a);
  return !unfinished && finished.some((season) => season > 0) ? [null, ...finished] : finished;
}

export function seasonChoiceLabel(season: number | null): string {
  if (season === null) return 'Whole series';
  return season === 0 ? 'Specials' : `Season ${season}`;
}

export function dayBefore(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d - 1));
  return date.toISOString().slice(0, 10);
}

export const newestFirst = (rewatches: readonly Rewatch[]): Rewatch[] =>
  [...rewatches].sort((a, b) => b.watchedOn.localeCompare(a.watchedOn) || b.id - a.id);

/** A rewatch is one watch however much of a series it was. */
export const rowWatches = (row: DiaryRow): number => (row.rewatch ? 1 : row.records.length);

/** A season or series rewatch: nothing is known of how long it took. */
export const isUntimed = (row: DiaryRow): boolean => row.rewatch?.kind === 'show';

function rewatchRow(rewatch: Rewatch): DiaryRow {
  const film = rewatch.kind === 'movie';
  return {
    key: `rewatch:${rewatch.id}`,
    kind: film ? 'movie' : 'episode',
    titleId: rewatch.titleId,
    title: rewatch.title,
    poster: rewatch.poster,
    // No records: nothing here may reach watched_at.
    records: [],
    minutes: film ? rewatch.runtime ?? 0 : 0,
    unknownRuntime: film && rewatch.runtime === null ? 1 : 0,
    label: film ? '' : seasonChoiceLabel(rewatch.seasonNumber),
    latestAt: localNoonIso(rewatch.watchedOn),
    rewatch,
  };
}

/**
 * The diary with each rewatch on its day. A film adds its runtime. A season or
 * series adds none, so a day total that has one beside it reads "at least".
 */
export function addRewatches(diary: Diary, rewatches: readonly Rewatch[]): Diary {
  if (rewatches.length === 0) return diary;
  const added = new Map<string, DiaryRow[]>();
  for (const rewatch of rewatches) {
    added.set(rewatch.watchedOn, [...(added.get(rewatch.watchedOn) ?? []), rewatchRow(rewatch)]);
  }
  const known = new Map(diary.days.map((day) => [day.day, day]));
  const days: DiaryDay[] = [...new Set([...known.keys(), ...added.keys()])]
    .sort((a, b) => b.localeCompare(a))
    .map((day) => {
      const more = added.get(day);
      const had = known.get(day);
      if (!more) return had!;
      const rows = [...(had?.rows ?? []), ...more].sort(
        (a, b) => Date.parse(b.latestAt) - Date.parse(a.latestAt) || a.title.localeCompare(b.title),
      );
      const minutes = rows.reduce((sum, row) => sum + row.minutes, 0);
      const unknown = rows.reduce((sum, row) => sum + row.unknownRuntime, 0);
      const untimed = rows.filter(isUntimed).length;
      return { day, rows, minutes, unknownRuntime: unknown + (minutes > 0 || unknown > 0 ? untimed : 0) };
    });
  return { ...diary, days };
}
