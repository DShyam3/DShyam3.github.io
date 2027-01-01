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
  maxPersistedAgeMs,
  OFFLINE_PERSISTED_AGE_MS,
  PUBLIC_CACHE_VERSION,
  RESTORE_TIMEOUT_MS,
  waitForPublicQueryRestore,
  trimDiscoveryPages,
} from './query-cache-persistence';

interface StoredRecord {
  version: number;
  entry: { queryKey: unknown; queryHash: string; state: { data: unknown } };
}

/** An IndexedDB stand-in: one store of records, each transaction logged with what it put. */
function fakeIndexedDb(stored: Map<string, StoredRecord>) {
  const read = { result: [...stored.values()], onsuccess: () => {} };
  const transactions: string[][] = [];
  const control = { commit: (complete: () => void) => queueMicrotask(complete) };
  const db = {
    close: () => {},
    transaction: () => {
      const tx = { oncomplete: () => {}, onerror: () => {}, onabort: () => {} };
      const puts: string[] = [];
      let ending = false;
      const end = () => {
        if (ending) return;
        ending = true;
        queueMicrotask(() => {
          transactions.push(puts);
          control.commit(() => tx.oncomplete());
        });
      };
      return Object.assign(tx, {
        objectStore: () => ({
          getAll: () => read,
          clear: () => { stored.clear(); end(); },
          delete: (key: string) => { stored.delete(key); end(); },
          put: (value: StoredRecord, key: string) => { stored.set(key, value); puts.push(key); end(); },
        }),
      });
    },
  };
  vi.stubGlobal('indexedDB', { open: () => {
    const request = { result: db, onsuccess: () => {} };
    queueMicrotask(() => request.onsuccess());
    return request;
  } });
  return { read, transactions, control };
}

const storedData = (stored: Map<string, StoredRecord>) =>
  Object.fromEntries([...stored.values()].map((record) => [JSON.stringify(record.entry.queryKey), record.entry.state.data]));

