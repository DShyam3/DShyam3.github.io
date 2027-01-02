import { describe, expect, it } from 'vitest';
import type { Episode, WatchlistItem } from './watchlist-types';
import { buildWhenWatched } from './when-watched';

const timeZone = 'Europe/London';
const now = new Date('2027-01-20T12:00:00Z');
const build = (items: WatchlistItem[]) => buildWhenWatched(items, { now, timeZone });

let id = 1;
const film = (watched_at: string | null, runtime = 60, release_date = '2020-01-01'): WatchlistItem => ({
  id: String(id++), title: 'Film', category: 'Movies', created_at: '', watched: true, watched_at, runtime, release_date,
});
const show = (title: string, season_number: number, dates: (string | null)[], release_date = '2020-01-01'): WatchlistItem => ({
  id: title, title, category: 'TV Shows', created_at: '',
  seasons: [{ season_number, episodes: dates.map((watched_at, i): Episode => ({ id: id++, episode_number: i + 1, title: '', watched: !!watched_at, watched_at, runtime: 30, release_date })) }],
});
/** `count` films on one evening. */
const evening = (day: string, count: number) => Array.from({ length: count }, () => film(`${day}T20:00:00Z`));

describe('buildWhenWatched', () => {
  it('leaves out a date that copies the release date, in summer time too, and keeps a real watch on that day', () => {
    const when = build([
      ...evening('2026-11-02', 5),
      film('2026-11-03T12:00:00+00:00', 60, '2026-11-03'),
      film('2026-07-03T12:00:00+00:00', 60, '2026-07-03'),
      // The same day picked by hand: noon in London, 11:00 UTC.
      film('2026-07-03T11:00:00+00:00', 60, '2026-07-03'),
      film('2026-11-04T21:10:07+00:00', 60, '2026-11-04'),
      film(null),
      // Copied, and the release date moved afterwards.
      film('2026-07-10T12:00:00+00:00', 60, '2026-07-11'),
    ]);
    expect(when).toMatchObject({ watches: 6, leftOut: 4, since: '2026-11' });
  });

  it('leaves out more than five hours marked together, pressed once or ticked one by one', () => {
    const ticked = Array.from({ length: 10 }, (_, i) => film(`2026-11-03T20:0${Math.floor(i / 6)}:${String((i % 6) * 9).padStart(2, '0')}Z`));
    expect(build([...evening('2026-11-02', 5), ...evening('2026-11-04', 6), ...ticked])).toMatchObject({ watches: 5, leftOut: 16 });
  });

  it('adds the hours to the weekday the evening began', () => {
    // 2 November 2026 is a Monday. 00:30 in London on Tuesday 7 July is still Monday evening.
    const when = build([...evening('2026-07-07', 5), film('2026-07-06T23:30:00Z'), film('2026-11-02T20:00:00Z', 90), film('2026-11-08T20:00:00Z', 45)]);
    expect(when?.weekdays).toEqual([150, 300, 0, 0, 0, 0, 45]);
  });

  it('starts at the first month with enough dates', () => {
    const when = build([film('2022-11-04T20:00:00Z'), ...evening('2026-09-01', 5)]);
    expect(when).toMatchObject({ since: '2026-09', watches: 5 });
    expect(build([film('2022-11-04T20:00:00Z'), ...evening('2026-09-01', 4)])).toBeNull();
    expect(build([])).toBeNull();
  });

  it('averages a season over its finished months, also one with nothing watched', () => {
    const when = build([...evening('2026-09-01', 5), ...evening('2026-11-30', 1), ...evening('2026-12-01', 3), ...evening('2027-01-05', 5)]);
    // Autumn: 300, nothing and 60. Winter: December only, as January is not over.
    expect(when?.seasons).toEqual([null, null, 120, 180]);
  });

  it('counts days for each part of the day, and a watch after midnight with the night before', () => {
    const days = Array.from({ length: 20 }, (_, i) => `2026-11-${String(i + 1).padStart(2, '0')}`);
    const nights = days.flatMap((day) => [film(`${day}T22:00:00Z`), film(`${day}T23:00:00Z`)]);
    const extra = [film('2026-11-21T01:00:00Z'), film('2026-11-10T09:00:00Z'), film('2026-11-10T17:00:00Z'), film('2026-11-25T12:00:00Z'), film('2026-11-26T00:00:00Z')];
    expect(build([...nights, ...extra])?.dayParts).toEqual([1, 0, 1, 20]);
    expect(build(nights.slice(2))?.dayParts).toBeNull();
  });

  it('times a season from its first watch to its last, over a change of clocks', () => {
    const when = build([
      ...evening('2026-10-01', 5),
      show('A', 1, ['2026-10-24T20:00:00Z', '2026-10-26T20:00:00Z']),
      show('B', 2, ['2026-11-01T20:00:00Z', '2026-11-01T21:00:00Z']),
      show('C', 1, ['2026-11-01T20:00:00Z', '2026-11-08T20:00:00Z'], '2026-11-08'),
      show('D', 1, ['2026-12-01T20:00:00Z', '2026-12-09T20:00:00Z']),
      show('E', 1, ['2026-12-11T22:30:00Z', '2026-12-12T00:30:00Z']),
    ]);
    expect(when?.runs.map(({ title, season, days, asAired }) => [title, season, days, asAired])).toEqual([
      ['E', 1, 1, false], ['D', 1, 9, false], ['C', 1, 8, true], ['B', 2, 1, false], ['A', 1, 3, false],
    ]);
    expect(when?.typicalDays).toBe(2);
  });

  it('does not time a season marked in one sitting, unfinished, part copied, or of specials', () => {
    const when = build([
      ...evening('2026-10-01', 5),
      show('Press', 1, ['2026-11-01T20:00:59Z', '2026-11-01T20:01:02Z']),
      show('Caught up', 1, [...Array.from({ length: 11 }, () => '2026-11-05T20:00:00Z'), '2026-11-14T20:00:00Z']),
      show('Unfinished', 1, ['2026-11-01T20:00:00Z', '2026-11-02T20:00:00Z', null]),
      show('Copied', 1, ['2020-01-01T12:00:00Z', '2026-11-02T20:00:00Z']),
      show('Specials', 0, ['2026-11-01T20:00:00Z', '2026-11-02T20:00:00Z']),
    ]);
    expect(when).toMatchObject({ runs: [], typicalDays: null });
  });
});
