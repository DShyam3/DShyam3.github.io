import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TrueLayerConnection } from './finance-types';

const log = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], error: null as unknown, reads: 0 }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { access_token: 'invented' } } }) },
    from: () => ({ select: () => ({ order: () => ({ limit: async () => { log.reads += 1; return { data: log.rows, error: log.error }; } }) }) }),
  },
}));

// Both reach for a real page on import.
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({}) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({}) }));

const HOUR = 60 * 60_000;
const NOW = Date.parse('2026-12-23T18:00:00Z');
const ago = (hours: number) => new Date(NOW - hours * HOUR).toISOString();
const bank = (id: string, synced: string | null, over: Partial<TrueLayerConnection> = {}): TrueLayerConnection => ({
  id, provider_id: id, provider_name: id, provider_logo_uri: null, consent_expires_at: '2027-03-01T00:00:00Z', last_synced_at: synced,
  backfilled_from: '2026-10-01', backfill_complete: true, expires_at: null, created_at: '2026-10-01T09:00:00Z', ...over,
});
const expired = { consent_expires_at: '2026-12-01T00:00:00Z' };

/** Fresh module state for each test, as a page load gives. */
let open: typeof import('./refresh-on-open');
let store: Map<string, string>;
let page: { visibilityState: string } & EventTarget;
let net: { onLine: boolean };
let connections: TrueLayerConnection[];
/** Every action sent to the bank function. */
let asked: string[];

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  store = new Map();
  page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  net = { onLine: true };
  connections = [bank('Lark', ago(13))];
  asked = [];
  Object.assign(log, { rows: [], error: null, reads: 0 });
  vi.stubGlobal('document', page);
  vi.stubGlobal('navigator', net);
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } });
  vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
    asked.push((JSON.parse(init.body) as { action: string }).action);
    return new Response(JSON.stringify({ connected: true, connections, expires_at: null }));
  });
  vi.resetModules();
  open = await import('./refresh-on-open');
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const settle = () => new Promise(resolve => setTimeout(resolve, 5));
const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
const visit = (over: Partial<Parameters<typeof open.refreshWhileOpen>[0]> = {}) => {
  const sync = vi.fn();
  return { sync, leave: open.refreshWhileOpen({ client: client(), busy: () => false, sync, ...over }) };
};

describe('bankRefreshDue', () => {
  const due = (banks: TrueLayerConnection[], runs: { synced_at: string; trigger: 'manual' | 'scheduled' }[] = [], tried: number[] = []) =>
    open.bankRefreshDue({ connections: banks, runs, tried, now: NOW });

  it('waits until the last sync is more than six hours old', () => {
    expect([5.9, 6, 6.01, 13].map(hours => due([bank('Lark', ago(hours))]))).toEqual([false, false, true, true]);
  });
  it('has nothing to ask with no bank, or none still sharing', () => {
    expect(due([])).toBe(false);
    expect(due([bank('Lark', ago(500), expired)])).toBe(false);
  });
  it('goes by the newest of several banks, not one left behind', () => {
    expect(due([bank('Lark', ago(1)), bank('Wren', ago(300))])).toBe(false);
    expect(due([bank('Lark', ago(1)), bank('Wren', ago(300), expired)])).toBe(false);
    expect(due([bank('Lark', ago(7)), bank('Wren', ago(300))])).toBe(true);
  });
  it('is not held back by a bank that synced and then stopped sharing', () => {
    expect(due([bank('Lark', ago(7)), bank('Wren', ago(1), { consent_expires_at: ago(0.5) })])).toBe(true);
  });
  it('asks a bank that always fails once in six hours, not on every visit', () => {
    const failing = [bank('Wren', ago(300))];
    expect(due(failing, [{ synced_at: ago(2), trigger: 'manual' }])).toBe(false);
    expect(due(failing, [{ synced_at: ago(7), trigger: 'manual' }])).toBe(true);
    expect(due(failing, [], [NOW - 2 * HOUR])).toBe(false);
  });
  it('asks again after a night that failed', () => {
    expect(due([bank('Lark', ago(37))], [{ synced_at: ago(3), trigger: 'scheduled' }])).toBe(true);
  });
  it('leaves a bank linked today to the tab that is linking it', () => {
    // As linking writes it: no time, and only the day. Renewing keeps the day it was first linked.
    expect(due([bank('Lark', null, { backfilled_from: '2026-12-23' })])).toBe(false);
    expect(due([bank('Lark', null, { backfilled_from: null, created_at: ago(0.1) })])).toBe(false);
    expect(due([bank('Lark', null, { backfilled_from: '2026-12-22' })])).toBe(true);
  });
  it('does not wait for a time the clock has yet to reach', () => {
    expect(due([bank('Lark', ago(13))], [], [NOW + 400 * HOUR, 0, Number(null)])).toBe(true);
  });
});