it('saves only the queries that changed, in order, and empties the store on a forced flush', async () => {
  vi.useFakeTimers();
  const previous = new QueryClient();
  previous.setQueryData(['books'], ['saved before reload']);
  const stored = new Map<string, StoredRecord>();
  for (const entry of buildPublicSnapshot(previous).state.queries) {
    stored.set(entry.queryHash, { version: PUBLIC_CACHE_VERSION, entry } as StoredRecord);
  }
  const { read, transactions, control } = fakeIndexedDb(stored);
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'hidden' }));
  const client = new QueryClient();
  const detach = attachPublicQueryPersistence(client);
  const hashOf = (key: unknown[]) => client.getQueryCache().find({ queryKey: key, exact: true })!.queryHash;
  try {
    client.setQueryData(['links'], ['new during startup']);
    window.dispatchEvent(new Event('pagehide'));
    await vi.advanceTimersByTimeAsync(0);
    expect(transactions).toHaveLength(0);
    read.onsuccess();
    await waitForPublicQueryRestore(client);
    await vi.advanceTimersByTimeAsync(0);
    expect(client.getQueryData(['books'])).toEqual(['saved before reload']);
    expect(transactions.at(-1)).toContain(hashOf(['links']));
    expect(storedData(stored)).toMatchObject({ '["books"]': ['saved before reload'], '["links"]': ['new during startup'] });

    const before = transactions.length;
    client.setQueryData(['articles'], ['initial']);
    await vi.advanceTimersByTimeAsync(1_000);
    client.setQueryData(['articles'], ['latest']);
    await vi.advanceTimersByTimeAsync(500);
    expect(transactions).toHaveLength(before + 1);
    expect(transactions.at(-1)).toEqual([hashOf(['articles'])]);
    expect(storedData(stored)['["articles"]']).toEqual(['latest']);

    client.setQueryData(['photos'], ['last change']);
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('pagehide'));
    await vi.advanceTimersByTimeAsync(1_500);
    expect(transactions).toHaveLength(before + 2);
    expect(transactions.at(-1)).toEqual([hashOf(['photos'])]);

    let finishWrite = () => {};
    control.commit = (complete) => { finishWrite = complete; };
    client.setQueryData(['articles'], ['completed batch']);
    const committed = vi.fn();
    const save = flushPublicQueryPersistence(client).then(committed);
    await vi.advanceTimersByTimeAsync(0);
    expect(transactions).toHaveLength(before + 3);
    expect(committed).not.toHaveBeenCalled();
    finishWrite();
    await save;
    await flushPublicQueryPersistence(client);
    expect(transactions).toHaveLength(before + 3);

    // A forced flush after clear() empties IndexedDB (sign-out).
    control.commit = (complete) => queueMicrotask(complete);
    client.clear();
    await flushPublicQueryPersistence(client, { force: true });
    expect(stored.size).toBe(0);

    // A force asked for while a plain save waits behind another still clears
    // the store, including records this tab never loaded.
    let release = () => {};
    control.commit = (complete) => { release = complete; };
    client.setQueryData(['links'], ['held']);
    const held = flushPublicQueryPersistence(client);
    await vi.advanceTimersByTimeAsync(0);
    client.setQueryData(['books'], ['queued']);
    window.dispatchEvent(new Event('pagehide'));
    stored.set('["other-tab"]', { version: PUBLIC_CACHE_VERSION, entry: { queryKey: ['other-tab'], queryHash: '["other-tab"]', state: { data: 1 } } });
    client.clear();
    const forced = flushPublicQueryPersistence(client, { force: true });
    control.commit = (complete) => queueMicrotask(complete);
    release();
    await held;
    await forced;
    expect(stored.size).toBe(0);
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
          getAll: () => {
            const request = { result: undefined, onsuccess: () => {} };
            queueMicrotask(() => request.onsuccess());
            return request;
          },
          put: (record: StoredRecord) => {
            put(record);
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
    expect(put.mock.lastCall?.[0].entry).toEqual(expect.objectContaining({
      queryKey: ['books'], state: expect.objectContaining({ data: ['saved'] }),
    }));
  } finally {
    detach();
    client.clear();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});

