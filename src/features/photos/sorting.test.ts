import { describe, expect, it } from 'vitest';
import { byDateTaken, newestFirst, oldestFirst } from './sorting';

const photo = (image_url: string, day: number) => ({ image_url, created_at: `2026-01-0${day}T12:00:00+00:00` });
const rows = [photo('undated-old', 1), photo('taken-early', 2), photo('undated-new', 3), photo('taken-late', 4)];
const order = (compare: (a: (typeof rows)[0], b: (typeof rows)[0]) => number) => [...rows].sort(compare).map((row) => row.image_url);

describe('photo sorting', () => {
  it('sorts by when a photo was added', () => {
    expect(order(newestFirst)).toEqual(['taken-late', 'undated-new', 'taken-early', 'undated-old']);
    expect(order(oldestFirst)).toEqual(['undated-old', 'taken-early', 'undated-new', 'taken-late']);
  });

  it('puts the latest taken first and undated photos last, newest added first', () => {
    const taken = new Map([['taken-early', '2020-05-01T09:00:00'], ['taken-late', '2021-05-01T09:00:00']]);
    expect(order(byDateTaken(taken))).toEqual(['taken-late', 'taken-early', 'undated-new', 'undated-old']);
  });
});
