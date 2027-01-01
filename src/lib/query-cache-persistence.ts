import { dehydrate, hydrate, type DehydratedState, type QueryClient, type QueryKey } from '@tanstack/react-query';
import { isPublished } from './published';

const DB_NAME = 'dshyam-public-query-cache';
/**
 * One record per query, keyed by its queryHash, so a save writes only what
 * changed: an edit rewrites the library, not every cached page beside it.
 * Version 1 kept the whole cache as one `snapshots` record; its upgrade drops it.
 */
const DB_VERSION = 2;
const STORE_NAME = 'queries';
const LEGACY_STORE = 'snapshots';

/** Bump whenever a persisted query's row shape changes incompatibly. */
export const PUBLIC_CACHE_VERSION = 1;

/** Discard a persisted query older than 24 hours, unless it is kept for offline use below. */
export const MAX_PERSISTED_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * The Watchlist's own rows are kept 30 days, so the page reopens offline the
 * next day and later. An online visit still re-reads them once stale; the
 * 24-hour limit stays on TMDB discovery pages, whose `staleTime: Infinity`
 * relies on it to refresh.
 */
export const OFFLINE_PERSISTED_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const PERSIST_INTERVAL_MS = 1_500;
/** Longest a cache-aware fetch waits for browser storage before continuing. */
export const RESTORE_TIMEOUT_MS = 1_500;
const pendingRestores = new WeakMap<QueryClient, Promise<void>>();
const flushers = new WeakMap<QueryClient, (force?: boolean) => Promise<void>>();

function waitForStorage(work: Promise<void>): Promise<void> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<void>((resolve) => { timer = setTimeout(resolve, RESTORE_TIMEOUT_MS); });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

const PUBLIC_COLLECTION_TABLES = new Set([
  'site_content',
  'books',
  'projects',
  'inventory_items',
  'inventory_kits',
  // The index of cleaned card images: public, and read before any Inventory
  // or Links card shows its picture.
  'image_cache',
  'articles',
  'inspirations',
  'links',
  'photos',
  'recipes',
  'thoughts',
]);

const PUBLIC_WATCHLIST_KEYS = new Set([
  'library',
  'schedule',
  'news',
  'diary',
  'viewing-orders',
  'collection-parts',
  'library-collections',
  'tmdb-details',
  'tmdb-collection',
  'tmdb-spinoffs',
  'tv-spinoffs',
  'tmdb-film-universes',
  'film-universes',
  // A person's best-known films on TMDB, for Discover's Likely seen.
  'discovery-person',
  'discovery-source',
  // Every title's synopsis, credits and episode titles (title-details-query).
  'title-details',
  // The owner's scores: publicly readable since 2026-11-18 (ratings-query).
  'ratings',
  // A detail view's TMDB backdrop and season synopsis, cast and poster.
  'detail-dialog-tmdb',
  'detail-dialog-season',
]);

/** Kept for OFFLINE_PERSISTED_AGE_MS: what reopening the Watchlist offline needs. */
const OFFLINE_WATCHLIST_KEYS = new Set([
  'library',
  'schedule',
  'news',
  'diary',
  'viewing-orders',
  'title-details',
  'ratings',
  'detail-dialog-tmdb',
  'detail-dialog-season',
]);

/** How long a persisted query may be restored after it was last read. */
export function maxPersistedAgeMs(queryKey: QueryKey): number {
  const [root, second] = Array.isArray(queryKey) ? queryKey : [];
  if (root === 'watchlist' && typeof second === 'string' && OFFLINE_WATCHLIST_KEYS.has(second)) return OFFLINE_PERSISTED_AGE_MS;
  if (root === 'favourites' && second === 'titles') return OFFLINE_PERSISTED_AGE_MS;
  return MAX_PERSISTED_AGE_MS;
}

/**
 * Strict allowlist of query keys safe to persist in browser IndexedDB.
 *
 * Finance, Beliefs, Watchlist sync_log/dismissals, signed
 * Travel photo URLs, and admin Travel journal rows are never persisted to disk.
 * Raw TMDB `discovery-source` and `discovery-person` pages are flushed empty on
 * `SIGNED_OUT` (`AuthContext.tsx`) so admin-weighted lookups never outlast a session.
 */
export function isPersistablePublicQueryKey(queryKey: QueryKey): boolean {
  if (!Array.isArray(queryKey) || queryKey.length === 0) return false;
  const [root, second, third] = queryKey;
  if (typeof root !== 'string') return false;

  // A copy saved while the public table still held prices: refused here, it is deleted on the next visit.
  if (root === 'inventory_items' && typeof second === 'string' && /\bprice\b/.test(second)) return false;
  if (PUBLIC_COLLECTION_TABLES.has(root)) return true;
  if (root === 'favourites' && second === 'titles') return true;
  if (root === 'travel' && (second === 'visited-countries' || second === 'visited-cities')) return true;
  if (root === 'travel-journal' && second === 'public' && third === false) return true;
  if (root === 'watchlist' && second === 'discovery' && third === 'upcoming') return true;
  if (root === 'watchlist' && typeof second === 'string' && PUBLIC_WATCHLIST_KEYS.has(second)) return true;

  return false;
}

