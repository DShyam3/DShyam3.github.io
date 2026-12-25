import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const SOURCE = readFileSync(resolve(__dirname, '../../scripts/service-worker.js'), 'utf8')
  .replace('__SW_VERSION__', 'test').replace('__SW_PRECACHE__', '["/"]');
const FILE = 'https://site.test/assets/Page-abc.js';

interface Call { url: string; init: RequestInit; answer: (response: Response) => void; fail: (error: Error) => void }

/**
 * The real worker file, with a network answered by hand and an empty cache.
 * Its checks of a connection are kept apart from files, in `checks`.
 */
function startWorker({ lookupMs = 0, shell = undefined as Response | undefined } = {}) {
  const listeners = new Map<string, (event: unknown) => void>();
  const calls: Call[] = [];
  const checks: Call[] = [];
  const waits: Promise<unknown>[] = [];
  const put = vi.fn(() => Promise.resolve());
  const self = {
    location: { origin: 'https://site.test' },
    addEventListener: (type: string, listener: (event: unknown) => void) => { listeners.set(type, listener); },
    skipWaiting: () => Promise.resolve(),
  };
  const caches = { match: async (key: unknown) => {
      if (lookupMs) await new Promise((done) => setTimeout(done, lookupMs));
      return key === '/' ? shell : undefined;
    },
    open: () => Promise.resolve({ put }) };
  const fetch = (request: Request | string, init: RequestInit = {}) => new Promise<Response>((answer, fail) => {
    init.signal?.addEventListener('abort', () => fail(new DOMException('Aborted', 'AbortError')));
    const url = typeof request === 'string' ? request : request.url;
    (init.method === 'HEAD' ? checks : calls).push({ url, init, answer, fail });
  });
  // The browser's list of requests; one that opened a connection has a connect time.
  const opened = new Map<string, number>();
  const timings = {
    now: () => performance.now(),
    setResourceTimingBufferSize: () => {},
    getEntriesByName: (url: string) => (opened.has(url) ? [{ connectStart: opened.get(url)!, connectEnd: opened.get(url)! + 20 }] : []),
  };
  class SiteRequest extends Request {
    constructor(path: string, init?: RequestInit) { super(new URL(path, self.location.origin), init); }
  }
  new Function('self', 'caches', 'fetch', 'performance', 'Request', SOURCE)(self, caches, fetch, timings, SiteRequest);
  const ask = (request: Partial<Request> = new Request(FILE)) => {
    let answer: Promise<Response> | undefined;
    listeners.get('fetch')!({
      request,
      respondWith: (response: Promise<Response>) => { answer = response; },
      waitUntil: (wait: Promise<unknown>) => { waits.push(wait); },
    });
    answer!.catch(() => {});
    return answer!;
  };
  /** Asks for a file that arrives at once, and says which connection it went over. */
  const load = async () => {
    const before = calls.length;
    const answer = ask();
    await vi.advanceTimersByTimeAsync(lookupMs);
    calls[before].answer(new Response('file'));
    await answer;
    return calls[before].init.credentials;
  };
  const openPage = () => ask({ url: 'https://site.test/finance', method: 'GET', mode: 'navigate', cache: 'default', redirect: 'manual' });
  const install = async () => {
    let installed: Promise<unknown> | undefined;
    listeners.get('install')!({ waitUntil: (wait: Promise<unknown>) => { installed = wait; } });
    await vi.advanceTimersByTimeAsync(0);
    calls[0].answer(new Response('index'));
    await installed;
  };
  return { ask, load, openPage, install, calls, checks, put, waits, opened };
}

