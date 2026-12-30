import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loads, resetLoads } from '@/lib/load-metrics';
import { getSessionUsageSamples, withApiUsageTelemetry } from './api-usage-fetch';
import { withRestTimeout } from './rest-timeout-fetch';
import { endReadSession, financeReading, hasWritesInFlight, promoteFinanceReads, WRITE_QUIET_MS, withWriteTracking, writesSettled } from './write-tracking-fetch';

const PROJECT = 'https://x.supabase.co';

/** Every request the fake fetch has not answered yet, across tests: the
 *  tracker's state is the module's, so one left in flight would hold the
 *  next test's wait. */
const unanswered = new Set<() => void>();

/** A fetch whose every request waits until the test answers it. */
function controlledFetch() {
  const pending: { resolve: () => void; reject: () => void }[] = [];
  const fetchImpl = (() =>
    new Promise<Response>((resolve, reject) => {
      const answer = () => resolve(new Response(null, { status: 204 }));
      unanswered.add(answer);
      pending.push({
        resolve: () => { unanswered.delete(answer); answer(); },
        reject: () => { unanswered.delete(answer); reject(new TypeError('Failed to fetch')); },
      });
    })) as typeof fetch;
  return { fetchImpl, pending, tracked: withWriteTracking(fetchImpl, PROJECT) };
}

/** Whether `promise` has settled once `ms` of timers have run. */
async function settledAfter(promise: Promise<unknown>, ms: number): Promise<boolean> {
  let settled = false;
  void promise.then(() => { settled = true; }, () => { settled = true; });
  await vi.advanceTimersByTimeAsync(ms);
  return settled;
}

describe('writesSettled', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(async () => {
    for (const answer of unanswered) answer();
    unanswered.clear();
    await vi.advanceTimersByTimeAsync(WRITE_QUIET_MS);
    vi.useRealTimers();
  });

  it('waits for a write in flight to land, so a fresh reader cannot read before it', async () => {
    const { pending, tracked } = controlledFetch();
    const write = tracked(`${PROJECT}/rest/v1/finance_transfer_links?on_conflict=id`, { method: 'POST' });
    expect(hasWritesInFlight('finance_')).toBe(true);

    const wait = writesSettled('finance_');
    expect(await settledAfter(wait, 1_000)).toBe(false);

    pending[0].resolve();
    await write;
    expect(await settledAfter(wait, WRITE_QUIET_MS)).toBe(true);
    expect(hasWritesInFlight('finance_')).toBe(false);
  });

  it('counts a failed write as landed', async () => {
    const { pending, tracked } = controlledFetch();
    const write = tracked(`${PROJECT}/rest/v1/finance_payslips`, { method: 'PATCH' });
    const wait = writesSettled('finance_');

    pending[0].reject();
    await expect(write).rejects.toThrow('Failed to fetch');
    expect(await settledAfter(wait, WRITE_QUIET_MS)).toBe(true);
  });

  it('waits for the write a caller sends once its first one lands, after the session lock', async () => {
    const { pending, tracked } = controlledFetch();
    // A reading, then the balance it changes. supabase-js reads the session
    // (a browser lock) before each request, so the second reaches fetch a
    // few milliseconds after the first lands.
    const save = (async () => {
      await tracked(`${PROJECT}/rest/v1/finance_debt_observations`, { method: 'POST' });
      await new Promise(resolve => setTimeout(resolve, 20));
      await tracked(`${PROJECT}/rest/v1/finance_debts?id=eq.1`, { method: 'PATCH' });
    })();
    const wait = writesSettled('finance_');

    pending[0].resolve();
    expect(await settledAfter(wait, WRITE_QUIET_MS)).toBe(false);
    expect(pending).toHaveLength(2);

    pending[1].resolve();
    await save;
    expect(await settledAfter(wait, WRITE_QUIET_MS)).toBe(true);
  });

  it('ignores reads, other tables, and requests outside the database tables', async () => {
    const { tracked } = controlledFetch();
    void tracked(`${PROJECT}/rest/v1/finance_transactions?select=*`);
    void tracked(`${PROJECT}/rest/v1/finance_transactions?select=*`, { method: 'HEAD' });
    void tracked(`${PROJECT}/rest/v1/watchlist_ratings`, { method: 'POST' });
    void tracked(`${PROJECT}/functions/v1/truelayer-sync`, { method: 'POST' });
    void tracked(`${PROJECT}/storage/v1/object/finance-documents/a.pdf`, { method: 'POST' });

    expect(hasWritesInFlight('finance_')).toBe(false);
    expect(await settledAfter(writesSettled('finance_'), 0)).toBe(true);
  });

  it('reads the method from a Request when no init is given', async () => {
    const { pending, tracked } = controlledFetch();
    const write = tracked(new Request(`${PROJECT}/rest/v1/finance_goals`, { method: 'DELETE' }));
    const wait = writesSettled('finance_');
    expect(await settledAfter(wait, 1_000)).toBe(false);

    pending[0].resolve();
    await write;
    expect(await settledAfter(wait, WRITE_QUIET_MS)).toBe(true);
  });
});

