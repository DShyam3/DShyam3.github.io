import { describe, expect, it } from 'vitest';
import { lookAgain } from './look-again';

const NOW = Date.parse('2027-06-30T12:00:00Z');
const ago = (days: number) => new Date(NOW - days * 864e5).toISOString();
const belief = (id: string, created: number, more: { worded?: number; reviewed?: number } = {}) => ({
  id,
  created_at: ago(created),
  worded_at: more.worded === undefined ? null : ago(more.worded),
  reviewed_at: more.reviewed === undefined ? null : ago(more.reviewed),
  retired_at: null as string | null,
});
const ids = (rows: ReturnType<typeof belief>[]) => lookAgain(rows, NOW).map((row) => row.id);

describe('lookAgain', () => {
  it('offers the three left alone longest', () => {
    expect(ids([belief('a', 100), belief('b', 400), belief('c', 200), belief('d', 300)])).toEqual(['b', 'd', 'c']);
  });

  it('leaves out one written or reworded in the last 90 days', () => {
    expect(ids([belief('new', 5), belief('reworded', 400, { worded: 10 }), belief('due', 90)])).toEqual(['due']);
  });

  it('stops after three answers, rather than offering the next three', () => {
    const rest = [belief('x', 400), belief('y', 401)];
    expect(ids([belief('a', 500, { reviewed: 1 }), ...rest])).toEqual(['y', 'x']);
    expect(ids([belief('a', 500, { reviewed: 1 }), belief('b', 500, { reviewed: 1 }), ...rest])).toEqual(['y']);
    expect(ids([...['a', 'b', 'c', 'd'].map((id) => belief(id, 500, { reviewed: 1 })), ...rest])).toEqual([]);
  });

  it('counts rewording an older one as an answer, and adding a new one as none', () => {
    const due = ['x', 'y', 'z'].map((id, i) => belief(id, 400 + i));
    expect(ids([belief('reworded', 500, { worded: 1 }), ...due])).toEqual(['z', 'y']);
    expect(ids([belief('new', 1, { worded: 1 }), ...due])).toEqual(['z', 'y', 'x']);
  });

  it('asks again once the last answers are 90 days old', () => {
    expect(ids(['a', 'b', 'c'].map((id, i) => belief(id, 500, { reviewed: 95 + i })))).toEqual(['c', 'b', 'a']);
  });

  it('leaves out one no longer believed', () => {
    expect(ids([{ ...belief('past', 500), retired_at: ago(200) }, belief('held', 400)])).toEqual(['held']);
  });

  it('has nothing to ask of an empty page', () => {
    expect(ids([])).toEqual([]);
  });
});
