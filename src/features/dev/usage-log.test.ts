import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchErrorLogRows, fetchRecentLogRows } from './usage-log';

const calls: Array<[string, ...unknown[]]> = [];
const query = {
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
