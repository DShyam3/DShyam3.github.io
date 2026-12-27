import { describe, expect, it } from 'vitest';
import { savedAs } from './same-address';

const links = [
  { id: 'a', url: 'https://www.example.com/tools/' },
  { id: 'b', url: 'https://example.com/watch?v=1' },
  { id: 'c', url: 'mailto:hello@example.com' },
];

describe('savedAs', () => {
  it('finds the same page however the address was written', () => {
    for (const address of ['example.com/tools', 'http://EXAMPLE.com/tools/?utm_source=x&fbclid=y', ' https://www.example.com/tools ']) {
      expect(savedAs(address, links)?.id, address).toBe('a');
    }
    expect(savedAs('mailto:hello@example.com', links)?.id).toBe('c');
  });

  it('keeps pages that differ apart', () => {
    for (const address of ['', 'https://example.com', 'example.com/Tools', 'example.com/tools#two', 'example.com/watch?v=2', 'tools.example.com/tools']) {
      expect(savedAs(address, links), address).toBeUndefined();
    }
  });

  it('does not report the link being edited', () => {
    expect(savedAs('example.com/tools', links, 'a')).toBeUndefined();
  });
});