it('never writes a draft to the device, and reads the list again after a reload', () => {
  const owner = new QueryClient();
  const out = { id: 'a', published_at: '2020-01-01T00:00:00Z' };
  owner.setQueryData(['thoughts', 'all'], [out, { id: 'draft', published_at: null }, { id: 'later', published_at: '2999-01-01T00:00:00Z' }]);
  const snapshot = buildPublicSnapshot(owner);
  expect(snapshot.state.queries[0].state.data).toEqual([out]);
  expect(owner.getQueryData(['thoughts', 'all'])).toHaveLength(3);

  const next = new QueryClient();
  hydratePublicSnapshot(next, snapshot);
  expect(next.getQueryData(['thoughts', 'all'])).toEqual([out]);
  expect(next.getQueryState(['thoughts', 'all'])?.isInvalidated).toBe(true);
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
    expect(isPersistablePublicQueryKey(['watchlist', 'sync-log'])).toBe(false);
    expect(isPersistablePublicQueryKey(['watchlist', 'dismissed-suggestions'])).toBe(false);
    expect(isPersistablePublicQueryKey(['watchlist', 'not-seen'])).toBe(false);
    expect(isPersistablePublicQueryKey(['travel-journal', 'user-123', true])).toBe(false);
    expect(isPersistablePublicQueryKey(['travel-journal', 'public', true])).toBe(false);
    expect(isPersistablePublicQueryKey(['travel-plan', 'user-123'])).toBe(false);
    expect(isPersistablePublicQueryKey(['travel-packing-inventory', 'user-123'])).toBe(false);
    expect(isPersistablePublicQueryKey(['travel-photo', 'public', false, 'a.jpg'])).toBe(false);
    expect(isPersistablePublicQueryKey(['inventory_private', 'user-123'])).toBe(false);
    expect(isPersistablePublicQueryKey(['inventory_items', 'id, name, price, image', undefined])).toBe(false);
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
    source.setQueryData(['watchlist', 'sync-log'], [{ id: 's1' }], { updatedAt: now });

    const snapshot = buildPublicSnapshot(source, now);
    expect(snapshot.version).toBe(PUBLIC_CACHE_VERSION);
    expect(snapshot.state.queries.map((q) => q.queryKey)).toEqual([['books', '*']]);

    const target = new QueryClient();
    const restored = hydratePublicSnapshot(target, snapshot, now + 1_000);
    expect(restored).toBe(1);
    expect(target.getQueryData(['books', '*'])).toEqual([{ id: '1', title: 'Dune' }]);
    expect(target.getQueryData(['beliefs', '*'])).toBeUndefined();
  });

  it('keeps the Watchlist library for offline reopening after discovery pages expire', () => {
    const now = 1_700_000_000_000;
    expect(isPersistablePublicQueryKey(['watchlist', 'ratings'])).toBe(true);
    expect(isPersistablePublicQueryKey(['watchlist', 'title-details'])).toBe(true);
    expect(maxPersistedAgeMs(['watchlist', 'library'])).toBe(OFFLINE_PERSISTED_AGE_MS);
    expect(maxPersistedAgeMs(['watchlist', 'discovery-source', 'x'])).toBe(MAX_PERSISTED_AGE_MS);

    const source = new QueryClient();
    source.setQueryData(['watchlist', 'library'], { watchlist: [], favourites: [] }, { updatedAt: now });
    source.setQueryData(['watchlist', 'discovery-source', 'page-1'], ['tmdb'], { updatedAt: now });
    const snapshot = buildPublicSnapshot(source, now);

    const nextDay = new QueryClient();
    expect(hydratePublicSnapshot(nextDay, snapshot, now + 2 * MAX_PERSISTED_AGE_MS)).toBe(1);
    expect(nextDay.getQueryData(['watchlist', 'library'])).toEqual({ watchlist: [], favourites: [] });
    expect(nextDay.getQueryData(['watchlist', 'discovery-source', 'page-1'])).toBeUndefined();

    expect(hydratePublicSnapshot(new QueryClient(), snapshot, now + OFFLINE_PERSISTED_AGE_MS + 1)).toBe(0);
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

it('evicts only old inactive recommendation pages, keeping offline titles', () => {
  const client = new QueryClient();
  const key = (n: number) => ['watchlist', n % 2 ? 'discovery-person' : 'discovery-source', n];
  client.setQueryData(['watchlist', 'title-details'], 'offline');
  for (let i = 1; i <= 65; i++) client.setQueryData(key(i), i, { updatedAt: i });
  trimDiscoveryPages(client);
  expect(client.getQueryCache().getAll()).toHaveLength(61);
  expect(client.getQueryData(key(5))).toBeUndefined();
  expect(client.getQueryData(key(6))).toBe(6);
  expect(client.getQueryData(['watchlist', 'title-details'])).toBe('offline');
  client.clear();
});

it('ignores a restore that finishes after sign-out', async () => {
  const client = new QueryClient();
  const key = ['watchlist', 'discovery-source', 1];
  client.setQueryData(key, 'prior session');
  const entry = buildPublicSnapshot(client).state.queries[0];
  client.clear();
  const { read } = fakeIndexedDb(new Map([[entry.queryHash, { version: PUBLIC_CACHE_VERSION, entry }]]));
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', new EventTarget());
  const detach = attachPublicQueryPersistence(client);
  try {
    const done = flushPublicQueryPersistence(client, { force: true });
    await Promise.resolve();
    await Promise.resolve();
    read.onsuccess();
    await done;
    expect(client.getQueryData(key)).toBeUndefined();
  } finally {
    detach();
    vi.unstubAllGlobals();
  }
});
