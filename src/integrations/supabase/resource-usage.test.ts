import { describe, expect, it } from 'vitest';
import { classifyResourceEntry } from './resource-usage';

const origins = { site: 'https://site.example', supabase: 'https://x.supabase.co' };
const img = (name: string, extra = {}) => ({ name, initiatorType: 'img', duration: 12.4, responseStatus: 0, ...extra });
const provider = (name: string) => classifyResourceEntry(img(name), origins)?.provider;

describe('classifyResourceEntry', () => {
  it('maps hosts to providers', () => {
    expect(provider('https://image.tmdb.org/t/p/w500/a.jpg')).toBe('tmdb_images');
    for (const host of ['tile.openstreetmap.org', 'gibs.earthdata.nasa.gov', 'services.arcgisonline.com', 'a.tile.opentopomap.org']) {
      expect(provider(`https://${host}/1/2/3.png`)).toBe('map_tiles');
    }
    expect(provider('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/1/2/3.png')).toBe('map_tiles');
    expect(provider('https://s3.amazonaws.com/some-bucket/pic.png')).toBe('other_hosts');
    expect(provider('https://flagcdn.com/w40/gb.png')).toBe('flagcdn');
    expect(provider('https://covers.openlibrary.org/b/id/1-M.jpg')).toBe('open_library_covers');
    expect(provider('https://cloud.umami.is/script.js')).toBe('umami');
    expect(provider('https://eu.umami.is/x')).toBe('umami');
    expect(provider('https://example.org/pic.png')).toBe('other_hosts');
  });

  it('skips the site, Supabase and non-http(s)', () => {
    expect(classifyResourceEntry(img('https://site.example/a.png'), origins)).toBeNull();
    expect(classifyResourceEntry(img('https://x.supabase.co/storage/v1/a.png'), origins)).toBeNull();
    expect(classifyResourceEntry(img('data:image/png;base64,AAA'), origins)).toBeNull();
    expect(classifyResourceEntry(img('not a url'), origins)).toBeNull();
  });

  it('skips fetches to hosts code already records, but counts other fetch hosts', () => {
    expect(classifyResourceEntry(img('https://openlibrary.org/search.json', { initiatorType: 'fetch' }), origins)).toBeNull();
    expect(classifyResourceEntry(img('https://www.googleapis.com/books/v1', { initiatorType: 'xmlhttprequest' }), origins)).toBeNull();
    expect(classifyResourceEntry(img('https://cloud.umami.is/api/send', { initiatorType: 'fetch' }), origins)?.provider).toBe('umami');
  });

  it('keeps only the hostname and nulls a zero status', () => {
    const out = classifyResourceEntry(img('https://example.org/private/path.png?token=abc'), origins);
    expect(out).toEqual({ provider: 'other_hosts', endpoint: 'example.org', statusCode: null, durationMs: 12 });
    expect(classifyResourceEntry(img('https://flagcdn.com/a.png', { responseStatus: 200 }), origins)?.statusCode).toBe(200);
  });
});
