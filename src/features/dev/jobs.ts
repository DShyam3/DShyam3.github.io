/**
 * The scheduled jobs on /dev: their names, when each runs next, and what its
 * last run reads as. Rows come from `get_scheduled_jobs` (supabase/schemas/92_dev.sql).
 */

export type JobOutcome = 'worked' | 'partly' | 'failed' | 'running' | 'unknown';
export type JobState = JobOutcome | 'missed' | 'off' | 'never';

export interface ScheduledJob {
  job: string;
  schedule: string;
  active: boolean;
  started_at: string | null;
  outcome: string | null;
  /** What the outcome rests on: the function's own record, its answer, the scheduler, or 'none' recorded. */
  evidence: string | null;
  duration_ms: number | null;
  items: number | null;
}

interface JobInfo {
  name: string;
  /** What `items` counts, where the job records a count. */
  unit?: string;
  /** Why there is no Run button. Jobs without this are the ones `run_scheduled_job` names. */
  noRun?: string;
}

export const JOBS: Record<string, JobInfo> = {
  'dev-backfill-snapshot': { name: 'Backfill coverage history', noRun: 'Recorded daily.' },
  'api-usage-rollup': { name: 'API usage totals' },
  'books-nightly-fill': { name: 'Book covers and details', unit: 'books filled in' },
  'finance-daily-snapshot': { name: 'Finance daily snapshot' },
  'links-daily-check': { name: 'Saved link checks', unit: 'links checked' },
  'merchant-logo-nightly': { name: 'Merchant logos' },
  'news-sync': { name: 'News', unit: 'sources updated' },
  'truelayer-daily-sync': { name: 'Bank sync', unit: 'new transactions', noRun: 'Run it with Sync in Finance.' },
  'uk-bank-holidays-quarterly-sync': { name: 'UK bank holidays', unit: 'dates saved' },
  'watchlist-daily-sync-0': { name: 'Watchlist sync, part 1 of 3', unit: 'titles synced' },
  'watchlist-daily-sync-1': { name: 'Watchlist sync, part 2 of 3', unit: 'titles synced' },
  'watchlist-daily-sync-2': { name: 'Watchlist sync, part 3 of 3', unit: 'titles synced' },
};

export const jobName = (job: string) => JOBS[job]?.name ?? job;
export const canRun = (job: string) => job in JOBS && !JOBS[job].noRun;

/** One cron field as the values it allows: *, a step, a list or ranges. */
function cronField(field: string, min: number, max: number): number[] | null {
  const values = new Set<number>();
  for (const part of field.split(',')) {
    const match = /^(\*|(\d+)(?:-(\d+))?)(?:\/(\d+))?$/.exec(part);
    if (!match) return null;
    const [, range, from, to, step] = match;
    const first = range === '*' ? min : Number(from);
    const last = range === '*' || (step && !to) ? max : Number(to ?? from);
    if (first < min || last > max || step === '0') return null;
    for (let value = first; value <= last; value += Number(step ?? 1)) values.add(value);
  }
  return [...values].sort((a, b) => a - b);
}

/** The first time after `afterMs` a five-field schedule fires, in UTC as pg_cron reads it. Null if unreadable. */
export function nextRun(schedule: string, afterMs: number): number | null {
  const fields = schedule.trim().split(/\s+/);
  if (fields.length !== 5) return null;
  const limits = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 6]];
  const parsed = fields.map((field, i) => cronField(field, limits[i][0], limits[i][1]));
  if (parsed.some((values) => !values)) return null;
  const [minutes, hours, days, months, weekdays] = parsed as number[][];
  const day = new Date(afterMs);
  day.setUTCHours(0, 0, 0, 0);
  // A year and a bit covers every schedule that can fire at all, bar 29 February.
  for (let i = 0; i <= 400; i++, day.setUTCDate(day.getUTCDate() + 1)) {
    if (!months.includes(day.getUTCMonth() + 1)) continue;
    const byDate = days.includes(day.getUTCDate());
    const byWeekday = weekdays.includes(day.getUTCDay());
    // Cron runs on either when both are restricted, else on the restricted one.
    const due = fields[2] !== '*' && fields[4] !== '*' ? byDate || byWeekday : byDate && byWeekday;
    if (!due) continue;
    for (const hour of hours) {
      for (const minute of minutes) {
        const at = day.getTime() + (hour * 60 + minute) * 60_000;
        if (at > afterMs) return at;
      }
    }
  }
  return null;
}

/** A run this far past due with nothing started reads as missed. */
const MISSED_AFTER_MS = 60 * 60 * 1000;

export function jobState(job: ScheduledJob, nowMs: number): JobState {
  if (!job.active) return 'off';
  // A run that failed to start has no time.
  if (!job.started_at) return job.outcome === 'failed' ? 'failed' : 'never';
  const due = nextRun(job.schedule, Date.parse(job.started_at));
  if (due != null && nowMs - due > MISSED_AFTER_MS) return 'missed';
  return job.outcome === 'worked' || job.outcome === 'partly' || job.outcome === 'failed' || job.outcome === 'running'
    ? job.outcome
    : 'unknown';
}

/** A line under a job whose label alone would mislead. */
export const evidenceNote = (job: ScheduledJob) =>
  job.outcome === 'failed' && job.evidence === 'none'
    ? 'It recorded nothing, so it did not finish its work.'
    : job.outcome === 'unknown' && job.evidence === 'answer'
      ? 'It answered, but keeps no record of the result.'
      : null;

export const STATE_LABELS: Record<JobState, string> = {
  worked: 'Worked',
  partly: 'Partly worked',
  failed: 'Failed',
  running: 'Running',
  unknown: 'Unknown',
  missed: 'Missed',
  off: 'Off',
  never: 'Not run yet',
};

export const NEEDS_ATTENTION: readonly JobState[] = ['failed', 'partly', 'missed', 'off'];

/** Those needing attention first, the rest as they came. */
export const sortJobs = <T extends ScheduledJob>(jobs: readonly T[], nowMs: number): T[] =>
  [...jobs].sort((a, b) => Number(NEEDS_ATTENTION.includes(jobState(b, nowMs))) - Number(NEEDS_ATTENTION.includes(jobState(a, nowMs))));

export const formatWait = (seconds: number) =>
  seconds < 60 ? `${seconds} s` : `${Math.ceil(seconds / 60)} min`;