interface PersistedSnapshot {
  version: number;
  savedAt: number;
  state: DehydratedState;
}

type PersistedQuery = DehydratedState['queries'][number];

interface PersistedRecord {
  version: number;
  entry: PersistedQuery;
}

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (db.objectStoreNames.contains(LEGACY_STORE)) db.deleteObjectStore(LEGACY_STORE);
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/** Every stored query, as one snapshot dated by its newest entry. */
async function readSnapshot(): Promise<PersistedSnapshot | null> {
  const db = await openCacheDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const request = tx.objectStore(STORE_NAME).getAll();
      request.onsuccess = () => {
        db.close();
        const records = (Array.isArray(request.result) ? request.result : []) as PersistedRecord[];
        const queries = records
          .filter((record) => record?.version === PUBLIC_CACHE_VERSION && record.entry?.queryHash)
          .map((record) => record.entry);
        if (queries.length === 0) return resolve(null);
        const savedAt = Math.max(...queries.map((entry) => entry.state?.dataUpdatedAt ?? 0));
        resolve({ version: PUBLIC_CACHE_VERSION, savedAt, state: { mutations: [], queries } });
      };
      request.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

/** Puts and deletes in one transaction; `replace` clears the store first (sign-out). */
async function writeQueries(puts: PersistedQuery[], deletes: Iterable<string>, replace: boolean): Promise<boolean> {
  const db = await openCacheDb();
  if (!db) return false;
  return new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      if (replace) store.clear();
      for (const hash of deletes) store.delete(hash);
      for (const entry of puts) store.put({ version: PUBLIC_CACHE_VERSION, entry } satisfies PersistedRecord, entry.queryHash);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
      tx.onabort = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

/** Stored queries too old to restore, so the store does not keep growing. */
function expiredQueryHashes(snapshot: PersistedSnapshot | null, now: number): string[] {
  return (snapshot?.state.queries ?? [])
    .filter((entry) => {
      const updatedAt = entry.state?.dataUpdatedAt ?? 0;
      return !isPersistablePublicQueryKey(entry.queryKey)
        || (updatedAt > 0 && now - updatedAt > maxPersistedAgeMs(entry.queryKey));
    })
    .map((entry) => entry.queryHash);
}

/**
 * The owner's read of thoughts holds drafts, which are never written to the device. What is left is marked
 * out of date, so a reload reads the whole list again.
 */
function withoutDrafts(entry: PersistedQuery, now: number): PersistedQuery {
  const rows = entry.state.data;
  if (entry.queryKey[0] !== 'thoughts' || !Array.isArray(rows)) return entry;
  const shown = (rows as { published_at?: string | null }[]).filter((row) => isPublished(row.published_at, now));
  return shown.length === rows.length ? entry : { ...entry, state: { ...entry.state, data: shown, isInvalidated: true } };
}

/**
 * Build a dehydrated snapshot containing only successful, allowlisted public
 * queries; with `only`, just the queries whose hashes it holds.
 */
export function buildPublicSnapshot(
  queryClient: QueryClient,
  now = Date.now(),
  only?: ReadonlySet<string>,
): PersistedSnapshot {
  const state = dehydrate(queryClient, {
    shouldDehydrateMutation: () => false,
    shouldDehydrateQuery: (query) =>
      query.state.status === 'success'
      && query.state.data !== undefined
      && isPersistablePublicQueryKey(query.queryKey)
      && (!only || only.has(query.queryHash)),
  });
  return {
    version: PUBLIC_CACHE_VERSION,
    savedAt: now,
    state: { ...state, queries: state.queries.map((entry) => withoutDrafts(entry, now)) },
  };
}

/** Filter a persisted snapshot to fresh, allowlisted queries and hydrate into `queryClient`. */
export function hydratePublicSnapshot(
  queryClient: QueryClient,
  snapshot: PersistedSnapshot | null,
  now = Date.now(),
): number {
  if (!snapshot || snapshot.version !== PUBLIC_CACHE_VERSION) return 0;
  if (now - snapshot.savedAt > OFFLINE_PERSISTED_AGE_MS) return 0;
  const queries = (snapshot.state?.queries ?? []).filter((entry) => {
    if (!isPersistablePublicQueryKey(entry.queryKey)) return false;
    const updatedAt = entry.state?.dataUpdatedAt ?? 0;
    if (updatedAt > 0 && now - updatedAt > maxPersistedAgeMs(entry.queryKey)) return false;
    // Never overwrite fresher data that already landed in memory during boot.
    const existing = queryClient.getQueryState(entry.queryKey);
    if (existing && existing.dataUpdatedAt >= updatedAt && existing.data !== undefined) return false;
    return true;
  });
  if (queries.length === 0) return 0;
  hydrate(queryClient, { mutations: [], queries });
  return queries.length;
}

/** A cache-aware fetch can wait for its client's initial IndexedDB read. */
export function waitForPublicQueryRestore(queryClient: QueryClient): Promise<void> {
  return pendingRestores.get(queryClient) ?? Promise.resolve();
}

/** Commit completed batches before the user can reload away their results. */
export function flushPublicQueryPersistence(
  queryClient: QueryClient,
  options?: { force?: boolean },
): Promise<void> {
  const flush = flushers.get(queryClient);
  return flush ? waitForStorage(flush(options?.force)) : Promise.resolve();
}

// Only replaceable recommendation pages compete for this budget. Removing
// them through the cache also retires the matching IndexedDB entries.
const discoveryPage = ([root, kind]: QueryKey) =>
  root === 'watchlist' && (kind === 'discovery-source' || kind === 'discovery-person');

export function trimDiscoveryPages(client: QueryClient) {
  const cache = client.getQueryCache();
  const pages = cache.getAll().filter(q => discoveryPage(q.queryKey)
    && q.getObserversCount() === 0 && q.state.fetchStatus === 'idle');
  if (pages.length <= 60) return;
  pages.sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt);
  for (const page of pages.slice(60)) cache.remove(page);
}

/**
 * Hydrates public queries from IndexedDB on startup and batches subsequent
 * public cache updates back to IndexedDB. Safe no-op when IndexedDB is absent
 * or blocked (e.g. private browsing, tests).
 */
export function attachPublicQueryPersistence(queryClient: QueryClient): () => void {
  if (typeof indexedDB === 'undefined') {
    return queryClient.getQueryCache().subscribe(event => {
      if ((event.type === 'updated' || event.type === 'observerRemoved') && discoveryPage(event.query.queryKey)) {
        trimDiscoveryPages(queryClient);
      }
    });
  }

  let disposed = false;
  let signedOut = false;
  let trim = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  // What changed since the last save, by queryHash: only these are written.
  const dirty = new Set<string>();
  const removed = new Set<string>();
  const schedule = () => {
    if (timer === null) timer = setTimeout(flush, PERSIST_INTERVAL_MS);
  };

  const read = readSnapshot().then((snapshot) => {
    if (disposed || signedOut) return;
    hydratePublicSnapshot(queryClient, snapshot);
    trimDiscoveryPages(queryClient);
    const expired = expiredQueryHashes(snapshot, Date.now());
    for (const hash of expired) removed.add(hash);
    if (expired.length > 0) schedule();
  }).catch(() => { /* An unreadable snapshot leaves the live queries available. */ });
  // WebKit can leave an IndexedDB open or get without any callback; a late
  // read still hydrates, and never over fresher data.
  const restore = waitForStorage(read);
  pendingRestores.set(queryClient, restore);

  // Keep writes in order, including a pagehide that arrives during startup.
  // `force` rewrites the store from the cache as it is (sign-out clears it).
  let writes = restore;
  let queued = false;
  // A force asked for while a plain save waits upgrades that save: sign-out's
  // clear must not become a partial delete.
  let queuedForce = false;
  const flush = (requested = false): Promise<void> => {
    if (timer === null && !requested) return writes;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    signedOut ||= requested;
    queuedForce ||= requested;
    if (queued) return writes;
    queued = true;
    writes = writes.then(async () => {
      const force = queuedForce;
      queued = false;
      queuedForce = false;
      if (disposed) return;
      if (trim) {
        trim = false;
        trimDiscoveryPages(queryClient);
      }
      const changed = new Set(dirty);
      const deleted = new Set(removed);
      dirty.clear();
      removed.clear();
      const puts = buildPublicSnapshot(queryClient, Date.now(), force ? undefined : changed).state.queries;
      const saved = await writeQueries(puts, force ? [] : deleted, force);
      if (saved || force) return;
      // A failed save is retried with the next one rather than lost.
      for (const hash of changed) if (!removed.has(hash)) dirty.add(hash);
      for (const hash of deleted) if (!dirty.has(hash)) removed.add(hash);
    }).catch(() => { /* A failed save must not stop every later one. */ });
    return writes;
  };
  flushers.set(queryClient, flush);
  const onPageHide = () => { void flush(); };
  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') void flush();
  };
  window.addEventListener('pagehide', onPageHide);
  document.addEventListener('visibilitychange', onVisibilityChange);

  const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
    if ((event.type === 'updated' || event.type === 'observerRemoved') && discoveryPage(event.query.queryKey)) {
      trim = true;
      schedule();
    }
    if (event.type !== 'updated' && event.type !== 'removed') return;
    if (!isPersistablePublicQueryKey(event.query.queryKey)) return;
    if (event.type === 'updated' && event.query.state.status !== 'success') return;
    const hash = event.query.queryHash;
    if (event.type === 'removed') {
      dirty.delete(hash);
      removed.add(hash);
    } else {
      removed.delete(hash);
      dirty.add(hash);
    }
    schedule();
  });

  return () => {
    disposed = true;
    if (flushers.get(queryClient) === flush) flushers.delete(queryClient);
    if (timer !== null) clearTimeout(timer);
    window.removeEventListener('pagehide', onPageHide);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    unsubscribe();
  };
}
