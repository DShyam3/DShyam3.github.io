import { describe, expect, it } from 'vitest';
import { coverageRows, forecast, isRunning, percent, readEpisodeRatingAudit, readProgress, type Coverage, type Snapshot } from './backfill';

const now = Date.parse('2026-12-30T10:00:00Z');
const day = 86_400_000;
const row: Coverage = { key: 'imdb', total: 100, filled: 70, checked: 80, retry: 0, refresh: 2 };
const points: Snapshot[] = Array.from({ length: 15 }, (_, i) => ({
  key: 'imdb', day: new Date(now - (14 - i) * day).toISOString().slice(0, 10),
  total: 100, filled: 50 + i, checked: 80 - (14 - i) * (i < 7 ? 2 : 1),
}));
const budget = { cap: 900, count: 800, resetsInSec: null, budgetResetsAt: now + day * 21 };
const streamingBudget = { ...budget, cap: 990 };
const progress = { runs: [], rows: [row], history: points };

describe('episode rating audit', () => {
  const change = {
    show_title: 'Example', season_number: 2, episode_number: 4, changed_at: '2026-12-31T06:00:00+00:00',
    old_imdb_id: null, new_imdb_id: 'tt1000000', old_rating: null, new_rating: 10,
  };
  const audit = { groups: 3, episodes: 7, shows: 2, unavailable: 8, added: 1, recovered: 1, changed: 0, cleared: 0, rematched: 0, recent: [change] };
  it('keeps recovered scores within additions and preserves zero scores and missing matches', () => {
    const data = { ...audit, recent: [change, { ...change, old_rating: 0, new_rating: null, new_imdb_id: null }] };
    expect(readEpisodeRatingAudit(data)).toEqual(data);
  });
  it('rejects missing, inconsistent or malformed results instead of showing zeros', () => {
    expect(() => readEpisodeRatingAudit(null)).toThrow();
    for (const patch of [{ cleared: undefined }, { groups: -1 }, { episodes: 5 }, { shows: 4 }, { recovered: 2 },
      { unavailable: 0.5 }, { recent: null }, { recent: Array(21).fill(change) }]) {
      expect(() => readEpisodeRatingAudit({ ...audit, ...patch })).toThrow();
    }
    for (const patch of [{ changed_at: 'yesterday' }, { new_rating: 11 }, { old_rating: 'N/A' },
      { new_imdb_id: 'bad' }, { show_title: null }, { episode_number: -1 }]) {
      expect(() => readEpisodeRatingAudit({ ...audit, recent: [{ ...change, ...patch }] })).toThrow();
    }
  });
});

describe('coverage readings', () => {
  it('keeps distinct work across light polls and supports older full responses', () => {
    const work = { books: 8, books_ready: 6, title_refresh: 2, streaming: 3, episode_ids: 6, episode_shared: 2, episode_seasons: 1 };
    const data = readProgress({ ...progress, rows: [{ ...row, key: 'episodes' }], work });
    expect(readProgress({ runs: [] }, data).work).toEqual(work);
    expect(readProgress(progress).work).toBeUndefined();
    expect(coverageRows(data, now, { omdb: budget }).get('episodes')?.estimate.label).toContain('matches');
    const streaming = { ...row, key: 'streaming' };
    const trend = points.map(p => ({ ...p, key: streaming.key }));
    expect(forecast(streaming, trend, now, { ...streamingBudget, count: 987 }, work).range).toEqual([10, 20]);
    expect(forecast(streaming, trend, now, { ...streamingBudget, count: 988 }, work).range).toBeUndefined();
    for (const patch of [{ books_ready: 9 }, { episode_ids: -1 }, { streaming: null }, { episode_shared: 1.5 }]) {
      expect(() => readProgress({ ...progress, work: { ...work, ...patch } })).toThrow();
    }
  });
  it('keeps a recent interrupted worker visible until its lease expires', () => {
    const run = { job: 'news-sync', started_at: new Date(now).toISOString(), finished_at: null, done: 1, total: 3, failed: 0, filled: 0 };
    const live = readProgress({ runs: [run] }, readProgress(progress));
    expect(live.rows).toBe(progress.rows);
    expect(isRunning(run, now + 299999)).toBe(true);
    expect(isRunning(run, now + 300000)).toBe(false);
    expect(isRunning({ ...run, finished_at: run.started_at }, now)).toBe(false);
  });
  it('rejects impossible counts and invalid readings instead of showing a fake percentage', () => {
    for (const patch of [{ filled: 81 }, { checked: 101 }, { total: -1 }, { retry: 21 }]) {
      expect(() => readProgress({ ...progress, rows: [{ ...row, ...patch }] })).toThrow();
    }
    expect(() => readProgress({ runs: [{}] })).toThrow();
    expect(percent(0, 0)).toBe('—');
    expect(percent(99999, 100000)).toBe('99.9%');
    expect(percent(100, 100)).toBe('100%');
  });
  it('keeps an unknown history distinct from a confirmed miss or an empty library', () => {
    expect(forecast({ ...row, checked: 100 }, [], now).label).toBe('First pass complete');
    expect(forecast({ ...row, checked: null }, [], now).label).toMatch(/unavailable/);
    expect(forecast({ ...row, filled: 0, total: 0, checked: 0 }, [], now).label).toMatch(/No eligible/);
    expect(forecast({ ...row, retry: 20 }, points, now, budget).label).toMatch(/retries/);
  });
  it('estimates outstanding checks using net rates over the recent week and full sample', () => {
    expect(coverageRows(progress, now, { omdb: budget }).get('imdb')?.estimate.range).toEqual([10, 20]);
    expect(forecast({ ...row, total: 110 }, points, now, budget).range).toEqual([15, 30]);
    expect(forecast(row, points.map(p => ({ ...p, total: p.total + 10 })), now, budget).range).toBeUndefined();
  });
  it('does not guess across an exhausted allowance, pause or billing boundary', () => {
    const link = { ...row, key: 'streaming' };
    const trend = points.map(p => ({ ...p, key: link.key }));
    expect(forecast(link, trend, now, null).label).toMatch(/Paused/);
    expect(forecast(link, trend, now).label).toMatch(/quota data/);
    expect(forecast(row, points, now, null).range).toBeUndefined();
    expect(forecast(link, trend, now, { ...streamingBudget, count: 990 }).label).toMatch(/reset/);
    expect(forecast(link, trend, now, { ...streamingBudget, count: 985 }).range).toBeUndefined();
    expect(forecast(link, trend, now, { ...streamingBudget, budgetResetsAt: now + day }).range).toBeUndefined();
  });
  it('needs consecutive fresh observations and distinguishes a stall from sparse data', () => {
    expect(forecast(row, points.slice(-7), now, budget).range).toBeUndefined();
    expect(forecast(row, points, now + 3 * day, budget).range).toBeUndefined();
    expect(forecast(row, points.filter((_, i) => i !== 10), now, budget).range).toBeUndefined();
    const flat = points.map(p => ({ ...p, checked: 80 }));
    expect(forecast(row, flat, now, budget).stalled).toBe(true);
    expect(forecast({ ...row, checked: 100 }, flat, now, budget).stalled).toBeUndefined();
  });
});
