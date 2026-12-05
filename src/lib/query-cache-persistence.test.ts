import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { discoverySourceOptions } from '@/features/watchlist/discovery-source-cache';
import {
  attachPublicQueryPersistence,
  buildPublicSnapshot,
  flushPublicQueryPersistence,
  hydratePublicSnapshot,
  isPersistablePublicQueryKey,
  MAX_PERSISTED_AGE_MS,
  PUBLIC_CACHE_VERSION,
  RESTORE_TIMEOUT_MS,
  waitForPublicQueryRestore,
} from './query-cache-persistence';

it('flushes continuous updates and pending background saves after restoring the original snapshot', async () => {
  vi.useFakeTimers();
  const previous = new QueryClient();
  previous.setQueryData(['books'], ['saved before reload']);
  const read = { result: buildPublicSnapshot(previous), onsuccess: () => {} };
  const put = vi.fn();
  let commit = (complete: () => void) => queueMicrotask(complete);
  const db = {
    close: () => {},
    transaction: () => {
      const tx = {
        oncomplete: () => {},
        objectStore: () => ({
          get: () => read,
          put: (snapshot: ReturnType<typeof buildPublicSnapshot>) => {
            put(snapshot);
            commit(() => tx.oncomplete());
          },
        }),
      };
      return tx;
    },
  };
  vi.stubGlobal('indexedDB', { open: () => {
    const request = { result: db, onsuccess: () => {} };
    queueMicrotask(() => request.onsuccess());
    return request;
  } });
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'hidden' }));
  const client = new QueryClient();
  const detach = attachPublicQueryPersistence(client);
  try {
    client.setQueryData(['links'], ['new during startup']);
    window.dispatchEvent(new Event('pagehide'));
    await vi.advanceTimersByTimeAsync(0);
    expect(put).not.toHaveBeenCalled();
    read.onsuccess();
    await waitForPublicQueryRestore(client);
    await vi.advanceTimersByTimeAsync(0);
    expect(put.mock.calls[0][0].state.queries).toHaveLength(2);

    client.setQueryData(['articles'], ['initial']);
    await vi.advanceTimersByTimeAsync(1_000);
    client.setQueryData(['articles'], ['latest']);
    await vi.advanceTimersByTimeAsync(500);
    expect(put).toHaveBeenCalledTimes(2);
    expect(put.mock.lastCall?.[0].state.queries).toContainEqual(expect.objectContaining({
      queryKey: ['articles'], state: expect.objectContaining({ data: ['latest'] }),
    }));

    client.setQueryData(['photos'], ['last change']);
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('pagehide'));
    await vi.advanceTimersByTimeAsync(1_500);
    expect(put).toHaveBeenCalledTimes(3);

    let finishWrite = () => {};
    commit = (complete) => { finishWrite = complete; };
    client.setQueryData(['articles'], ['completed batch']);
    const committed = vi.fn();
    const save = flushPublicQueryPersistence(client).then(committed);
    await vi.advanceTimersByTimeAsync(0);
    expect(put).toHaveBeenCalledTimes(4);
    expect(committed).not.toHaveBeenCalled();
    finishWrite();
    await save;
    await flushPublicQueryPersistence(client);
    expect(put).toHaveBeenCalledTimes(4);

    // Forced flush after clear() overwrites IndexedDB with an empty snapshot (sign-out).
    commit = (complete) => queueMicrotask(complete);
    client.clear();
    await flushPublicQueryPersistence(client, { force: true });
    expect(put).toHaveBeenCalledTimes(5);
    expect(put.mock.lastCall?.[0].state.queries).toEqual([]);
  } finally {
    detach();
    client.clear();
    previous.clear();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});

it('stops waiting for an IndexedDB read that never answers', async () => {
  vi.useFakeTimers();
  // An open request whose callbacks never fire: the WebKit hang.
  vi.stubGlobal('indexedDB', { open: () => ({}) });
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }));
  const client = new QueryClient();
  const detach = attachPublicQueryPersistence(client);
  let settled = false;
  void waitForPublicQueryRestore(client).then(() => { settled = true; });
  try {
    await vi.advanceTimersByTimeAsync(RESTORE_TIMEOUT_MS - 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toBe(true);
    client.setQueryData(['books'], ['still usable']);
    const save = flushPublicQueryPersistence(client);
    await vi.advanceTimersByTimeAsync(RESTORE_TIMEOUT_MS);
    await save;
  } finally {
    detach();
    client.clear();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});

