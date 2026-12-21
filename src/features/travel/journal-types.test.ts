import { describe, expect, it } from 'vitest';
import { cityIdentity, cityKeyPoint, isMemoryLink } from './journal-types';

describe('cityKeyPoint', () => {
  it('reads back the coordinates a city key was built from, to the key\'s precision', () => {
    const { city_key } = cityIdentity({ country_code: 'AA', city_name: 'Somewhere', lat: 12.345678, lon: -45.6 });
    expect(cityKeyPoint(city_key)).toEqual({ lat: 12.3457, lon: -45.6 });
  });

  it('refuses keys that are not in that shape or name no point on Earth', () => {
    expect(cityKeyPoint('')).toBeNull();
    expect(cityKeyPoint('AA:north,south')).toBeNull();
    expect(cityKeyPoint('AA:10')).toBeNull();
    expect(cityKeyPoint('10.0000,20.0000')).toBeNull();
    expect(cityKeyPoint('AA:91.0000,0.0000')).toBeNull();
    expect(cityKeyPoint('AA:0.0000,180.5000')).toBeNull();
  });
});

describe('isMemoryLink', () => {
  it('accepts https links and page paths', () => {
    for (const good of ['https://example.com', 'https://example.com/a?b=1#c', '/books', '/travel?city=x', '/é']) expect(isMemoryLink(good)).toBe(true);
  });

  it('refuses everything the travel_memories.link_url check refuses, a bare slash included', () => {
    for (const bad of [
      '', '/', '//example.com', '/\\example.com', '/ books', 'https://', 'https:///x', 'https:// x', 'HTTPS://example.com',
      'http://example.com', 'mailto:a@example.com', 'javascript:alert(1)', 'data:text/html,x', 'www.example.com', 'books',
      '/a\u0007b', '/a\u0085b', 'https://example.com/a\nb', `/${'a'.repeat(2048)}`,
    ]) expect(isMemoryLink(bad)).toBe(false);
  });

  it('refuses an https link no browser can open', () => {
    for (const bad of ['https://[', 'https://a b', 'https://example.com\\x']) expect(isMemoryLink(bad)).toBe(false);
  });
});