describe('service worker: a page file that stalls', () => {
  it('finds its spare connection unopened: the manifest, fetched without credentials by default, uses the main one', () => {
    const html = readFileSync(resolve(__dirname, '../../index.html'), 'utf8');
    expect(html).toMatch(/<link rel="manifest" crossorigin="use-credentials"/);
  });

  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('asks once when the file answers in time', async () => {
    const { ask, calls } = startWorker();
    const answer = ask();
    await vi.advanceTimersByTimeAsync(2_900);
    calls[0].answer(new Response('file'));
    await expect(answer.then((r) => r.text())).resolves.toBe('file');
    await vi.advanceTimersByTimeAsync(20_000);
    expect(calls).toHaveLength(1);
  });

  it('asks again after 3 s, off the stalled connection, and keeps that answer', async () => {
    const { ask, calls, put } = startWorker();
    const answer = ask();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(calls).toHaveLength(2);
    expect(calls[1].init).toMatchObject({ credentials: 'omit', cache: 'no-store' });
    calls[1].answer(new Response('second'));
    await expect(answer.then((r) => r.text())).resolves.toBe('second');
    expect(calls[0].init.signal?.aborted).toBe(true);
    expect(calls[1].init.signal?.aborted).toBe(false);
    expect(put).toHaveBeenCalledOnce();
  });

  it('does not ask again on a slow connection, where other files are still arriving', async () => {
    const { ask, calls } = startWorker();
    let body!: ReadableStreamDefaultController<Uint8Array>;
    const arriving = ask(), queued = ask();
    await vi.advanceTimersByTimeAsync(0);
    calls[0].answer(new Response(new ReadableStream({ start: (c) => { body = c; } })));
    await arriving;
    for (let s = 0; s < 10; s += 1) {
      await vi.advanceTimersByTimeAsync(1_000);
      body.enqueue(new Uint8Array(8));
    }
    expect(calls).toHaveLength(2);
    // The connection dies: nothing for 3 s, and the queued file is asked for again.
    await vi.advanceTimersByTimeAsync(2_900);
    expect(calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(200);
    expect(calls).toHaveLength(3);
    calls[2].answer(new Response('second'));
    await expect(queued.then((r) => r.text())).resolves.toBe('second');
  });

  it('does not take a retried file still arriving as a sign that the main connection works', async () => {
    const { ask, calls } = startWorker();
    let body!: ReadableStreamDefaultController<Uint8Array>;
    ask();
    await vi.advanceTimersByTimeAsync(1_000);
    ask();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(calls).toHaveLength(3);
    calls[2].answer(new Response(new ReadableStream({ start: (c) => { body = c; } })));
    await vi.advanceTimersByTimeAsync(500);
    body.enqueue(new Uint8Array(8));
    await vi.advanceTimersByTimeAsync(600);
    expect(calls).toHaveLength(4);
  });

  it('takes the first answer if that lands first, and drops the second', async () => {
    const { ask, calls } = startWorker();
    const answer = ask();
    await vi.advanceTimersByTimeAsync(3_000);
    calls[0].answer(new Response('first'));
    await expect(answer.then((r) => r.text())).resolves.toBe('first');
    expect(calls[0].init.signal?.aborted).toBe(false);
    expect(calls[1].init.signal?.aborted).toBe(true);
  });

  it('keeps waiting for the first when the second fails or is refused', async () => {
    for (const refuse of [(c: Call) => c.fail(new TypeError('Failed to fetch')), (c: Call) => c.answer(new Response('', { status: 503 }))]) {
      const { ask, calls } = startWorker();
      const answer = ask();
      await vi.advanceTimersByTimeAsync(3_000);
      refuse(calls[1]);
      await vi.advanceTimersByTimeAsync(1_000);
      calls[0].answer(new Response('first'));
      await expect(answer.then((r) => r.text())).resolves.toBe('first');
    }
  });

  it('takes the retry when the first ends in a server error', async () => {
    const { ask, calls } = startWorker();
    const answer = ask();
    await vi.advanceTimersByTimeAsync(3_000);
    calls[0].answer(new Response('', { status: 503 }));
    await vi.advanceTimersByTimeAsync(100);
    calls[1].answer(new Response('second'));
    await expect(answer.then((r) => r.text())).resolves.toBe('second');
  });

  it('says a file is gone when the retry finds that, so an old tab can reload', async () => {
    const { ask, calls, put } = startWorker();
    const answer = ask();
    await vi.advanceTimersByTimeAsync(3_000);
    calls[1].answer(new Response('', { status: 404 }));
    expect((await answer).status).toBe(404);
    expect(put).not.toHaveBeenCalled();
  });

  it('fails as before when neither answers, and asks no third time', async () => {
    const { ask, calls } = startWorker();
    const answer = ask();
    await vi.advanceTimersByTimeAsync(3_000);
    calls[1].fail(new TypeError('second'));
    calls[0].fail(new TypeError('first'));
    await expect(answer).rejects.toThrow('first');
    await vi.advanceTimersByTimeAsync(20_000);
    expect(calls).toHaveLength(2);
  });

  it('does not ask again for a file that is gone, or that the page gave up on', async () => {
    const { ask, calls } = startWorker();
    const gone = ask();
    await vi.advanceTimersByTimeAsync(100);
    calls[0].answer(new Response('', { status: 404 }));
    expect((await gone).status).toBe(404);
    const page = new AbortController();
    const left = ask(new Request(FILE, { signal: page.signal }));
    await vi.advanceTimersByTimeAsync(100);
    page.abort();
    calls[1].fail(new DOMException('Aborted', 'AbortError'));
    await expect(left).rejects.toThrow('Aborted');
    await vi.advanceTimersByTimeAsync(20_000);
    expect(calls).toHaveLength(2);
  });

  it('asks again at once, on the other connection, when a file fails outright, and only once', async () => {
    const { ask, calls, put } = startWorker();
    const dropped = ask();
    await vi.advanceTimersByTimeAsync(100);
    calls[0].fail(new TypeError('Failed to fetch'));
    await vi.advanceTimersByTimeAsync(0);
    expect(calls[1].init).toMatchObject({ credentials: 'omit', cache: 'no-store' });
    calls[1].answer(new Response('second'));
    await expect(dropped.then((r) => r.text())).resolves.toBe('second');
    expect(put).toHaveBeenCalledOnce();
    // With no network both fail at once, and the page hears the first reason.
    const offline = ask();
    await vi.advanceTimersByTimeAsync(0);
    calls[2].fail(new TypeError('first'));
    await vi.advanceTimersByTimeAsync(0);
    calls[3].fail(new TypeError('second'));
    await expect(offline).rejects.toThrow('first');
    await vi.advanceTimersByTimeAsync(20_000);
    expect(calls).toHaveLength(4);
  });
});

describe('service worker: a connection that dies of age', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  const seconds = (s: number) => vi.advanceTimersByTimeAsync(s * 1_000);

  it('moves files to the other connection after 17 s, and back once the first is dropped', async () => {
    const { load, checks } = startWorker();
    expect(await load()).toBe('same-origin');
    await seconds(16);
    expect(await load()).toBe('same-origin');
    await seconds(1.1);
    expect(await load()).toBe('omit'); // 17.1 s
    await seconds(18);
    expect(await load()).toBe('omit'); // 35.1 s: both too old, and this is the younger
    expect(checks).toHaveLength(1); // 26.5 s, unanswered: Chrome drops it at 36.5 s
    await seconds(3);
    expect(await load()).toBe('same-origin'); // 38.1 s
    await seconds(18);
    expect(await load()).toBe('omit'); // 56.1 s
  });

  it('checks a connection once it is too old, and 10.5 s after its last answer', async () => {
    const { load, checks } = startWorker();
    await load();
    await seconds(20.4);
    expect(checks).toHaveLength(0);
    await seconds(0.2);
    expect(checks).toHaveLength(1);
    expect(checks[0]).toMatchObject({ url: 'https://site.test/?same-origin', init: { credentials: 'same-origin', cache: 'no-store' } });
    await seconds(1);
    expect(checks[0].init.signal?.aborted).toBe(true);

    const later = startWorker();
    await later.load();
    await seconds(16);
    await later.load();
    await seconds(10.4);
    expect(later.checks).toHaveLength(0);
    await seconds(0.2);
    expect(later.checks).toHaveLength(1);
  });

  it('leaves a connection alone once it has outlived that age', async () => {
    const { load, checks } = startWorker();
    await load();
    await seconds(20.5);
    checks[0].answer(new Response(null));
    await seconds(300);
    expect(checks).toHaveLength(1);
    expect(await load()).toBe('same-origin');
  });

  it('checks again when the answered check had opened a new connection', async () => {
    const { load, checks, opened } = startWorker();
    await load();
    await seconds(20.5);
    opened.set(checks[0].url, performance.now());
    checks[0].answer(new Response(null));
    await seconds(16);
    expect(await load()).toBe('same-origin');
    await seconds(2);
    expect(await load()).toBe('omit');
    await seconds(10);
    expect(checks).toHaveLength(2);
  });

  it('counts the age from when the browser says the connection opened', async () => {
    const { load, opened } = startWorker();
    await load();
    await seconds(10);
    opened.set(FILE, performance.now());
    await load();
    await seconds(16);
    expect(await load()).toBe('same-origin');
    await seconds(2);
    expect(await load()).toBe('omit');
  });

  it('keeps following a connection that a waiting file opened again while Chrome was dropping it', async () => {
    const { ask, load, calls, checks, opened } = startWorker();
    await load();
    await seconds(24); // Checked at 20.5 s, unanswered: dropped at 31 s.
    const answer = ask();
    await seconds(3); // Stalls on the other connection, so it is asked for over this one.
    expect(calls.at(-1)!.init.credentials).toBe('same-origin');
    await seconds(1);
    opened.set(FILE, performance.now());
    calls.at(-1)!.answer(new Response('second'));
    await answer;
    await seconds(21);
    expect(checks.filter((c) => c.init.credentials === 'same-origin')).toHaveLength(2);
  });

  it('keeps files off the connection a first visit opened before there was a worker', async () => {
    const { install, load, calls, checks } = startWorker();
    await install();
    expect(calls[0]).toMatchObject({ url: 'https://site.test/', init: { credentials: 'same-origin', cache: 'no-cache' } });
    expect(await load()).toBe('omit');
    await seconds(20.6);
    expect(checks[0].init.credentials).toBe('same-origin');
  });

  it('stays off a connection that stalled, whatever its age', async () => {
    const { ask, load, calls } = startWorker();
    const answer = ask();
    await seconds(3);
    calls[1].answer(new Response('second'));
    await answer;
    expect(await load()).toBe('omit');
  });

  it('follows a file whose lookup in the cache takes a while, so the browser keeps the worker running', async () => {
    const { load, waits } = startWorker({ lookupMs: 50 });
    let ended = false;
    await load();
    void waits[0].then(() => { ended = true; });
    await seconds(30);
    expect(ended).toBe(false);
    await seconds(2);
    expect(ended).toBe(true);
  });

  it('lets each event end within 5 minutes while files keep coming, or Chrome stops the worker', async () => {
    const { load, waits, checks, opened } = startWorker();
    let ended = false;
    await load();
    void waits[0].then(() => { ended = true; });
    // Every check finds a new connection, so there is always one to follow.
    for (let half = 1; half <= 560; half += 1) {
      await seconds(0.5);
      if (half % 20 === 0) await load();
      for (const check of checks.splice(0)) {
        opened.set(check.url, performance.now());
        check.answer(new Response(null));
      }
    }
    expect(ended).toBe(true);
  });

  it('asks again for a page that stalls before settling for the stored copy', async () => {
    const { openPage, calls } = startWorker({ shell: new Response('stored') });
    const answer = openPage();
    await seconds(3);
    expect(calls.map((c) => [c.url, c.init.credentials, c.init.redirect])).toEqual([
      ['https://site.test/finance', 'same-origin', 'manual'],
      ['https://site.test/finance', 'omit', 'manual'],
    ]);
    calls[1].answer(new Response('fresh'));
    await expect(answer.then((r) => r.text())).resolves.toBe('fresh');
  });

  it("passes the stale-build check's request on as asked, and stores nothing", async () => {
    const { ask, calls, put } = startWorker({ shell: new Response('stored') });
    const answer = ask(new Request('https://site.test/', { cache: 'no-store' }));
    expect(calls[0].init.cache).toBe('no-store');
    calls[0].answer(new Response('fresh'));
    await expect(answer.then((r) => r.text())).resolves.toBe('fresh');
    expect(put).not.toHaveBeenCalled();
  });

  it('shows the stored copy of a page when neither connection answers in 4 s', async () => {
    const { openPage } = startWorker({ shell: new Response('stored') });
    const answer = openPage();
    await seconds(4);
    await expect(answer.then((r) => r.text())).resolves.toBe('stored');
  });
});