it('keeps saving after one save fails', async () => {
  vi.useFakeTimers();
  const put = vi.fn();
  let failNextSave = false;
  const db = {
    close: () => {
      if (!failNextSave) return;
      failNextSave = false;
      throw new Error('connection closing');
    },
    transaction: () => {
      if (failNextSave) throw new Error('InvalidStateError');
      const tx = {
        oncomplete: () => {},
        objectStore: () => ({
          get: () => {
            const request = { result: undefined, onsuccess: () => {} };
            queueMicrotask(() => request.onsuccess());
            return request;
          },
          put: (snapshot: ReturnType<typeof buildPublicSnapshot>) => {
            put(snapshot);
            queueMicrotask(() => tx.oncomplete());
          },
        }),
      };
      return tx;
    },
  };
  vi.stubGlobal('indexedDB', { open: () => {
    const request = { result: db, onsuccess: () => {} };
    queueMicrotask(() => request.onsuccess());
    return request;
  } });
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }));
  const client = new QueryClient();
  const detach = attachPublicQueryPersistence(client);
  try {
    await vi.advanceTimersByTimeAsync(0);
    await waitForPublicQueryRestore(client);

    failNextSave = true;
    client.setQueryData(['books'], ['lost']);
    await vi.advanceTimersByTimeAsync(1_500);
    expect(put).not.toHaveBeenCalled();

    client.setQueryData(['books'], ['saved']);
    await vi.advanceTimersByTimeAsync(1_500);
    expect(put).toHaveBeenCalledTimes(1);
    expect(put.mock.lastCall?.[0].state.queries).toContainEqual(expect.objectContaining({
      queryKey: ['books'], state: expect.objectContaining({ data: ['saved'] }),
    }));
  } finally {
    detach();
    client.clear();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});

describe('isPersistablePublicQueryKey', () => {
  it('allows public collections, watchlist public data, and anonymous travel', () => {
    expect(isPersistablePublicQueryKey(['books', '*', undefined])).toBe(true);
    expect(isPersistablePublicQueryKey(['books', 'id, title, author, cover_url', undefined])).toBe(true);
    expect(isPersistablePublicQueryKey(['inventory_items', '*', undefined])).toBe(true);
    expect(isPersistablePublicQueryKey(['inventory_items', 'id, name, brand', undefined])).toBe(true);
    expect(isPersistablePublicQueryKey(['site_content', '*', { column: 'section', value: 'about' }])).toBe(true);
    expect(isPersistablePublicQueryKey(['favourites', 'titles'])).toBe(true);
    expect(isPersistablePublicQueryKey(['travel', 'visited-countries'])).toBe(true);
    expect(isPersistablePublicQueryKey(['travel-journal', 'public', false])).toBe(true);
    expect(isPersistablePublicQueryKey(['watchlist', 'library'])).toBe(true);
    expect(isPersistablePublicQueryKey(['watchlist', 'diary'])).toBe(true);
    expect(isPersistablePublicQueryKey(['watchlist', 'viewing-orders'])).toBe(true);
    expect(isPersistablePublicQueryKey(['watchlist', 'news', 'recent-episodes', 30])).toBe(true);
    expect(isPersistablePublicQueryKey(['watchlist', 'tmdb-details', 'movie', 123])).toBe(true);
    expect(isPersistablePublicQueryKey(['watchlist', 'film-universes'])).toBe(true);
    expect(isPersistablePublicQueryKey(['watchlist', 'discovery-person', 'director', 'Christopher Nolan'])).toBe(true);
  });

  it('rejects private, admin-only, signed-URL, and finance query keys', () => {
    expect(isPersistablePublicQueryKey(['finance', 'bank-sync-log'])).toBe(false);
    expect(isPersistablePublicQueryKey(['finance', 'truelayer-connection'])).toBe(false);
    expect(isPersistablePublicQueryKey(['finance', 'merchant-logos'])).toBe(false);
    expect(isPersistablePublicQueryKey(['beliefs', '*', undefined])).toBe(false);
    expect(isPersistablePublicQueryKey(['watchlist', 'ratings'])).toBe(false);
    expect(isPersistablePublicQueryKey(['watchlist', 'sync-log'])).toBe(false);
    expect(isPersistablePublicQueryKey(['watchlist', 'dismissed-suggestions'])).toBe(false);
    expect(isPersistablePublicQueryKey(['watchlist', 'not-seen'])).toBe(false);
    expect(isPersistablePublicQueryKey(['travel-journal', 'user-123', true])).toBe(false);
    expect(isPersistablePublicQueryKey(['travel-journal', 'public', true])).toBe(false);
    expect(isPersistablePublicQueryKey(['travel-photo', 'public', false, 'a.jpg'])).toBe(false);
    expect(isPersistablePublicQueryKey(['unknown-table'])).toBe(false);
  });
});

