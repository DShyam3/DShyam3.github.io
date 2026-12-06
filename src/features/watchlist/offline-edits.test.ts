import { beforeEach, describe, expect, it, vi } from 'vitest';

const { rpc, toastInfo } = vi.hoisted(() => ({ rpc: vi.fn(), toastInfo: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc } }));
vi.mock('sonner', () => ({ toast: { info: toastInfo } }));
import {
  MAX_OFFLINE_EDIT_AGE_MS,
  forgetQueued,
  groupWatches,
  isNetworkFailure,
  withQueuedRatings,
  queueRating,
  queuedWatches,
  queueWatched,
  readOfflineEdits,
  sendOfflineEdits,
  withOfflineEdits,
  withoutSettled,
  type OfflineEdits,
} from './offline-edits';
import { localNoonIso } from './watched-when';
import type { WatchlistItem } from './WatchlistContext';

const now = new Date('2026-12-05T21:40:00Z');

const film: WatchlistItem = { id: '3', title: 'Heat', category: 'Movies', created_at: '', watched: false, watched_at: null };
const show: WatchlistItem = {
  id: '3',
  title: 'Severance',
  category: 'TV Shows',
  created_at: '',
  seasons: [{
    id: 30,
    season_number: 1,
    episodes: [
      { id: 301, episode_number: 1, title: '', watched: true },
      { id: 302, episode_number: 2, title: '', watched: false },
    ],
  }],
};

describe('offline edits', () => {
  it('queues the end state, keeping the moment a "now" watch was made', () => {
    expect(queuedWatches('episode', [302], true, undefined, now)).toEqual([
      { kind: 'episode', id: 302, watched: true, when: 'at', at: now.toISOString() },
    ]);
    expect(queuedWatches('movie', [3], true, { mode: 'at', date: '2026-12-01' }, now)[0])
      .toMatchObject({ when: 'at', at: localNoonIso('2026-12-01') });
    expect(queuedWatches('movie', [3], true, { mode: 'release' }, now)[0]).toMatchObject({ when: 'release', at: null });
    expect(queuedWatches('episode', [301], false, { mode: 'at', date: '2026-12-01' }, now)[0])
      .toMatchObject({ watched: false, when: 'now', at: null });
  });

  it('lays queued marks over a library read and leaves the rest untouched', () => {
    const edits: OfflineEdits = {
      watched: {
        'movie:3': { kind: 'movie', id: 3, watched: true, when: 'at', at: now.toISOString() },
        'episode:301': { kind: 'episode', id: 301, watched: false, when: 'now', at: null },
      },
      ratings: {},
    };
    const [nextFilm, nextShow] = withOfflineEdits([film, show], edits);
    expect(nextFilm).toMatchObject({ watched: true, watched_at: now.toISOString() });
    expect(nextShow.seasons?.[0].episodes.map((ep) => ep.watched)).toEqual([false, false]);
    expect(nextShow.seasons?.[0].episodes[1]).toBe(show.seasons?.[0].episodes[1]);

    const items = [film, show];
    expect(withOfflineEdits(items, { watched: {}, ratings: {} })).toBe(items);
    // Already in the read: nothing to lay over.
    const sent = { watched: { 'episode:301': { kind: 'episode' as const, id: 301, watched: true, when: 'now' as const, at: null } }, ratings: {} };
    expect(withOfflineEdits(items, sent)).toBe(items);
  });

  it('sends marks that share a state in one call', () => {
    const at = now.toISOString();
    const groups = groupWatches({
      'episode:1': { kind: 'episode', id: 1, watched: true, when: 'at', at },
      'episode:2': { kind: 'episode', id: 2, watched: true, when: 'at', at },
      'episode:3': { kind: 'episode', id: 3, watched: false, when: 'now', at: null },
      'movie:1': { kind: 'movie', id: 1, watched: true, when: 'at', at },
    });
    expect(groups.map((group) => group.map(([key]) => key))).toEqual([['episode:1', 'episode:2'], ['episode:3'], ['movie:1']]);
  });

  it('removes only what was settled, keeping an entry changed while it was sent', () => {
    const watching = { kind: 'episode' as const, id: 1, watched: true, when: 'now' as const, at: null };
    const settled: OfflineEdits = { watched: { 'episode:1': watching }, ratings: { 'movie_id:3': { target: { movie_id: 3 }, rating: 8 } } };
    const current: OfflineEdits = {
      watched: { 'episode:1': { ...watching, watched: false }, 'episode:2': { ...watching, id: 2 } },
      ratings: { 'movie_id:3': { target: { movie_id: 3 }, rating: 8 } },
    };
    expect(withoutSettled(current, settled)).toEqual({
      watched: { 'episode:1': { ...watching, watched: false }, 'episode:2': { ...watching, id: 2 } },
      ratings: {},
    });
  });

  it('tells a write that never left the device from one the database refused', () => {
    expect(isNetworkFailure({ code: '', message: 'TypeError: Failed to fetch' })).toBe(true);
    expect(isNetworkFailure({ code: '42501', message: 'forbidden' })).toBe(false);
    expect(isNetworkFailure(null)).toBe(false);
  });
});

