import type { LiveWindow } from './api-status';

export type Coverage = {
  key: string; total: number; filled: number; checked: number | null;
  retry: number | null; refresh: number | null;
};
export type Snapshot = Omit<Coverage, 'retry' | 'refresh'> & { day: string };
export type Run = {
  job: string; started_at: string; finished_at: string | null;
  total: number; done: number; filled: number; failed: number;
};
const workKeys = ['books', 'books_ready', 'title_refresh', 'streaming', 'episode_ids', 'episode_shared', 'episode_seasons'] as const;
type Work = Record<typeof workKeys[number], number>;
export type Progress = { rows: Coverage[]; history: Snapshot[]; runs: Run[]; work?: Work };

const count = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0;
const record = (item: unknown): item is Record<string, unknown> => !!item && typeof item === 'object';
const validWork = (work: unknown): work is Work => record(work) && workKeys.every(key => count(work[key]))
  && Number(work.books_ready) <= Number(work.books);
const valid = (item: unknown) => record(item) && typeof item.key === 'string'
  && count(item.total) && count(item.filled) && item.filled <= item.total
  && (item.checked === null || count(item.checked) && item.checked >= item.filled && item.checked <= item.total);
const timestamp = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value));

const auditKeys = ['groups', 'episodes', 'shows', 'unavailable', 'added', 'changed', 'cleared', 'rematched', 'recovered'] as const;
type EpisodeChange = {
  show_title: string; season_number: number; episode_number: number; changed_at: string;
  old_imdb_id: string | null; new_imdb_id: string | null; old_rating: number | null; new_rating: number | null;
};
type EpisodeAudit = Record<typeof auditKeys[number], number> & { recent: EpisodeChange[] };

export function readEpisodeRatingAudit(value: unknown): EpisodeAudit {
  if (!record(value) || !auditKeys.every(key => count(value[key]))
    || Number(value.recovered) > Number(value.added) || Number(value.shows) > Number(value.groups)
    || Number(value.episodes) < 2 * Number(value.groups)
    || Boolean(value.episodes) !== Boolean(value.groups) || Boolean(value.groups) !== Boolean(value.shows)
    || !Array.isArray(value.recent) || value.recent.length > 20 || !value.recent.every(r => record(r)
      && typeof r.show_title === 'string' && count(r.season_number) && count(r.episode_number) && timestamp(r.changed_at)
      && [r.old_imdb_id, r.new_imdb_id].every(id => id === null || typeof id === 'string' && /^tt[0-9]{7,10}$/.test(id))
      && [r.old_rating, r.new_rating].every(n => n === null || typeof n === 'number' && n >= 0 && n <= 10))) {
    throw new Error('Invalid episode rating audit');
  }
  return value as EpisodeAudit;
}

export function readProgress(value: unknown, previous?: Progress): Progress {
  if (!record(value) || !Array.isArray(value.runs) || !value.runs.every(r => record(r)
    && typeof r.job === 'string' && timestamp(r.started_at) && (r.finished_at === null || timestamp(r.finished_at))
    && [r.total, r.done, r.filled, r.failed].every(count))) throw new Error('Invalid job counts');
  if (previous) return { ...previous, runs: value.runs };
  if (!Array.isArray(value.rows) || !value.rows.every(r => valid(r)
    && (r.retry === null || count(r.retry) && r.retry <= r.total - r.checked)
    && (r.refresh === null || count(r.refresh) && r.refresh <= r.total))
    || !Array.isArray(value.history) || !value.history.every(p => valid(p) && timestamp(p.day))) {
    throw new Error('Invalid coverage counts');
  }
  // Older deployments still supply valid coverage without a work breakdown.
  const work = value.work;
  if (work === undefined) return { rows: value.rows, history: value.history, runs: value.runs };
  if (!validWork(work)) throw new Error('Invalid work counts');
  return { rows: value.rows, history: value.history, runs: value.runs, work };
}

export function isRunning(run: Run, now: number) {
  return !run.finished_at && now - Date.parse(run.started_at) < 300_000;
}

