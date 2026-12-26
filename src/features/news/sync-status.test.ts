import { describe, expect, it } from 'vitest';
import { oldestSync } from './sync-status';

const NOW = Date.parse('2026-12-10T12:00:00Z');
const FEEDS = [{ id: 'acme', name: 'Acme Blog' }];

describe('oldestSync', () => {
  it('shows the oldest source without naming it while all are on schedule', () => {
    const rows = [
      { source: 'models', synced_at: '2026-12-10T11:00:00Z' },
      { source: 'arena:text', synced_at: '2026-12-10T09:00:00Z' },
      { source: 'feed:acme', synced_at: '2026-12-10T11:00:00Z' },
    ];
    expect(oldestSync(rows, FEEDS, NOW)).toEqual({ staleLabel: null, syncedAt: '2026-12-10T09:00:00Z' });
  });

  it('names a board or feed that keeps failing, however fresh the models are', () => {
    const fresh = { source: 'models', synced_at: '2026-12-10T11:00:00Z' };
    expect(oldestSync([fresh, { source: 'arena:webdev', synced_at: '2026-12-07T11:00:00Z' }], FEEDS, NOW))
      .toEqual({ staleLabel: 'Code scores', syncedAt: '2026-12-07T11:00:00Z' });
    expect(oldestSync([fresh, { source: 'feed:acme', synced_at: '2026-12-01T11:00:00Z' }], FEEDS, NOW)?.staleLabel).toBe('Acme Blog');
  });

  it('ignores a feed that was turned off, and says nothing with no rows', () => {
    const rows = [
      { source: 'models', synced_at: '2026-12-10T11:00:00Z' },
      { source: 'feed:gone', synced_at: '2026-06-01T11:00:00Z' },
    ];
    expect(oldestSync(rows, FEEDS, NOW)?.syncedAt).toBe('2026-12-10T11:00:00Z');
    expect(oldestSync([], FEEDS, NOW)).toBeNull();
  });
});
