import { expect, it, vi } from 'vitest';
import { request, walkSlot } from './discovery-requests';

const invoke = vi.hoisted(() => vi.fn().mockResolvedValue({ data: { results: [] }, error: null }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke } } }));

it('keeps room for Series refills even when background lookups use their full minute', async () => {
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
  } finally {
    vi.useRealTimers();
  }
});
