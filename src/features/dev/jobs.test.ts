import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { JOBS, canRun, jobState, nextRun, sortJobs, type ScheduledJob } from './jobs';

const at = (iso: string) => Date.parse(iso);
const next = (schedule: string, from: string) => new Date(nextRun(schedule, at(from)) as number).toISOString();

describe('nextRun', () => {
  it('reads the schedules the jobs use, in UTC', () => {
    expect(next('30 3 * * *', '2026-03-01T03:30:00Z')).toBe('2026-03-02T03:30:00.000Z');
    expect(next('15 */2 * * *', '2026-03-01T03:00:00Z')).toBe('2026-03-01T04:15:00.000Z');
    expect(next('0 5 1 1,4,7,10 *', '2026-02-01T00:00:00Z')).toBe('2026-04-01T05:00:00.000Z');
    expect(next('*/15 * * * *', '2026-03-01T23:50:00Z')).toBe('2026-03-02T00:00:00.000Z');
    expect(next('0 9 * * 1-5', '2026-03-06T10:00:00Z')).toBe('2026-03-09T09:00:00.000Z');
  });

  it('says so rather than guess', () => {
    expect(nextRun('@daily', 0)).toBeNull();
    expect(nextRun('61 * * * *', 0)).toBeNull();
    expect(nextRun('0 0 31 2 *', 0)).toBeNull();
  });
});

const job = (overrides: Partial<ScheduledJob>): ScheduledJob => ({
  job: 'news-sync',
  schedule: '0 5 * * *',
  active: true,
  started_at: '2026-03-01T05:00:00Z',
  outcome: 'worked',
  evidence: 'record',
  duration_ms: null,
  items: null,
  ...overrides,
});
const NOW = at('2026-03-01T12:00:00Z');

describe('jobState', () => {
  it('reports the run, unless the job is off, has not run or has missed one', () => {
    expect(jobState(job({}), NOW)).toBe('worked');
    expect(jobState(job({ outcome: 'something else' }), NOW)).toBe('unknown');
    expect(jobState(job({ active: false }), NOW)).toBe('off');
    expect(jobState(job({ started_at: null, outcome: null }), NOW)).toBe('never');
    expect(jobState(job({ started_at: '2026-02-27T05:00:00Z' }), NOW)).toBe('missed');
    expect(jobState(job({ started_at: null, outcome: 'failed' }), NOW)).toBe('failed');
  });

  it('puts the jobs needing attention first', () => {
    const sorted = sortJobs([job({ job: 'a' }), job({ job: 'b', outcome: 'failed' })], NOW);
    expect(sorted.map((row) => row.job)).toEqual(['b', 'a']);
  });
});

describe('the Run buttons', () => {
  it('match the jobs the database will run', () => {
    const sql = readFileSync('supabase/schemas/92_dev.sql', 'utf8');
    const named = [...sql.matchAll(/WHEN '([a-z0-9-]+)' THEN \d+/g)].map((match) => match[1]).sort();
    expect(named).toEqual(Object.keys(JOBS).filter(canRun).sort());
  });
});
