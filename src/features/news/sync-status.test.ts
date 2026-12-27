import { describe, expect, it } from 'vitest';
import { oldestSync } from './sync-status';

const NOW = Date.parse('2026-12-10T12:00:00Z');
const FEEDS = [{ id: 'acme', name: 'Acme Blog' }];

const all = (times: Record<string, string> = {}) =>
  ['models', 'arena:text', 'arena:webdev', 'arena:vision', 'arena:eci', 'feed:acme']
    .map((source) => ({ source, synced_at: times[source] ?? '2026-12-10T11:00:00Z' }));

describe('oldestSync', () => {
  it('shows the oldest source without naming it while all are on schedule', () => {
    expect(oldestSync(all({ 'arena:text': '2026-12-10T09:00:00Z' }), FEEDS, NOW))
      .toEqual({ staleLabel: null, syncedAt: '2026-12-10T09:00:00Z' });
  });

  it('names a board or feed that keeps failing, however fresh the models are', () => {
    expect(oldestSync(all({ 'arena:webdev': '2026-12-07T11:00:00Z' }), FEEDS, NOW))
      .toEqual({ staleLabel: 'Code scores', syncedAt: '2026-12-07T11:00:00Z' });
    expect(oldestSync(all({ 'feed:acme': '2026-12-01T11:00:00Z' }), FEEDS, NOW)?.staleLabel).toBe('Acme Blog');
  });

  it('names a source that has never refreshed', () => {
    expect(oldestSync(all(), [...FEEDS, { id: 'new', name: 'New Blog' }], NOW)).toEqual({ staleLabel: 'New Blog', syncedAt: null });
    const added = (created_at: string) => oldestSync(all(), [...FEEDS, { id: 'new', name: 'New Blog', created_at }], NOW)?.staleLabel;
    expect([added('2026-12-10T11:30:00Z'), added('2026-12-09T11:30:00Z')]).toEqual([null, 'New Blog']);
  });

  it('ignores a feed that was turned off, and says nothing with no rows', () => {
    expect(oldestSync([...all(), { source: 'feed:gone', synced_at: '2026-06-01T11:00:00Z' }], FEEDS, NOW)?.syncedAt).toBe('2026-12-10T11:00:00Z');
    expect(oldestSync([], FEEDS, NOW)).toBeNull();
  });
});