describe('buildPublicSnapshot & hydratePublicSnapshot', () => {
  it('restores raw Discover pages without repeating the request or saving personal suggestion reasons', async () => {
    const fetchPage = vi.fn(async () => ({ results: [{ id: 42, title: 'Example', overview: '', poster_path: null }] }));
    const source = new QueryClient();
    const options = discoverySourceOptions('discover/movie', { page: '2', sort_by: 'vote_count.desc' }, fetchPage);
    const page = await source.fetchQuery(options);
    source.setQueryData(['watchlist', 'discovery', 'recommendations', 'movie', 1, true], { reason: 'Because you rated Example 8/10' });
    source.setQueryData(['watchlist', 'discovery', 'likely-seen-pool', 1], { languages: { movie: 'fr' } });
    const snapshot = buildPublicSnapshot(source);
    expect(snapshot.state.queries.map((entry) => entry.queryKey)).toEqual([options.queryKey]);

    const reloaded = new QueryClient();
    hydratePublicSnapshot(reloaded, snapshot);
    const restored = discoverySourceOptions('discover/movie', { sort_by: 'vote_count.desc', page: '2' }, fetchPage);
    expect(await reloaded.fetchQuery(restored)).toEqual(page);
    expect(fetchPage).toHaveBeenCalledTimes(1);
    await reloaded.fetchQuery(discoverySourceOptions('discover/movie', { page: '3', sort_by: 'vote_count.desc' }, fetchPage));
    expect(fetchPage).toHaveBeenCalledTimes(2);
    source.clear();
    reloaded.clear();
  });

  it('persists only allowlisted public queries and hydrates them into a fresh client', () => {
    const now = 1_700_000_000_000;
    const source = new QueryClient();
    source.setQueryData(['books', '*'], [{ id: '1', title: 'Dune' }], { updatedAt: now });
    source.setQueryData(['beliefs', '*'], [{ id: 'secret' }], { updatedAt: now });
    source.setQueryData(['finance', 'bank-sync-log'], [{ id: 'tx' }], { updatedAt: now });
    source.setQueryData(['watchlist', 'ratings'], [{ id: 'r1' }], { updatedAt: now });

    const snapshot = buildPublicSnapshot(source, now);
    expect(snapshot.version).toBe(PUBLIC_CACHE_VERSION);
    expect(snapshot.state.queries.map((q) => q.queryKey)).toEqual([['books', '*']]);

    const target = new QueryClient();
    const restored = hydratePublicSnapshot(target, snapshot, now + 1_000);
    expect(restored).toBe(1);
    expect(target.getQueryData(['books', '*'])).toEqual([{ id: '1', title: 'Dune' }]);
    expect(target.getQueryData(['beliefs', '*'])).toBeUndefined();
  });

  it('ignores expired snapshots and never overwrites fresher in-memory data', () => {
    const now = 1_700_000_000_000;
    const source = new QueryClient();
    source.setQueryData(['books', '*'], [{ id: 'old' }], { updatedAt: now });
    const snapshot = buildPublicSnapshot(source, now);

    const expiredTarget = new QueryClient();
    expect(hydratePublicSnapshot(expiredTarget, snapshot, now + MAX_PERSISTED_AGE_MS + 1)).toBe(0);
    expect(expiredTarget.getQueryData(['books', '*'])).toBeUndefined();

    const fresherTarget = new QueryClient();
    fresherTarget.setQueryData(['books', '*'], [{ id: 'fresh' }], { updatedAt: now + 5_000 });
    expect(hydratePublicSnapshot(fresherTarget, snapshot, now + 6_000)).toBe(0);
    expect(fresherTarget.getQueryData(['books', '*'])).toEqual([{ id: 'fresh' }]);
  });
});
