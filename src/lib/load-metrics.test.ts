import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { beginSave, financeLoad, financeOpened, loads, observeLoads, resetLoads, usedPreload } from './load-metrics';

afterEach(() => {
  resetLoads();
  vi.restoreAllMocks();
});

it('distinguishes preloads, imperative reads and reuse without retaining query keys', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const stop = observeLoads(client);
  const query = { queryKey: ['private-example'], queryFn: async () => 1 };
  await client.prefetchQuery({ ...query, meta: { warm: true } });
  await client.fetchQuery({ ...query, queryKey: ['library'] });
  const observer = new QueryObserver(client, query);
  const unsubscribe = observer.subscribe(() => {});
  usedPreload(client, query.queryKey);
  expect(loads).toMatchObject({ completed: 1, reused: 1, joined: 0 });
  await client.invalidateQueries({ queryKey: query.queryKey });
  expect(loads).toMatchObject({ foreground: 1, background: 1, hits: 1, invalidated: 1 });
  expect(JSON.stringify(loads)).not.toContain('private-example');
  financeLoad('Loading');
  financeLoad('Ready');
  financeOpened();
  financeLoad('Incomplete');
  financeOpened();
  expect(loads.financeEntry).toBe('Already ready');
  expect(loads.finance).toBe('Incomplete');
  resetLoads();
  expect(loads.hits).toBe(0);
  unsubscribe();
  stop();
  client.clear();
});

it('counts a shared pending request only when it succeeds, and ignores stale or replaced results', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  const stop = observeLoads(client);
  const warm = { meta: { warm: true }, queryFn: async () => 1 };
  const pending = client.prefetchQuery({ ...warm, queryKey: ['pending'] });
  const leave = new QueryObserver(client, { queryKey: ['pending'], queryFn: warm.queryFn }).subscribe(() => {});
  expect(loads.joined).toBe(0);
  await pending;
  leave();
  const failed = client.prefetchQuery({ ...warm, queryKey: ['failure'], queryFn: async () => { throw Error(); } });
  usedPreload(client, ['failure']);
  await failed;
  await client.prefetchQuery({ ...warm, queryKey: ['edit'] });
  client.setQueryData(['edit'], 2);
  usedPreload(client, ['edit']);
  await client.prefetchQuery({ ...warm, queryKey: ['stale'] });
  await client.invalidateQueries({ queryKey: ['stale'] });
  usedPreload(client, ['stale']);
  expect(loads).toMatchObject({ background: 4, completed: 3, joined: 1, reused: 0, errors: 1 });
  stop();
  client.clear();
});

it('counts imperative reuse once, excludes disabled views and drops pending work on sign-out', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const stop = observeLoads(client);
  const warm = { meta: { warm: true }, queryFn: async () => 1 };
  await client.prefetchQuery({ ...warm, queryKey: ['ready'] });
  const leave = new QueryObserver(client, { queryKey: ['ready'], enabled: false }).subscribe(() => {});
  expect(loads.reused).toBe(0);
  usedPreload(client, ['ready']);
  usedPreload(client, ['ready']);
  const request = client.prefetchQuery({ ...warm, queryKey: ['joined'] });
  usedPreload(client, ['joined']);
  await request;
  expect(loads).toMatchObject({ completed: 2, reused: 1, joined: 1 });
  const old = client.prefetchQuery({ ...warm, queryKey: ['old'] });
  resetLoads();
  await old;
  usedPreload(client, ['old']);
  expect(loads).toMatchObject({ completed: 0, reused: 0, joined: 0 });
  leave();
  stop();
  client.clear();
});

it('does not count leaving a page during an abortable read as a query failure', async () => {
  const client = new QueryClient();
  const stop = observeLoads(client);
  const leave = new QueryObserver(client, {
    queryKey: ['travel-journal'],
    queryFn: ({ signal }) => new Promise<void>(resolve => signal.addEventListener('abort', () => resolve())),
  }).subscribe(() => {});
  expect(client.isFetching()).toBe(1);
  leave();
  expect(client.isFetching()).toBe(0);
  expect(loads.errors).toBe(0);
  stop();
  client.clear();
});

it('measures confirmed actions independently and ignores late confirmations after sign-out', () => {
  const now = vi.spyOn(performance, 'now').mockReturnValue(10);
  const first = beginSave('Travel');
  const late = beginSave('Finance');
  now.mockReturnValue(30);
  const second = beginSave('Travel');
  now.mockReturnValue(70);
  second();
  now.mockReturnValue(100);
  first();
  expect(loads.saves.Travel).toEqual({ lastMs: 90, totalMs: 130, count: 2 });
  resetLoads();
  late();
  expect(loads.saves.Finance.count).toBe(0);
  expect(loads.saves.Travel.count).toBe(0);
});

it('does not credit stale preloads when a disabled query becomes active', async () => {
  const client = new QueryClient();
  const stop = observeLoads(client);
  for (const staleTime of [0, Infinity]) {
    const options = { queryKey: [String(staleTime)], queryFn: async () => 1, staleTime };
    await client.prefetchQuery({ ...options, meta: { warm: true } });
    const observer = new QueryObserver(client, { ...options, enabled: false });
    const leave = observer.subscribe(() => {});
    observer.setOptions({ ...options, enabled: true });
    expect(loads.reused).toBe(staleTime ? 1 : 0);
    leave();
  }
  stop();
  client.clear();
});