describe('opening Finance', () => {
  it('starts one sync, and none for a second mount, a new page or another tab', async () => {
    const first = visit();
    await settle();
    first.leave();
    const second = visit();
    await settle();
    second.leave();
    vi.resetModules();
    open = await import('./refresh-on-open');
    const reloaded = visit();
    await settle();
    expect([first, second, reloaded].map(v => v.sync.mock.calls.length)).toEqual([1, 0, 0]);
  });
  it('starts one when the mount is run, undone and run again at once, or looked at twice', async () => {
    const shared = client();
    const first = visit({ client: shared });
    first.leave();
    const second = visit({ client: shared });
    page.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect([first, second].map(v => v.sync.mock.calls.length)).toEqual([0, 1]);
  });
  it('still asks only once where storage is refused', async () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('refused'); }, setItem: () => { throw new Error('refused'); } });
    const visits = [visit()];
    await settle();
    visits.push(visit());
    await settle();
    expect(visits.map(v => v.sync.mock.calls.length)).toEqual([1, 0]);
  });
  it('waits while hidden or offline, and looks again after', async () => {
    page.visibilityState = 'hidden';
    net.onLine = false;
    const { sync } = visit();
    await settle();
    page.visibilityState = 'visible';
    page.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(asked).toEqual([]);
    net.onLine = true;
    window.dispatchEvent(new Event('online'));
    await settle();
    expect(sync).toHaveBeenCalledTimes(1);
  });
  it('asks nothing after leaving, or while a sync or a link is under way', async () => {
    const left = visit();
    left.leave();
    const busy = visit({ busy: () => true });
    await settle();
    expect([left, busy].map(v => v.sync.mock.calls.length)).toEqual([0, 0]);
    expect(store.size).toBe(0);
  });
  it('asks nothing when the connections or the history cannot be read', async () => {
    log.error = { message: 'no' };
    const noLog = visit();
    await settle();
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 500 }));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const noBanks = visit();
    await settle();
    expect([noLog, noBanks].map(v => v.sync.mock.calls.length)).toEqual([0, 0]);
  });
  it('checks again when the last check failed, rather than taking it for no banks', async () => {
    const shared = client();
    const { trueLayerConnectionQuery } = await import('./useTrueLayer');
    shared.setQueryData(trueLayerConnectionQuery.queryKey, null);
    const { sync } = visit({ client: shared });
    await settle();
    expect(sync).toHaveBeenCalledTimes(1);
  });
  it('does not read the history when the banks are fresh', async () => {
    connections = [bank('Lark', ago(1))];
    const { sync } = visit();
    await settle();
    expect([sync.mock.calls.length, log.reads]).toEqual([0, 0]);
  });
  it('never syncs from reading ahead: the warm-up only checks the connections', async () => {
    const { trueLayerConnectionQuery } = await import('./useTrueLayer');
    await client().prefetchQuery({ ...trueLayerConnectionQuery, meta: { warm: true } });
    expect(asked).toEqual(['check_connection']);
  });
});

it('knows a page opened as a step of linking a bank', () => {
  expect(['?code=x&state=y', '?connect_bank=1', '?error=access_denied&state=y', '', '?from=&to=', '?error=x'].map(open.isBankLinkStep))
    .toEqual([true, true, true, false, false, false]);
});
