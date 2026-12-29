import { hashKey, isCancelledError, type QueryClient, type QueryKey } from '@tanstack/react-query';

export interface ReadTiming {
  wait: number;
  concurrent: number;
  duration: number;
  headers?: number;
  body?: number;
  outcome: string;
}

const saveStats = () => ({ count: 0, totalMs: 0, lastMs: 0 });

// Tab-only counters. Query keys can contain personal data and never leave the cache.
const initial = () => ({
  foreground: 0, background: 0, invalidated: 0, hits: 0, errors: 0,
  completed: 0, reused: 0, joined: 0,
  writes: 0, writeErrors: 0, lastWrite: '',
  reads: { active: 0, peak: 0, finance: null as ReadTiming | null, tv: null as ReadTiming | null },
  saves: { Finance: saveStats(), Travel: saveStats(), Inventory: saveStats(), Watchlist: saveStats() },
  finance: 'Waiting', financeStart: 0, financeEntry: 'Not opened',
});
export const loads = initial();
let preloads = new WeakMap<object, 'pending' | 'joined' | 'ready'>();

/** Call the returned function only after the server confirms the user action. */
export function beginSave(area: keyof typeof loads.saves) {
  const sample = loads.saves[area];
  const start = performance.now();
  return () => {
    sample.lastMs = Math.round(performance.now() - start);
    sample.totalMs += sample.lastMs;
    sample.count++;
  };
}

function consume(query: object) {
  if (preloads.get(query) !== 'ready') return;
  preloads.delete(query);
  loads.reused++;
}

// Imperative reads like Watchlist's library have no React Query observer.
export function usedPreload(client: QueryClient, queryKey: QueryKey) {
  const query = client.getQueryCache().get(hashKey(queryKey));
  if (!query) return;
  if (preloads.get(query) === 'pending') preloads.set(query, 'joined');
  else consume(query);
}

export function observeLoads(client: QueryClient) {
  return client.getQueryCache().subscribe(event => {
    const { query } = event;
    if (query.queryKey[0] === 'dev') return;
    if ((event.type === 'observerAdded' || (event.type === 'observerResultsUpdated' && preloads.get(query) === 'ready'))
      && query.state.status === 'success' && query.isActive() && !query.isStale()) {
      if (event.type === 'observerAdded' && query.getObserversCount() === 1) loads.hits++;
      consume(query);
    }
    if (event.type !== 'updated') return;
    if (event.action.type === 'fetch') {
      preloads.delete(query);
      if (query.state.isInvalidated) loads.invalidated++;
      else if (query.meta?.warm && !query.isActive()) {
        loads.background++;
        preloads.set(query, 'pending');
      } else loads.foreground++;
    }
    if (event.action.type === 'success') {
      const state = preloads.get(query);
      if (!event.action.manual && (state === 'pending' || state === 'joined')) {
        loads.completed++;
        if (query.isActive() || state === 'joined') {
          loads.joined++;
          preloads.delete(query);
        } else preloads.set(query, 'ready');
      } else preloads.delete(query);
    }
    if (event.action.type === 'error' || event.action.type === 'invalidate') {
      preloads.delete(query);
      if (event.action.type === 'error' && !isCancelledError(event.action.error)) loads.errors++;
    }
  });
}

export function resetLoads() {
  preloads = new WeakMap();
  Object.assign(loads, initial());
}

export function financeOpened() {
  if (loads.financeEntry !== 'Not opened') return;
  loads.financeEntry = loads.finance.startsWith('Ready') ? 'Already ready'
    : loads.finance === 'Waiting' ? 'Opened before load' : loads.finance;
}

export function financeLoad(state: 'Loading' | 'Ready' | 'Incomplete' | 'Failed') {
  if (state === 'Loading') {
    if (loads.finance !== state) loads.financeStart = performance.now();
    loads.finance = state;
  } else if (loads.finance === 'Loading') {
    loads.finance = state + ' · ' + Math.round(performance.now() - loads.financeStart) + ' ms';
  } else if (state === 'Incomplete' || state === 'Failed') {
    loads.finance = state;
  }
}
