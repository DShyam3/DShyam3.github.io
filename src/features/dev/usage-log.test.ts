import { beforeEach, describe, expect, it, vi } from 'vitest';
import { USAGE_ROW_LIMIT, fetchErrorLogRows, fetchRecentLogRows, fetchUsageRows } from './usage-log';

let total = 0;
/** Rows each later page repeats, as when calls arrive mid-read. */
let overlap = 0;
const calls: Array<[string, ...unknown[]]> = [];
const query = {
  gte: (...args: unknown[]) => record('gte', args),
  in: (...args: unknown[]) => record('in', args),
  // `total` rows behind a server that answers 1,000 at a time.
  range: (first: number, last: number) => {
    record('range', [first, last]);
    const start = Math.max(0, first - overlap);
    const length = Math.max(0, Math.min(start + (last - first) + 1, total) - start);
    return Promise.resolve({ data: Array.from({ length }, (_, i) => ({ id: start + i })), error: null });
  },
  select: (...args: unknown[]) => record('select', args),
  neq: (...args: unknown[]) => record('neq', args),
  order: (...args: unknown[]) => record('order', args),
  limit: (count: number) => {
    record('limit', [count]);
    return Promise.resolve({ data: [], error: null });
  },
};
function record(name: string, args: unknown[]) {
  calls.push([name, ...args]);
  return query;
}

const from = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from } }));

beforeEach(() => {
  calls.length = 0;
  overlap = 0;
  from.mockReset().mockReturnValue(query);
});

describe('log reads', () => {
  it('reads the newest 60 raw events for All calls, never the daily totals', async () => {
    await fetchRecentLogRows();
    expect(from).toHaveBeenCalledWith('api_usage_events');
    expect(calls).toContainEqual(['limit', 60]);
    expect(calls).toContainEqual(['order', 'occurred_at', { ascending: false }]);
    expect(calls.some(([name]) => name === 'neq')).toBe(false);
  });

  it('keeps the error log to calls that were not OK', async () => {
    await fetchErrorLogRows();
    expect(calls).toContainEqual(['neq', 'outcome', 'ok']);
    expect(calls).toContainEqual(['limit', 40]);
  });
});

describe('fetchUsageRows', () => {
  it('reads past the 1,000 one response holds', async () => {
    total = 2500;
    expect(await fetchUsageRows('2026-01-01T00:00:00Z', null)).toHaveLength(2500);
    expect(calls.filter(([name]) => name === 'range')).toHaveLength(3);
  });

  it('stops at the limit, so a view can say it was reached', async () => {
    total = 12_000;
    expect(await fetchUsageRows('2026-01-01T00:00:00Z', ['tmdb'])).toHaveLength(USAGE_ROW_LIMIT);
    expect(calls).toContainEqual(['in', 'provider', ['tmdb']]);
  });

  it('still reaches the limit when pages repeat rows', async () => {
    total = 12_000;
    overlap = 3;
    expect(await fetchUsageRows('2026-01-01T00:00:00Z', null)).toHaveLength(USAGE_ROW_LIMIT);
  });
});
