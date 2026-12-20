/* global self, caches, URL, fetch, setTimeout, performance, AbortController */
/**
 * The site's service worker, emitted as /sw.js by `serviceWorkerPlugin` in
 * vite.config.ts, which fills in the two constants below at build time.
 *
 * It keeps the app shell and the Watchlist's code in the browser, so the site
 * reopens with no network. Data is not its job: the query cache in IndexedDB
 * (src/lib/query-cache-persistence.ts) holds the rows. Cross-origin requests
 * (Supabase, TMDB images, analytics) are never touched.
 *
 * - A page load tries the network for 4 s, then falls back to this build's
 *   index.html. GitHub Pages answers a deep link with 404.html, a copy of the
 *   index, so any response counts as the page.
 * - /assets/ files are hashed and never change, so a stored copy is always
 *   right, whatever its Vary header says (a module import sends an Origin
 *   the precache request did not); one not stored is fetched and kept. One
 *   with no answer while nothing arrives for 3 s is asked for again, see
 *   `fetchAsset`.
 * - Each build precaches its own index and files, copying any already held
 *   by an earlier build. The previous build's cache stays one more version,
 *   so a tab still running it can lazy-load its files.
 */
const VERSION = '__SW_VERSION__';
const PRECACHE = __SW_PRECACHE__;
const CACHE = `site-${VERSION}`;
const PREFIX = 'site-';
const SHELL = '/';
const NAVIGATION_TIMEOUT_MS = 4000;
const ASSET_STALL_MS = 3000;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(PRECACHE.map(async (path) => {
      const held = path.startsWith('/assets/') ? await caches.match(path, { ignoreVary: true }) : undefined;
      const response = held ?? await fetch(path, { cache: 'no-cache' });
      if (!response.ok) throw new Error(`Precache failed: ${path} ${response.status}`);
      await cache.put(path, response);
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = (await caches.keys()).filter((name) => name.startsWith(PREFIX) && name !== CACHE);
    // Keys come back in creation order: keep the newest other build only.
    await Promise.all(names.slice(0, -1).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

async function fromNetworkOrShell(request) {
  const network = fetch(request);
  const timeout = new Promise((resolve) => setTimeout(resolve, NAVIGATION_TIMEOUT_MS));
  try {
    const response = await Promise.race([network, timeout]);
    if (response) return response;
  } catch {
    // Offline: fall through to the stored shell.
  }
  const shell = await caches.match(SHELL, { cacheName: CACHE }) ?? await caches.match(SHELL);
  return shell ?? network;
}

/** When the main connection last delivered anything: a slow one keeps going, a dead one does not. */
let lastArrival = 0;

/** Passes a response on, noting each piece of its body as it arrives. */
function noteArrivals(response) {
  lastArrival = performance.now();
  const reader = response.clone().body?.getReader();
  const read = async () => { while (reader && !(await reader.read()).done) lastArrival = performance.now(); };
  read().catch(() => {});
  return response;
}

/** True once the main connection has delivered nothing for ASSET_STALL_MS; false if `first` settles before that. */
async function connectionStalls(first) {
  const started = performance.now();
  const settled = first.then(() => true, () => true);
  for (;;) {
    const left = Math.max(started, lastArrival) + ASSET_STALL_MS - performance.now();
    if (left <= 0) return true;
    if (await Promise.race([settled, new Promise((resolve) => setTimeout(resolve, left, false))])) return false;
  }
}

/**
 * Fetches a file, asking once more if the connection stalls.
 *
 * Files that stall do so together, on a connection that has died, and the
 * browser can take from 10 s to over a minute to notice. Asking again as usual
 * waits on the same connection. Chrome keeps requests without credentials on a
 * connection of their own, and index.html keeps that one unopened, so the
 * second request starts a new one. It skips the HTTP cache, where it would
 * queue behind the first. The first answer that is not a server error wins.
 *
 * shortcut: a file that stalls after its headers arrive is not asked for
 * again; time the body too if that is ever seen.
 */
async function fetchAsset(request) {
  const firstStop = new AbortController();
  // Not the second: a busy spare connection says nothing about the main one.
  const first = fetch(request, { signal: firstStop.signal }).then(noteArrivals);
  if (!await connectionStalls(first)) return first;
  const secondStop = new AbortController();
  const second = fetch(request.url, { credentials: 'omit', cache: 'no-store', signal: secondStop.signal });
  const answerThenStop = (other) => (response) => {
    if (response.status >= 500) throw new Error(`Server error ${response.status}`);
    other.abort();
    return response;
  };
  try {
    return await Promise.any([first.then(answerThenStop(secondStop)), second.then(answerThenStop(firstStop))]);
  } catch {
    return first;
  }
}

async function fromCacheOrNetwork(event) {
  const { request } = event;
  const held = await caches.match(request, { ignoreVary: true });
  if (held) return held;
  const response = await fetchAsset(request);
  // Kept in the background: a full disk or quota must not fail the page's request.
  if (response.ok) {
    const copy = response.clone();
    event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {}));
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(fromNetworkOrShell(request));
    return;
  }
  // Other same-origin reads (the stale-build check's fetch of '/', data
  // files) go to the network as before, except files this build precached.
  if (url.pathname.startsWith('/assets/') || (url.pathname !== SHELL && PRECACHE.includes(url.pathname))) {
    event.respondWith(fromCacheOrNetwork(event));
  }
});