describe('sending offline edits', () => {
  beforeEach(() => {
    const stored = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => { stored.set(key, value); },
      removeItem: (key: string) => { stored.delete(key); },
    });
    rpc.mockReset().mockImplementation(async (_method, args) => ({ data: args.p_ids.length, error: null }));
  });

  it('sends every kept edit and empties the queue', async () => {
    queueWatched('episode', [301, 302], true, undefined, 'owner');
    queueWatched('movie', [3], false, undefined, 'owner');
    queueRating({ movie_id: 3 }, 8, 'owner');

    expect(await sendOfflineEdits('owner')).toEqual({ sent: 4, refused: 0 });
    expect(rpc).toHaveBeenCalledTimes(3);
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_kind: 'episode', p_ids: [301, 302], p_watched: true, p_when: 'at' });
    expect(rpc.mock.calls[2][1]).toMatchObject({ p_kind: 'movie_id', p_ids: [3], p_rating: 8, p_owner: 'owner' });
    expect(readOfflineEdits('owner')).toEqual({ watched: {}, ratings: {} });
  });

  it('stops at a write that should wait, and keeps it and everything after it', async () => {
    queueWatched('episode', [301], true, undefined, 'owner');
    queueWatched('movie', [3], true, undefined, 'owner');
    queueRating({ movie_id: 3 }, 8, 'owner');
    rpc.mockResolvedValueOnce({ data: 1, error: null }).mockResolvedValueOnce({ error: { code: '', message: 'TypeError: Load failed' } });

    expect(await sendOfflineEdits('owner')).toEqual({ sent: 1, refused: 0 });
    const left = readOfflineEdits('owner');
    expect(Object.keys(left.watched)).toEqual(['movie:3']);
    expect(Object.keys(left.ratings)).toEqual(['movie_id:3']);
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it('drops and counts a write the database refuses for good', async () => {
    queueWatched('episode', [999], true, undefined, 'owner');
    rpc.mockResolvedValueOnce({ error: { code: '22023', message: 'p_at must not be in the future' } });

    expect(await sendOfflineEdits('owner')).toEqual({ sent: 0, refused: 1 });
    expect(readOfflineEdits('owner')).toEqual({ watched: {}, ratings: {} });
  });

  it('keeps an edit through an outage: a gateway page, a timeout, no session yet', async () => {
    queueWatched('episode', [301], true, undefined, 'owner');
    for (const error of [{ message: '<html>502 Bad Gateway</html>' }, { code: '57014', message: 'timeout' }, { code: '42501', message: 'forbidden' }]) {
      rpc.mockResolvedValueOnce({ error });
      expect(await sendOfflineEdits('owner')).toEqual({ sent: 0, refused: 0 });
      expect(Object.keys(readOfflineEdits('owner').watched)).toEqual(['episode:301']);
    }
  });

  it('forgets a queued state that a later online write overtook, and lays queued scores over a read', () => {
    queueWatched('episode', [301, 302], true, undefined, 'owner');
    queueRating({ movie_id: 3 }, 8, 'owner');
    expect(withQueuedRatings([{ movie_id: 3, tv_show_id: null, season_id: null, episode_id: null, rating: 5 }], readOfflineEdits('owner')))
      .toEqual([{ movie_id: 3, tv_show_id: null, season_id: null, episode_id: null, rating: 8 }]);

    forgetQueued('owner', { kind: 'episode', ids: [301] }, { movie_id: 3 }, Date.now());
    expect(readOfflineEdits('owner')).toEqual({ userId: 'owner', watched: { 'episode:302': expect.objectContaining({ id: 302 }) }, ratings: {} });
  });

  it('refuses to replay a queue bound to another user id', async () => {
    queueWatched('movie', [3], true, undefined, 'user-a');
    expect(readOfflineEdits('user-b')).toEqual({ watched: {}, ratings: {} });
    expect(await sendOfflineEdits('user-b')).toEqual({ sent: 0, refused: 0 });
    expect(rpc).not.toHaveBeenCalled();

    expect(await sendOfflineEdits('user-a')).toEqual({ sent: 1, refused: 0 });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('leaves per-owner queues intact across sign-outs, account switches and anonymous reads', async () => {
    queueRating({ movie_id: 3 }, 6, 'alice');
    queueRating({ movie_id: 3 }, 9, 'bob');
    expect(Object.values(readOfflineEdits('alice').ratings)[0].rating).toBe(6);
    expect(readOfflineEdits(null)).toEqual({ watched: {}, ratings: {} });
    expect(() => queueRating({ movie_id: 3 }, 4, null)).toThrow();
    expect(await sendOfflineEdits(null)).toEqual({ sent: 0, refused: 0 });
    await sendOfflineEdits('bob');
    expect(Object.values(readOfflineEdits('alice').ratings)[0].rating).toBe(6);
  });

  it('passes action time for a rating clear and settles a newer server edit without overwriting it', async () => {
    const editedAt = now.getTime();
    queueRating({ movie_id: 3 }, null, 'owner', editedAt);
    rpc.mockResolvedValueOnce({ data: 0, error: null });
    expect(await sendOfflineEdits('owner', editedAt + 5000)).toEqual({ sent: 0, refused: 0, superseded: 1 });
    expect(rpc).toHaveBeenCalledWith('replay_watchlist_edit', {
      p_ids: [3], p_kind: 'movie_id', p_owner: 'owner', p_edited_at: now.toISOString(),
    });
    expect(readOfflineEdits('owner')).toEqual({ watched: {}, ratings: {} });
  });

  it('restores a legacy owner queue only for its named owner and preserves newer queued actions during an online save', async () => {
    const editedAt = now.getTime();
    const entry = { target: { movie_id: 3 }, rating: 6, queuedAt: editedAt };
    const legacy = { watched: {}, ratings: { 'movie_id:3': entry } };
    localStorage.setItem('watchlist-offline-edits', JSON.stringify(legacy));
    expect(await sendOfflineEdits('alice', editedAt)).toEqual({ sent: 0, refused: 0 });
    localStorage.setItem('watchlist-offline-edits', JSON.stringify({ ...legacy, userId: 'alice' }));
    queueRating({ movie_id: 3 }, 8, 'bob', editedAt);
    forgetQueued('alice', null, entry.target, editedAt - 1);
    expect(readOfflineEdits('alice', editedAt).ratings['movie_id:3']).toEqual(entry);
    expect(await sendOfflineEdits('alice', editedAt)).toEqual({ sent: 1, refused: 0 });
    expect(readOfflineEdits('bob', editedAt).ratings['movie_id:3'].rating).toBe(8);
  });

  it('prunes a queue made entirely of expired edits and notifies once', async () => {
    const oldTs = now.getTime() - MAX_OFFLINE_EDIT_AGE_MS - 1;
    queueWatched('movie', [3], true, undefined, 'owner', oldTs);
    expect(await sendOfflineEdits('owner', now.getTime())).toEqual({ sent: 0, refused: 0, expired: 1 });
    expect(await sendOfflineEdits('owner', now.getTime())).toEqual({ sent: 0, refused: 0 });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('updates an episode date even when its existing watched flag already matches the queue', () => {
    queueWatched('episode', [301], true, undefined, 'owner', now.getTime());
    const shown = withOfflineEdits([show], readOfflineEdits('owner', now.getTime()));
    expect(shown[0].seasons?.[0].episodes[0].watched_at).toBe(now.toISOString());
  });

  it('drops queued edits older than 30 days and notifies via toast', async () => {
    toastInfo.mockReset();
    const oldTs = now.getTime() - MAX_OFFLINE_EDIT_AGE_MS - 1000;
    queueWatched('movie', [3], true, undefined, 'user-a', oldTs);
    queueRating({ movie_id: 3 }, 8, 'user-a', now.getTime());

    expect(await sendOfflineEdits('user-a', now.getTime())).toEqual({ sent: 1, refused: 0, expired: 1 });
    expect(toastInfo).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_kind: 'movie_id' });
  });
});
