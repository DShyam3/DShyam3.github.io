import { describe, expect, it, vi } from 'vitest';
import { foundFeed, sourceId, withFollowed } from './follow';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

describe('foundFeed', () => {
  it('takes an https feed, named after its site when it gives no name', () => {
    expect(foundFeed({ ok: true, feed: { url: 'https://blog.example/feed', name: ' Rivers ', site: 'http://blog.example/' } }))
      .toEqual({ url: 'https://blog.example/feed', name: 'Rivers', site: null });
    expect(foundFeed({ ok: true, feed: { url: 'https://www.blog.example/feed', name: null, site: null } })).toMatchObject({ name: 'blog.example' });
  });

  it('says why there is none, also when the server does not know the question yet', () => {
    expect(foundFeed({ ok: false, reason: 'no_feed' })).toBe('That site has no feed to follow.');
    for (const answer of [null, { ok: false, reason: 'timeout' }, { ok: true, name: 'Blog' }, { ok: true, feed: { url: 'javascript:1' } }]) {
      expect(foundFeed(answer)).toBe("Couldn't read that site.");
    }
  });
});

describe('withFollowed', () => {
  it('adds what a quiet site posted last, once, in order', () => {
    const item = (id: string, published_at: string | null) => ({ id, published_at });
    const newest = [item('a', '2026-12-10T00:00:00Z'), item('b', '2026-12-09T00:00:00Z')];
    expect(withFollowed(newest, [item('b', '2026-12-09T00:00:00Z'), item('c', '2026-06-01T00:00:00Z'), item('d', null)]).map(({ id }) => id))
      .toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('sourceId', () => {
  it('fits what the table accepts', () => {
    expect(sourceId('Rivers & Hills!', 'ab12')).toBe('rivers-hills-ab12');
    expect(sourceId('日本', 'ab12')).toBe('ab12');
    expect(sourceId('x'.repeat(90))).toMatch(/^[a-z0-9-]+$/);
  });
});
