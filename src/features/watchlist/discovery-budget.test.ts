import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { recommendationTasks } from './discovery-warmup';
import { hasPageHeadroom, request, walkSlot } from './discovery-requests';

const invoke = vi.hoisted(() => vi.fn().mockResolvedValue({ data: { results: [] }, error: null }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke } } }));

it('keeps room for Series refills even when background lookups use their full minute', async () => {
  invoke.mockClear();
  vi.useFakeTimers();
  try {
    const walk = Array.from({ length: 27 }, () => request('search/person', {}, walkSlot));
    const pages = Array.from({ length: 61 }, (_, i) => request('discover/tv', { page: String(i + 1) }));
    await vi.advanceTimersByTimeAsync(59_999);
    const calls = invoke.mock.calls.map(([url]) => new URL(url, 'https://example.test').searchParams.get('endpoint'));
    expect(calls.filter(endpoint => endpoint === 'search/person')).toHaveLength(26);
    expect(calls.filter(endpoint => endpoint === 'discover/tv')).toHaveLength(60);
    await vi.advanceTimersByTimeAsync(1);
    await Promise.all([...walk, ...pages]);
    expect(invoke).toHaveBeenCalledTimes(88);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(hasPageHeadroom()).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

it('checks the reserve when queued warmups start and leaves the page available for a click', async () => {
  invoke.mockClear();
  vi.useFakeTimers();
  const client = new QueryClient();
  try {
    const endpoint = 'discover/movie';
    const [warm] = recommendationTasks(client, [{ endpoint, params: {}, media: 'movie', kind: 'recommendation', reason: 'Match' }], true);
    await Promise.all(Array.from({ length: 29 }, () => request('discover/tv', {})));
    expect(hasPageHeadroom()).toBe(true);
    await request('discover/tv', {});
    expect(hasPageHeadroom()).toBe(false);
    await warm();
    expect(client.getQueryCache().getAll()).toHaveLength(0);
    await request(endpoint, {});
    expect(invoke).toHaveBeenCalledTimes(31);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(hasPageHeadroom()).toBe(true);
  } finally {
    client.clear();
    vi.useRealTimers();
  }
});
