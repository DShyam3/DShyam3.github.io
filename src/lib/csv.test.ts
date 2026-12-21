import { describe, expect, it } from 'vitest';
import { parseDelimitedRows } from './csv';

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
