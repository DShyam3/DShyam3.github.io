import { describe, expect, it, vi } from 'vitest';
import { articleValues } from './article-metadata';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

describe('articleValues', () => {
  it('takes the title, author and picture the page declares', () => {
    expect(articleValues({ ok: true, name: 'Rivers', article: { title: ' Rivers: how they move ', author: 'Ann Example', image: 'https://news.example/a.jpg' }, more: 'x' }))
      .toEqual({ title: 'Rivers: how they move', author: 'Ann Example', image_url: 'https://news.example/a.jpg' });
  });

  it('leaves out what is missing, and falls back to the short name', () => {
    expect(articleValues({ ok: true, name: 'Rivers', article: { title: null, author: '', image: 4 } })).toEqual({ title: 'Rivers' });
    expect(articleValues({ ok: true, name: 'Rivers' })).toEqual({ title: 'Rivers' });
    expect(articleValues({ ok: false, reason: 'timeout' })).toBeNull();
    expect(articleValues(null)).toBeNull();
  });
});
