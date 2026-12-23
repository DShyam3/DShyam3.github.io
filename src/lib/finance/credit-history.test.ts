import { describe, expect, it } from 'vitest';
import { scoreBefore, scoreLines, scoreOn, typedScore, withCorrectedScore, withLoggedScores } from './credit-history';
import type { CreditScores } from './types';

const scores: CreditScores = {
  experian: [
    { id: 'a', date: '2030-01-10', score: 850 },
    { id: 'b', date: '2030-02-10', score: 870, storagePath: 'p/b.pdf' },
    { id: 'c', date: '2030-03-10', score: 870 },
    { id: 'd', date: '2030-04-10', score: 855 },
  ],
  transunion: [],
  equifax: [{ id: 'e', date: '2030-02-10', score: 500, storagePath: 'p/b.pdf' }],
};

describe('typedScore', () => {
  it('tells an empty box from a wrong one', () => {
    expect(typedScore(' ', 710)).toBeNull();
    expect(typedScore('0', 710)).toBe(0);
    expect(typedScore('710', 710)).toBe(710);
    for (const wrong of ['711', '-5', '61.5', 'abc', '1e2']) expect(typedScore(wrong, 710)).toBeNaN();
  });
});

describe('scoreLines', () => {
  it('puts the newest first, each against the one before it', () => {
    expect(scoreLines('experian', scores.experian).map(l => [l.entry.id, l.change, l.band, l.was, l.moved])).toEqual([
      ['d', -15, 'Fair', 'Good', -1],
      ['c', 0, 'Good', null, 0],
      ['b', 20, 'Good', 'Fair', 1],
      ['a', null, 'Fair', null, 0],
    ]);
  });

  it('goes by date, not by the order the rows came in', () => {
    expect(scoreLines('experian', [...scores.experian].reverse()).map(l => l.entry.id)).toEqual(['d', 'c', 'b', 'a']);
  });

  it('says so when a score is past every band', () => {
    expect(scoreLines('transunion', [{ id: 'x', date: '2030-01-01', score: 900 }])[0]).toMatchObject({ band: 'Above the bands', was: null, moved: 0 });
  });
});

describe('two scores for one day', () => {
  const twice: CreditScores = { ...scores, transunion: [{ id: 'x', date: '2030-02-10', score: 600 }, { id: 'y', date: '2030-02-10', score: 610 }] };

  it('takes the later one, which is the one the history shows as newest', () => {
    expect(scoreOn(twice.transunion, '2030-02-10')?.id).toBe('y');
    expect(scoreOn(twice.transunion, '2030-02-10', 'y')?.id).toBe('x');
    expect(scoreLines('transunion', twice.transunion)[0]!.entry.id).toBe('y');
  });

  it('replaces the later one when the day is logged again', () => {
    const { scores: after } = withLoggedScores(twice, '2030-02-10', [{ bureau: 'transunion', id: 'z', score: 620 }]);
    expect(after.transunion.map(e => [e.id, e.score])).toEqual([['x', 600], ['y', 620]]);
  });
});

describe('scoreBefore', () => {
  it('finds the last one before the day, not the newest of all', () => {
    expect(scoreBefore(scores.experian, '2030-02-20')?.id).toBe('b');
    expect(scoreBefore(scores.experian, '2030-01-10')).toBeUndefined();
    expect(scoreBefore(scores.experian, '2030-05-01', 'd')?.id).toBe('c');
  });
});

describe('withLoggedScores', () => {
  it('adds a score in date order and leaves the other bureaus alone', () => {
    const { scores: next, replaced } = withLoggedScores(scores, '2030-02-20', [{ bureau: 'experian', id: 'n', score: 880 }]);
    expect(next.experian.map(e => e.id)).toEqual(['a', 'b', 'n', 'c', 'd']);
    expect(next.equifax).toBe(scores.equifax);
    expect(replaced).toEqual([]);
    expect(scores.experian).toHaveLength(4);
  });

  it('replaces the score a bureau already has that day, and keeps its report', () => {
    const { scores: next, replaced } = withLoggedScores(scores, '2030-02-10', [{ bureau: 'experian', id: 'n', score: 900 }]);
    expect(next.experian[1]).toEqual({ id: 'b', date: '2030-02-10', score: 900, storagePath: 'p/b.pdf' });
    expect(replaced).toEqual([]);
  });

  it('hands back the report a new one takes the place of', () => {
    const { scores: next, replaced } = withLoggedScores(scores, '2030-02-10', [{ bureau: 'experian', id: 'n', score: 900, storagePath: 'p/new.pdf' }]);
    expect(next.experian[1].storagePath).toBe('p/new.pdf');
    expect(replaced).toEqual(['p/b.pdf']);
  });
});

describe('withCorrectedScore', () => {
  it('keeps the list in date order when the day changes', () => {
    const { scores: next, replaced } = withCorrectedScore(scores, 'experian', { id: 'a', date: '2030-03-20', score: 851 });
    expect(next.experian.map(e => e.id)).toEqual(['b', 'c', 'a', 'd']);
    expect(replaced).toEqual([]);
  });

  it('hands back the report it no longer points at', () => {
    expect(withCorrectedScore(scores, 'experian', { ...scores.experian[1], storagePath: 'p/new.pdf' }).replaced).toEqual(['p/b.pdf']);
  });
});
