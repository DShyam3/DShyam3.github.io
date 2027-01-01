import { describe, expect, it } from 'vitest';
import { byPublication, publication } from './published';

const NOW = Date.parse('2026-06-15T12:00:00Z');

describe('publication', () => {
  it('tells a draft, a later piece and a published one apart', () => {
    expect(publication(null, NOW)).toBe('draft');
    expect(publication(undefined, NOW)).toBe('draft');
    expect(publication('2026-06-16T00:00:00Z', NOW)).toBe('later');
    expect(publication('2026-06-15T12:00:00Z', NOW)).toBe('published');
    expect(publication('2026-01-01T00:00:00Z', NOW)).toBe('published');
  });

  it('puts what is not out first, then the newest published', () => {
    const row = (id: string, published_at: string | null, created_at: string) => ({ id, published_at, created_at });
    const rows = [
      row('old', '2020-01-01T00:00:00Z', '2026-05-01T00:00:00Z'),
      row('draft-old', null, '2020-02-01T00:00:00Z'),
      row('new', '2021-01-01T00:00:00Z', '2019-01-01T00:00:00Z'),
      row('later', '2999-01-01T00:00:00Z', '2020-03-01T00:00:00Z'),
      row('draft-new', null, '2020-04-01T00:00:00Z'),
    ];
    expect(rows.sort(byPublication).map(({ id }) => id)).toEqual(['draft-new', 'later', 'draft-old', 'new', 'old']);
  });
});
