import { describe, expect, it } from 'vitest';
import { csvOf, parseDelimitedRows, tsvOf } from './csv';

describe('parseDelimitedRows', () => {
  it('reads quoted delimiters, newlines and doubled quotes, and drops blank rows', () => {
    const text = 'a,b\r\n"1,2","x\ny"\r\n\r\n"say ""hi""",\n';
    const rows = [['a', 'b'], ['1,2', 'x\ny'], ['say "hi"', '']];
    expect(parseDelimitedRows(text, ',')).toEqual(rows);
    expect(parseDelimitedRows(text, ',', true)).toEqual(rows);
    expect(parseDelimitedRows('a;b\n1,5;2', ';')).toEqual([['a', 'b'], ['1,5', '2']]);
  });

  it('refuses stray quotes only when strict', () => {
    for (const bad of ['a,"open', 'a,b"c"', 'a,"b"c', 'a,"b" "c"', ' "a",b', '"""a"b"']) {
      expect(() => parseDelimitedRows(bad, ',', true)).toThrow('Malformed CSV quoting');
      expect(() => parseDelimitedRows(bad, ',')).not.toThrow();
    }
    expect(parseDelimitedRows('a,b "c" d', ',')).toEqual([['a', 'b c d']]);
    expect(parseDelimitedRows('"a" ,""', ',', true)).toEqual([['a ', '']]);
  });
});

describe('writing', () => {
  it('reads back as it was written', () => {
    const rows = [['Name', 'Amount'], ['A "b", c\nd', -4.5], [' spaced ', null]];
    expect(parseDelimitedRows(csvOf(rows), ',', true)).toEqual([['Name', 'Amount'], ['A "b", c\nd', '-4.5'], [' spaced ', '']]);
  });
  it('keeps words that look like a formula as words, and minus amounts as numbers', () => {
    expect(csvOf([['=1+1', '+44', '-x', '@me', ' =2', -3, Number.NaN]])).toBe("'=1+1,'+44,'-x,'@me,' =2,-3,");
    expect(tsvOf([['a\tb', 'c\nd', '=1']])).toBe("a b\tc d\t'=1");
    expect(tsvOf([['"open', 'said "hi"']])).toBe('"""open"\tsaid "hi"');
  });
});