it('paces background profile reads, bypasses writes and drops queued work at logout', async () => {
  vi.stubGlobal('location', { pathname: '/watchlist/library' });
  try {
    const { pending, tracked } = controlledFetch();
    const url = PROJECT + '/rest/v1/finance_transactions';
    const pages = Array.from({ length: 7 }, () => tracked(url));
    expect(pending).toHaveLength(6);
    const write = tracked(url, { method: 'POST' });
    expect(pending).toHaveLength(7);
    endReadSession();
    for (const request of pending) request.resolve();
    const results = await Promise.allSettled([...pages, write]);
    expect(results[6].status).toBe('rejected');
    expect(results[7].status).toBe('fulfilled');
    expect(pending).toHaveLength(7);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('promotes an already queued ledger on navigation and restores the background limit on return', async () => {
  const route = { pathname: '/watchlist/library' };
  vi.stubGlobal('location', route);
  const { pending, tracked } = controlledFetch();
  try {
    const read = () => tracked(PROJECT + '/rest/v1/finance_settings');
    const first = Array.from({ length: 6 }, read);
    const snapshot = tracked(PROJECT + '/rest/v1/rpc/finance_transaction_snapshot?p_profile_id=test');
    expect(pending).toHaveLength(6);
    expect(financeReading()).toBe(true);
    route.pathname = '/finance';
    promoteFinanceReads();
    await Promise.resolve();
    expect(pending).toHaveLength(7);
    route.pathname = '/travel';
    const last = read();
    pending[0].resolve();
    await first[0];
    expect(pending).toHaveLength(7);
    pending[1].resolve();
    await first[1];
    expect(pending).toHaveLength(8);
    for (const request of pending) request.resolve();
    await Promise.all([...first, snapshot, last]);
    expect(financeReading()).toBe(false);
  } finally {
    vi.unstubAllGlobals();
  }
});

describe('tab request diagnostics', () => {
  beforeEach(() => {
    resetLoads();
    vi.stubGlobal('location', { pathname: '/watchlist/library' });
    vi.useFakeTimers();
  });
  afterEach(() => {
    endReadSession();
    resetLoads();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('gives waiting snapshots the next free slots in order, then resumes other Finance reads', async () => {
    const { pending, fetchImpl } = controlledFetch();
    const dispatch = vi.fn(fetchImpl);
    const tracked = withWriteTracking(dispatch, PROJECT);
    const settings = PROJECT + '/rest/v1/finance_settings';
    const snapshot = PROJECT + '/rest/v1/rpc/finance_transaction_snapshot?p_profile_id=';
    const first = Array.from({ length: 6 }, () => tracked(settings));
    const queued = [settings, snapshot + 'a', snapshot + 'b'].map(url => tracked(url));
    expect(pending).toHaveLength(6);
    for (let i = 0; i < queued.length; i++) {
      pending[i].resolve();
      await first[i];
      expect(pending).toHaveLength(7 + i);
    }
    for (const request of pending.slice(3)) request.resolve();
    await Promise.all([...first, ...queued]);
    expect(dispatch.mock.calls.slice(6).map(([url]) => url)).toEqual([snapshot + 'a', snapshot + 'b', settings]);
    expect(loads.reads).toMatchObject({ active: 0, peak: 6 });
  });

  it('times only dispatched reads and separates the queue, headers and body without consuming the response twice', async () => {
    const { pending, fetchImpl } = controlledFetch();
    const limited = withRestTimeout(async (input, init) => {
      if (!String(input).includes('/rpc/')) return fetchImpl(input, init);
      await new Promise(resolve => setTimeout(resolve, 15));
      return new Response(new ReadableStream({
        start(controller) {
          setTimeout(() => {
            controller.enqueue(new TextEncoder().encode('[]'));
            controller.close();
          }, 25);
        },
      }));
    }, PROJECT);
    const tracked = withWriteTracking(withApiUsageTelemetry(limited, PROJECT, 'test'), PROJECT);
    const first = Array.from({ length: 6 }, () => tracked(PROJECT + '/rest/v1/finance_settings'));
    const read = tracked(PROJECT + '/rest/v1/rpc/finance_transaction_snapshot?p_profile_id=private');
    await vi.advanceTimersByTimeAsync(100);
    expect(loads.reads.active).toBe(6);
    pending[0].resolve();
    await vi.advanceTimersByTimeAsync(40);
    expect(await (await read).json()).toEqual([]);
    expect(loads.reads.finance).toEqual({
      wait: 100, headers: 15, body: 25, duration: 40, concurrent: 5, outcome: 'HTTP 200',
    });
    expect(getSessionUsageSamples().at(-1)).toMatchObject({ durationMs: 40, endpoint: 'finance_transaction_snapshot' });
    for (const request of pending.slice(1)) request.resolve();
    await Promise.all(first);
    expect(loads.reads).toMatchObject({ active: 0, peak: 6 });
  });

  it('ignores unsent reads and keeps late completions out of the next session', async () => {
    const { pending, fetchImpl } = controlledFetch();
    const tracked = withWriteTracking(withApiUsageTelemetry(fetchImpl, PROJECT, 'test'), PROJECT);
    const calls = getSessionUsageSamples().length;
    const reads = Array.from({ length: 7 }, () => tracked(PROJECT + '/rest/v1/rpc/finance_transaction_snapshot'));
    const tv = tracked(PROJECT + '/rest/v1/watchlist_tv_library');
    const write = tracked(PROJECT + '/rest/v1/finance_settings', { method: 'PATCH' });
    expect(loads.reads.active).toBe(7);
    endReadSession();
    resetLoads();
    for (const request of pending) request.resolve();
    const results = await Promise.allSettled([...reads, tv, write]);
    expect(results[6].status).toBe('rejected');
    expect(getSessionUsageSamples()).toHaveLength(calls + 8);
    expect(loads.reads).toEqual({ active: 0, peak: 0, finance: null, tv: null });
    expect(loads.lastWrite).toBe('');
  });

  it('reports a stalled download, cancellations and HTTP errors without retaining request data', async () => {
    const limited = withRestTimeout(async (_input, init) => new Response(new ReadableStream({
      start(controller) {
        init?.signal?.addEventListener('abort', () => controller.error(init.signal?.reason));
      },
    })), PROJECT, 50);
    const url = PROJECT + '/rest/v1/watchlist_tv_library?title=private';
    const timed = withWriteTracking(limited, PROJECT)(url);
    const rejected = expect(timed).rejects.toMatchObject({ name: 'TimeoutError' });
    await vi.advanceTimersByTimeAsync(50);
    await rejected;
    expect(loads.reads.tv).toMatchObject({ outcome: 'Timed out', headers: 0, body: undefined, duration: 50 });
    const controller = new AbortController();
    const cancelled = withWriteTracking(limited, PROJECT)(url, { signal: controller.signal });
    controller.abort();
    await expect(cancelled).rejects.toMatchObject({ name: 'AbortError' });
    expect(loads.reads.tv?.outcome).toBe('Cancelled');
    const tracked = withWriteTracking(async () => new Response('private', { status: 403 }), PROJECT);
    await tracked(url);
    await tracked(PROJECT + '/rest/v1/finance_budget_presets?id=private', { method: 'POST', body: 'private' });
    expect(loads.reads.tv?.outcome).toBe('HTTP 403');
    expect(loads.lastWrite).toBe('POST finance_budget_presets · HTTP 403');
    expect(JSON.stringify(loads)).not.toContain('private');
    expect(loads.writeErrors).toBe(1);
  });
});
