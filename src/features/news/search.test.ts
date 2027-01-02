import { describe, expect, it } from 'vitest';
import { hasWords, likePattern, searchWords, SEARCH_MAX_LENGTH } from './search';

describe('searchWords', () => {
  it('splits on any run of spaces', () => {
    expect(searchWords('  open \t  model  ')).toEqual(['open', 'model']);
  });

  it('asks nothing of one character or only spaces', () => {
    expect(searchWords('')).toEqual([]);
    expect(searchWords(' a ')).toEqual([]);
    expect(searchWords('     ')).toEqual([]);
  });

  it('keeps punctuation and accents as typed', () => {
    expect(searchWords(`"café", (v2) [x] it's`)).toEqual(['"café",', '(v2)', '[x]', "it's"]);
  });

  it('caps the length and the number of words', () => {
    expect(searchWords('a b c d e f g h i j')).toHaveLength(8);
    expect(searchWords('x'.repeat(500))[0]).toHaveLength(SEARCH_MAX_LENGTH);
  });
});

describe('likePattern', () => {
  it('escapes what LIKE would read as a pattern', () => {
    expect(likePattern('50%')).toBe('%50\\%%');
    expect(likePattern('a_b')).toBe('%a\\_b%');
    expect(likePattern('a\\b')).toBe('%a\\\\b%');
  });

  it('never sends a * for PostgREST to turn into %', () => {
    expect(likePattern('a*b')).toBe('%a_b%');
    expect(likePattern('\\*')).toBe('%\\\\_%');
  });

  it('leaves quotes, commas and brackets alone', () => {
    expect(likePattern(`"x",(y)`)).toBe(`%"x",(y)%`);
  });
});

describe('hasWords', () => {
  it('wants every word, in any order and case', () => {
    expect(hasWords('Example Model Large', ['large', 'EXAMPLE'])).toBe(true);
    expect(hasWords('Example Model Large', ['large', 'small'])).toBe(false);
  });

  it('reads pattern characters literally', () => {
    expect(hasWords('A*B is 50% of a_b', ['a*b', '50%', 'a_b'])).toBe(true);
    expect(hasWords('AxB', ['a*b'])).toBe(false);
  });

  it('matches accents as typed, whatever the case', () => {
    expect(hasWords('CAFÉ model', ['café'])).toBe(true);
  });
});
