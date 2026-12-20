import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const SOURCE = readFileSync(resolve(__dirname, '../../scripts/service-worker.js'), 'utf8')
  .replace('__SW_VERSION__', 'test').replace('__SW_PRECACHE__', '["/"]');
const FILE = 'https://site.test/assets/Page-abc.js';

interface Call { url: string; init: RequestInit; answer: (response: Response) => void; fail: (error: Error) => void }

/**
 * The real worker file, with a network answered by hand and an empty cache.
 * Its checks of a resting connection are kept apart from files, in `checks`.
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
  new Function('self', 'caches', 'fetch', SOURCE)(self, caches, fetch);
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
  return { ask, load, openPage, calls, checks, put, waits };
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

  it('does not ask again for a file that is gone or fails at once', async () => {
    const { ask, calls } = startWorker();
    const gone = ask();
    await vi.advanceTimersByTimeAsync(100);
    calls[0].answer(new Response('', { status: 404 }));
    expect((await gone).status).toBe(404);
    const offline = ask();
    await vi.advanceTimersByTimeAsync(100);
    calls[1].fail(new TypeError('Failed to fetch'));
    await expect(offline).rejects.toThrow('Failed to fetch');
    await vi.advanceTimersByTimeAsync(20_000);
    expect(calls).toHaveLength(2);
  });
});

describe('service worker: a connection that dies during a pause', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('checks the connection in use after 20 s of rest, three times at most', async () => {
    const { load, checks } = startWorker();
    await load();
    await vi.advanceTimersByTimeAsync(19_900);
    expect(checks).toHaveLength(0);
    for (const count of [1, 2, 3]) {
      await vi.advanceTimersByTimeAsync(count === 1 ? 100 : 20_000);
      expect(checks).toHaveLength(count);
      expect(checks[count - 1]).toMatchObject({ url: '/', init: { credentials: 'same-origin', cache: 'no-store' } });
      checks[count - 1].answer(new Response(null));
    }
    await vi.advanceTimersByTimeAsync(120_000);
    expect(checks).toHaveLength(3);
    expect(await load()).toBe('same-origin');
  });

  it('counts the 20 s from the last file, not the first', async () => {
    const { load, checks } = startWorker();
    await load();
    await vi.advanceTimersByTimeAsync(15_000);
    await load();
    await vi.advanceTimersByTimeAsync(19_900);
    expect(checks).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(100);
    expect(checks).toHaveLength(1);
  });

  it('asks for the next file over the other connection at once when a check gets no answer in 1 s', async () => {
    const { load, calls, checks } = startWorker();
    await load();
    await vi.advanceTimersByTimeAsync(21_000);
    expect(checks[0].init.signal?.aborted).toBe(true);
    expect(await load()).toBe('omit');
    expect(calls).toHaveLength(2);
    // And back again, when that one dies in the next pause.
    await vi.advanceTimersByTimeAsync(21_000);
    expect(checks.map((c) => c.init.credentials)).toEqual(['same-origin', 'omit']);
    expect(await load()).toBe('same-origin');
  });

  it('keeps checking when an answered check was itself a new connection that then dies', async () => {
    const { load, checks } = startWorker();
    await load();
    await vi.advanceTimersByTimeAsync(20_000);
    checks[0].answer(new Response(null));
    await vi.advanceTimersByTimeAsync(40_000);
    expect(checks).toHaveLength(2);
    expect(await load()).toBe('omit');
  });

  it('stays off a connection that stalled, and checks both in the next pause', async () => {
    const { ask, load, calls, checks } = startWorker();
    const answer = ask();
    await vi.advanceTimersByTimeAsync(3_000);
    calls[1].answer(new Response('second'));
    await answer;
    expect(await load()).toBe('omit');
    await vi.advanceTimersByTimeAsync(20_000);
    expect(checks.map((c) => c.init.credentials).sort()).toEqual(['omit', 'same-origin']);
  });

  it('counts again from a file that loads during a check', async () => {
    const { load, checks } = startWorker();
    await load();
    for (const count of [1, 2, 3]) {
      await vi.advanceTimersByTimeAsync(20_000);
      if (count === 3) {
        await vi.advanceTimersByTimeAsync(500);
        await load();
      }
      checks[count - 1].answer(new Response(null));
    }
    await vi.advanceTimersByTimeAsync(20_000);
    expect(checks).toHaveLength(4);
  });

  it('lets each event end while files keep coming, so the browser does not stop the worker', async () => {
    const { load, waits } = startWorker();
    let ended = false;
    await load();
    void waits[0].then(() => { ended = true; });
    for (let file = 0; file < 10; file += 1) {
      await vi.advanceTimersByTimeAsync(10_000);
      await load();
    }
    expect(ended).toBe(true);
  });

  it('checks again after a long rest, though looking a file up in the cache takes a while', async () => {
    const { load, checks } = startWorker({ lookupMs: 50 });
    await load();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(checks).toHaveLength(1);
    await load();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(checks).toHaveLength(2);
  });

  it('asks again for a page that stalls before settling for the stored copy', async () => {
    const { openPage, calls } = startWorker({ shell: new Response('stored') });
    const answer = openPage();
    await vi.advanceTimersByTimeAsync(3_000);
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
    await vi.advanceTimersByTimeAsync(4_000);
    await expect(answer.then((r) => r.text())).resolves.toBe('stored');
  });
});
