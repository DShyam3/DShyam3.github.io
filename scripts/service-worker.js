/* global self, caches, URL, Request, fetch, setTimeout, performance, AbortController */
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
 * - Any same-origin file with no answer while nothing arrives for 3 s, or
 *   whose connection drops, is asked for again, see `fetchFile`. Files move to a new connection before
 *   GitHub Pages can drop the old one, see `chooseConnection`.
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
const LIFE_MS = 17000;
const DEAD_BY_MS = 20500;
const QUIET_MS = 10500;
const ANSWER_MS = 1000;
const DISCARD_MS = 10500;
const FOLLOW_MS = 120000;

self.addEventListener('install', (event) => {
  // The page opened this one before this worker, so its age is not known: too old for other files.
  follow('same-origin');
  openedAt['same-origin'] = -Infinity;
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(PRECACHE.map(async (path) => {
      const held = path.startsWith('/assets/') ? await caches.match(path, { ignoreVary: true }) : undefined;
      const response = held ?? await ask(new Request(path, { cache: 'no-cache' }), 'same-origin');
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

// The browser keeps 250 request timings unless asked; `noteOpening` reads the newest.
performance.setResourceTimingBufferSize(10000);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The two connections, by the `credentials` that pick them: Chrome keeps
 * requests without credentials on a connection of their own.
 */
const OTHER = { 'same-origin': 'omit', omit: 'same-origin' };
/** When each was opened, in `performance.now()` time; nothing while none is open. */
const openedAt = {};
/** When each last delivered anything: a slow one keeps going, a dead one does not. */
const lastArrival = { 'same-origin': 0, omit: 0 };
const following = {};

/**
 * Picks the connection for a file: one in its first LIFE_MS, else one not
 * open, else the younger.
 *
 * On some networks a connection to GitHub Pages over IPv6 stops answering 19 to
 * 20 s after it opened, used or not, and nothing says so (measured 2026-12-20
 * on one network; IPv4 and other sites were fine). So files move to the other
 * connection in time, and `follow` has the browser drop the old one before it
 * is needed again.
 *
 * shortcut: under steady loading both can be too old for a few seconds in every
 * 40, and a connection that dies sooner costs the STALL_MS wait; shorten
 * LIFE_MS if that is ever seen.
 */
function chooseConnection() {
  const all = Object.keys(OTHER);
  return all.find((connection) => performance.now() - openedAt[connection] < LIFE_MS)
    ?? all.find((connection) => openedAt[connection] === undefined)
    ?? (openedAt.omit > openedAt['same-origin'] ? 'omit' : 'same-origin');
}

/** Corrects `openedAt` from the browser's own timings: only the first request over a connection has a connect time. */
async function noteOpening(connection, url) {
  await sleep(100); // The browser lists a request just after it ends.
  const timing = performance.getEntriesByName(url, 'resource').at(-1);
  if (!(timing?.connectEnd > timing?.connectStart) || timing.connectStart <= openedAt[connection]) return;
  follow(connection);
  openedAt[connection] = timing.connectStart;
}

/** Whether the connection answers. Asking is also what makes Chrome find out that it does not. */
async function answers(connection) {
  const stop = new AbortController();
  setTimeout(() => stop.abort(), ANSWER_MS);
  const url = `${self.location.origin}/?${connection}`;
  try {
    await fetch(url, { method: 'HEAD', cache: 'no-store', credentials: connection, signal: stop.signal });
  } catch {
    return false;
  }
  await noteOpening(connection, url);
  return true;
}

/**
 * Keeps `openedAt` right from a connection's first file until the browser has
 * dropped it, or it has answered past DEAD_BY_MS. The next file starts again.
 *
 * Chrome tests a connection only on a request sent 10 s (QUIET_MS) after its
 * last answer, and drops it 10 s (DISCARD_MS) later.
 */
function follow(connection) {
  following[connection] ??= (async () => {
    const started = performance.now();
    openedAt[connection] = started;
    while (performance.now() - started < FOLLOW_MS) {
      const wait = Math.max(openedAt[connection] + DEAD_BY_MS, lastArrival[connection] + QUIET_MS) - performance.now();
      if (wait > 0) {
        await sleep(wait);
        continue;
      }
      const opened = openedAt[connection];
      const checked = performance.now();
      if (!await answers(connection)) await sleep(checked + DISCARD_MS - performance.now());
      // Opened again meanwhile, by the check or by a file waiting on it.
      if (!(openedAt[connection] > opened)) break;
    }
    delete openedAt[connection];
    delete following[connection];
  })();
}

/** Asks over the given connection, and notes each piece of the answer as it arrives. */
async function ask(request, connection, signal, cache = request.cache) {
  follow(connection);
  // By address for a page load: some browsers take no options beside its own request.
  const response = await fetch(request.mode === 'navigate' ? request.url : request, { credentials: connection, cache, redirect: request.redirect, signal });
  const noteArrival = () => { lastArrival[connection] = performance.now(); };
  noteArrival();
  const reader = response.clone().body?.getReader();
  const read = async () => {
    while (reader && !(await reader.read()).done) noteArrival();
    await noteOpening(connection, request.url);
  };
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
 * Fetches a page or file, asking once more if the connection stalls or drops.
 *
 * Files that stall do so together, on a connection that has died, and the
 * browser can take from 10 s to over a minute to notice. Asking again as usual
 * waits on the same connection, so the second request uses the other one. It
 * skips the HTTP cache, where it would queue behind the first. The first answer that is not a server
 * error wins.
 *
 * shortcut: a file that stalls after its headers arrive is not asked for
 * again; time the body too if that is ever seen.
 */
async function fetchFile(request) {
  const connection = chooseConnection();
  const firstStop = new AbortController();
  const first = ask(request, connection, firstStop.signal);
  if (!await connectionStalls(first, connection)) {
    return first.catch((error) => {
      if (request.signal?.aborted) throw error;
      return ask(request, OTHER[connection], undefined, 'no-store').catch(() => { throw error; });
    });
  }
  // Too old for other files, whatever its age.
  follow(connection);
  openedAt[connection] = -Infinity;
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
  // Keeps the worker running while it follows a connection. After the answer:
  // until then a file being looked up has not said which connection it uses.
  const followed = () => Promise.all(Object.values(following));
  event.waitUntil(answer.then(followed, followed));
});