export const formatCount = (n: number) => n.toLocaleString('en-GB');
export const percent = (n: number, total: number) => total === 0 ? '—'
  : Math.min(n < total ? 99.9 : 100, Math.round(1000 * n / total) / 10) + '%';

const day = 86_400_000;
type Forecast = { label: string; stalled?: boolean; paused?: boolean; range?: [number, number]; steady?: boolean };

// Estimate when the unattempted queue clears, never when a provider will publish a score.
export function forecast(row: Coverage, history: Snapshot[], now: number, budget?: LiveWindow | null, work?: Work): Forecast {
  if (!row.total) return { label: 'No eligible records' };
  if (row.total === row.filled) return { label: 'Complete' };
  if (row.checked === null) return { label: 'Check history unavailable' };
  const left = row.total - row.checked;
  if (!left) return { label: 'First pass complete' };
  if (row.key === 'streaming' && budget === null) return { label: 'Paused until the billing period is confirmed', paused: true };
  if (row.key === 'episodes' && work?.episode_shared) return { label: 'Waiting for episode matches' };
  if (['streaming', 'imdb', 'rt', 'metascore', 'episodes'].includes(row.key) && !budget) return { label: 'Waiting for quota data' };
  if (budget && budget.count >= budget.cap) return { label: 'Waiting for quota reset' };
  if (row.retry === left) return { label: 'Waiting for retries' };
  const pending = (s: Snapshot) => s.total - (s.checked ?? 0);
  const last = history.at(-1);
  if (!last || history.length < 8 || now - Date.parse(last.day) > day * 2
    || history.some((p, i) => p.checked === null || p.key !== row.key || Date.parse(p.day) > now
      || (i > 0 && Date.parse(p.day) - Date.parse(history[i - 1].day) !== day))) {
    return { label: 'Collecting daily history' };
  }
  const week = history.slice(-8);
  if (week.every(p => pending(p) === left && p.total === row.total)) {
    return { label: 'No progress in 7 days', stalled: true };
  }
  // Only credit net reductions. Shrinking libraries and one-off imports distort the trend.
  if (history.some((p, i) => i && p.total < history[i - 1].total) || row.total < last.total
    || week.filter((p, i) => i && pending(p) < pending(week[i - 1])).length < 3) {
    return { label: 'No steady pace yet' };
  }
  const rates = [week, history].map(points => (pending(points[0]) - pending(last)) / (points.length - 1));
  if (Math.min(...rates) <= 0) return { label: 'No steady pace yet' };
  if (row.key === 'streaming' && budget && (work?.streaming ?? left) > budget.cap - budget.count) {
    return { label: 'More than this period’s remaining allowance' };
  }
  const low = Math.ceil(left / Math.max(...rates));
  const high = Math.ceil(left / Math.min(...rates));
  if (high > 365 || (row.key === 'streaming' && budget?.budgetResetsAt && now + high * day > budget.budgetResetsAt)) {
    return { label: 'Beyond the forecast window' };
  }
  const steady = history.length >= 15 && Math.max(...rates) / Math.min(...rates) <= 1.25;
  return { steady, label: 'First pass in about ' + (low === high ? low : low + '–' + high) + (high === 1 ? ' day' : ' days'), range: [low, high] };
}

type Budgets = { omdb?: LiveWindow | null; streaming?: LiveWindow | null };

export function coverageRows(data: Progress | null | undefined, now: number, budgets: Budgets) {
  const history = new Map<string, Snapshot[]>();
  for (const point of data?.history ?? []) {
    const series = history.get(point.key);
    if (series) series.push(point);
    else history.set(point.key, [point]);
  }
  return new Map(data?.rows.map(row => {
    const points = history.get(row.key) ?? [];
    const budget = row.key === 'streaming' ? budgets.streaming
      : ['imdb', 'metascore', 'episodes', 'rt'].includes(row.key) ? budgets.omdb : undefined;
    const estimate = forecast(row, points, now, budget, data.work);
    return [row.key, { row, points, estimate, budget }];
  }));
}
