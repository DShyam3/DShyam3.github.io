import { describe, expect, it } from 'vitest';
import { cookDay, latestNote, madeSummary, type Cook } from './made-it';

const cook = (made_on: string, next_time: string | null = null): Cook => ({ id: made_on, made_on, rating: null, next_time });

describe('made it', () => {
  it('says nothing for a recipe never made', () => {
    expect(madeSummary([], '2026-12-20')).toBeNull();
    expect(latestNote([])).toBeNull();
  });

  it('counts the cooks and names the newest day', () => {
    expect(madeSummary([cook('2026-12-12')], '2026-12-20')).toBe('Made once, on 12 Dec');
    expect(madeSummary([cook('2026-12-12'), cook('2026-12-12'), cook('2026-03-01')], '2026-12-20')).toBe('Made 3 times, last on 12 Dec');
  });

  it('adds the year only for another year', () => {
    expect(cookDay('2025-12-12', '2026-01-02')).toBe('12 Dec 2025');
  });

  it('keeps the newest note past a later cook without one', () => {
    expect(latestNote([cook('2026-12-12'), cook('2026-11-01', 'Less salt'), cook('2026-10-01', 'More lemon')])).toBe('Less salt');
  });
});
