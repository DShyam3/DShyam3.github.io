import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const SOURCE = readFileSync(resolve(__dirname, '../../scripts/service-worker.js'), 'utf8')
  .replace('__SW_VERSION__', 'test').replace('__SW_PRECACHE__', '["/"]');
const FILE = 'https://site.test/assets/Page-abc.js';

interface Call { init: RequestInit; answer: (response: Response) => void; fail: (error: Error) => void }

/** The real worker file, with a network answered by hand and an empty cache. */
function startWorker() {
  const listeners = new Map<string, (event: unknown) => void>();
  const calls: Call[] = [];
  const put = vi.fn(() => Promise.resolve());
  const self = {
    location: { origin: 'https://site.test' },
    addEventListener: (type: string, listener: (event: unknown) => void) => { listeners.set(type, listener); },
  };
  const caches = { match: () => Promise.resolve(undefined), open: () => Promise.resolve({ put }) };
  const fetch = (_request: unknown, init: RequestInit = {}) => new Promise<Response>((answer, fail) => {
    init.signal?.addEventListener('abort', () => fail(new DOMException('Aborted', 'AbortError')));
    calls.push({ init, answer, fail });
  });
  new Function('self', 'caches', 'fetch', SOURCE)(self, caches, fetch);
  const ask = () => {
    let answer: Promise<Response> | undefined;
    listeners.get('fetch')!({
      request: new Request(FILE),
      respondWith: (response: Promise<Response>) => { answer = response; },
      waitUntil: () => {},
    });
    answer!.catch(() => {});
    return answer!;
  };
  return { ask, calls, put };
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
