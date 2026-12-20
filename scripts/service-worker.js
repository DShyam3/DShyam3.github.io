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
 *   the precache request did not); one not stored is fetched and kept.
 * - Any same-origin file with no answer while nothing arrives for 3 s is
 *   asked for again, see `fetchFile`. A connection that died during a pause is
 *   found before it is needed, see `checkWhileResting`.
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
const STALL_MS = 3000;
const REST_MS = 20000;
const CHECK_MS = 1000;
const CHECKS = 3;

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
  // The page opened this one before there was a worker. Not waited for: files would wait too.
  open.add('same-origin');
  lastUse = performance.now();
  watchConnections();
});

async function fromNetworkOrShell(request) {
  const network = fetchFile(request);
  const timeout = sleep(NAVIGATION_TIMEOUT_MS);
  try {
    const response = await Promise.race([network, timeout]);
    if (response) return response;
  } catch {
    // Offline: fall through to the stored shell.
  }
  const shell = await caches.match(SHELL, { cacheName: CACHE }) ?? await caches.match(SHELL);
  return shell ?? network;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The two connections, by the `credentials` that pick them: Chrome keeps
 * requests without credentials on a connection of their own. Files use one
 * until it dies, then the other, which is new by then.
 */
const OTHER = { 'same-origin': 'omit', omit: 'same-origin' };
let current = 'same-origin';
/** Connections to check in the next pause: used, and not found dead since. */
const open = new Set();
/** When each last delivered anything: a slow one keeps going, a dead one does not. */
const lastArrival = { 'same-origin': 0, omit: 0 };
let lastUse = 0;

/** Files go to the other connection from now on, unless they already do. */
function leave(connection) {
  if (current === connection) current = OTHER[connection];
}

function answers(connection) {
  const stop = new AbortController();
  setTimeout(() => stop.abort(), CHECK_MS);
  return fetch(SHELL, { method: 'HEAD', cache: 'no-store', credentials: connection, signal: stop.signal }).then(() => true, () => false);
}

/**
 * Checks the connections in use after each REST_MS without use.
 *
 * Over IPv6, GitHub Pages drops a connection left alone for about 18 s and
 * does not tell the browser (measured 2026-12-20). Chrome finds out only by
 * using it, and discards it 10 s later. Checking during the pause means the
 * next file does not wait for that. One good answer is not enough: the check
 * itself may have opened a new connection.
 *
 * shortcut: a network that takes longer than CHECKS rests to drop a connection,
 * or a file asked for between the drop and the check, still costs the STALL_MS
 * wait; check for longer if that is ever seen. A slow link can use both
 * connections and lose both in one pause, which can cost the 10 s.
 */
async function checkWhileResting() {
  for (let check = 0; check < CHECKS;) {
    const used = lastUse;
    await sleep(Math.max(0, used + REST_MS - performance.now()));
    if (lastUse !== used) {
      check = 0;
      continue;
    }
    if (open.size === 0) return;
    await Promise.all([...open].map(async (connection) => {
      if (await answers(connection)) return;
      open.delete(connection);
      leave(connection);
    }));
    // A file loaded during the check starts the count again.
    check = lastUse === used ? check + 1 : 0;
    lastUse = performance.now();
  }
  open.clear();
}

let watching;
/** Settles in time for one full pause: steady use keeps the checks going, and Chrome stops a worker whose event takes 5 minutes. */
const watchConnections = () => Promise.race([
  watching ??= checkWhileResting().finally(() => { watching = undefined; }),
  sleep(CHECKS * (REST_MS + CHECK_MS)),
]);

/** Asks over the given connection, and notes each piece of the answer as it arrives. */
async function ask(request, connection, signal, cache = request.cache) {
  open.add(connection);
  const arrived = () => { lastUse = performance.now(); };
  arrived();
  // By address for a page load: some browsers take no options beside its own request.
  const response = await fetch(request.mode === 'navigate' ? request.url : request, { credentials: connection, cache, redirect: request.redirect, signal });
  const noteArrival = () => {
    arrived();
    lastArrival[connection] = lastUse;
  };
  noteArrival();
  const reader = response.clone().body?.getReader();
  const read = async () => { while (reader && !(await reader.read()).done) noteArrival(); };
  read().catch(() => {});
  return response;
}

/** True once the connection has delivered nothing for STALL_MS; false if `first` settles before that. */
async function connectionStalls(first, connection) {
  const started = performance.now();
  const settled = first.then(() => true, () => true);
  for (;;) {
    const left = Math.max(started, lastArrival[connection]) + STALL_MS - performance.now();
    if (left <= 0) return true;
    if (await Promise.race([settled, sleep(left).then(() => false)])) return false;
  }
}

/**
 * Fetches a page or file, asking once more if the connection stalls.
 *
 * Files that stall do so together, on a connection that has died, and the
 * browser can take from 10 s to over a minute to notice. Asking again as usual
 * waits on the same connection, so the second request uses the other one;
 * index.html keeps that one unopened at first. It skips the HTTP cache, where
 * it would queue behind the first. The first answer that is not a server
 * error wins.
 *
 * shortcut: a file that stalls after its headers arrive is not asked for
 * again; time the body too if that is ever seen.
 */
async function fetchFile(request) {
  const connection = current;
  const firstStop = new AbortController();
  const first = ask(request, connection, firstStop.signal);
  if (!await connectionStalls(first, connection)) return first;
  leave(connection);
  const secondStop = new AbortController();
  const second = ask(request, OTHER[connection], secondStop.signal, 'no-store');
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
  const response = await fetchFile(request);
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
  // Other same-origin reads (the stale-build check's fetch of '/', data
  // files) are not stored, except files this build precached.
  const stored = url.pathname.startsWith('/assets/') || (url.pathname !== SHELL && PRECACHE.includes(url.pathname));
  const answer = request.mode === 'navigate' ? fromNetworkOrShell(request)
    : stored ? fromCacheOrNetwork(event)
    : fetchFile(request);
  event.respondWith(answer);
  // Keeps the worker running through the checks. After the answer: until then
  // a file being looked up has not said which connection it uses.
  event.waitUntil(answer.then(watchConnections, watchConnections));
});
