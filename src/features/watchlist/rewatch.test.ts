import { describe, expect, it } from 'vitest';
import { buildDiary, type WatchRecord } from './diary';
import { addRewatches, dayBefore, newestFirst, rewatchChoices, rowWatches, seasonChoiceLabel, type Rewatch } from './rewatch';
import { formatDayMonth } from '@/lib/format-date';

const season = (season_number: number, dates: (string | null)[]) => ({
  season_number,
  episodes: dates.map((release_date, i) => ({ episode_number: i + 1, release_date })),
});
const seen = (...keys: string[]) => (s: number, e: number) => keys.includes(`${s}.${e}`);
const TODAY = '2026-06-15';

describe('rewatchChoices', () => {
  const one = season(1, ['2024-01-01', '2024-01-08']);
  const two = season(2, ['2025-01-01']);

  it('offers the whole series first once every released season is finished', () => {
    expect(rewatchChoices([one, two], seen('1.1', '1.2', '2.1'), TODAY)).toEqual([null, 2, 1]);
  });

  it('offers only finished seasons while a released one is not', () => {
    expect(rewatchChoices([one, two], seen('1.1', '1.2'), TODAY)).toEqual([1]);
    expect(rewatchChoices([one, two], seen('1.1'), TODAY)).toEqual([]);
  });

  it('does not count a season still airing as finished', () => {
    const airing = season(2, ['2026-06-01', '2026-07-01']);
    expect(rewatchChoices([one, airing], seen('1.1', '1.2', '2.1'), TODAY)).toEqual([1]);
  });

  it('ignores an announced season and unwatched specials', () => {
    const specials = season(0, ['2023-01-01']);
    const next = season(3, ['2027-01-01']);
    expect(rewatchChoices([specials, one, next], seen('1.1', '1.2'), TODAY)).toEqual([null, 1]);
    expect(rewatchChoices([specials], seen('0.1'), TODAY)).toEqual([0]);
  });
});

it('labels and days', () => {
  expect([null, 0, 3].map(seasonChoiceLabel)).toEqual(['Whole series', 'Specials', 'Season 3']);
  expect(dayBefore('2026-03-01')).toBe('2026-02-28');
  expect(formatDayMonth('2026-01-01', { withYear: true })).toBe('1 Jan 2026');
});

const record: WatchRecord = {
  kind: 'episode', id: 1, watchedAt: new Date(2026, 0, 12, 20).toISOString(), runtime: 45,
  titleId: '7', title: 'Lanterns', poster: null, seasonNumber: 1, episodeNumber: 1, genres: [], platform: null,
};
const again = (over: Partial<Rewatch>): Rewatch => ({
  id: 1, kind: 'movie', titleId: '5', seasonNumber: null, watchedOn: '2026-01-12', title: 'Heat', poster: null, runtime: 100, ...over,
});

describe('addRewatches', () => {
  it('counts a film runtime on the day written', () => {
    const { days } = addRewatches(buildDiary([record]), [again({}), again({ id: 2, watchedOn: '2026-01-01' })]);
    expect(days.map((d) => [d.day, d.minutes, d.unknownRuntime])).toEqual([['2026-01-12', 145, 0], ['2026-01-01', 100, 0]]);
    expect(days[0].rows.map(rowWatches)).toEqual([1, 1]);
    expect(days[0].rows.flatMap((row) => row.records)).toHaveLength(1);
  });

  it('adds no runtime for a season, and marks a total beside it as a minimum', () => {
    const show = again({ kind: 'show', seasonNumber: 2, runtime: null });
    const beside = addRewatches(buildDiary([record]), [show]).days[0];
    expect([beside.minutes, beside.unknownRuntime]).toEqual([45, 1]);
    const alone = addRewatches(buildDiary([]), [show]).days[0];
    expect([alone.minutes, alone.unknownRuntime, alone.rows[0].label]).toEqual([0, 0, 'Season 2']);
  });

  it('leaves the diary as it was with none', () => {
    const diary = buildDiary([record]);
    expect(addRewatches(diary, [])).toBe(diary);
  });
});

it('orders newest first', () => {
  const list = [again({ id: 1, watchedOn: '2021-03-03' }), again({ id: 2 })];
  expect(newestFirst(list).map((r) => r.id)).toEqual([2, 1]);
});
