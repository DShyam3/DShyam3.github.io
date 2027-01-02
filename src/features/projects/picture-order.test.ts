import { describe, expect, it } from 'vitest';
import { inOrder, moves, nextPosition } from './picture-order';

const picture = (id: string, position: number, created_at = '2026-01-01') => ({ id, position, created_at });

describe('picture order', () => {
  it('orders by position, then by age', () => {
    const rows = [picture('c', 2), picture('b', 0, '2026-01-02'), picture('a', 0)];
    expect(inOrder(rows).map(({ id }) => id)).toEqual(['a', 'b', 'c']);
  });

  it('adds after the last', () => {
    expect(nextPosition([])).toBe(0);
    expect(nextPosition([picture('a', 4), picture('b', 1)])).toBe(5);
  });

  it('moves one place, and not past either end', () => {
    const rows = [picture('a', 0), picture('b', 1), picture('c', 2)];
    expect(moves(rows, 'b', -1)).toEqual([{ id: 'b', position: 0 }, { id: 'a', position: 1 }]);
    expect(moves(rows, 'b', 1)).toEqual([{ id: 'b', position: 2 }, { id: 'c', position: 1 }]);
    expect(moves(rows, 'a', -1)).toEqual([]);
    expect(moves(rows, 'c', 1)).toEqual([]);
    expect(moves(rows, 'x', 1)).toEqual([]);
  });

  it('writes two pictures, whatever gap a removal left', () => {
    const rows = [picture('a', 0), picture('b', 5), picture('c', 7), picture('d', 9)];
    expect(moves(rows, 'c', -1)).toEqual([{ id: 'c', position: 5 }, { id: 'b', position: 7 }]);
  });

  it('moves past a tie and closes a gap', () => {
    const rows = [picture('a', 0), picture('b', 0, '2026-01-02'), picture('c', 7)];
    expect(moves(rows, 'b', -1)).toEqual([{ id: 'a', position: 1 }, { id: 'c', position: 2 }]);
  });
});
