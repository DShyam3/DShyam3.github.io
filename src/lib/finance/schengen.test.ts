import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { schengenCodes, staySummary } from './schengen';

const stay = (country_code: string, start_date: string | null, end_date: string | null = start_date) =>
  ({ country_code, start_date, end_date });

describe('staySummary', () => {
  it('allows a proposed 90-day stay with an empty confirmed history', () => {
    expect(staySummary([], '2026-01-01', 90)).toEqual({
      europe: 0, used: 0, remaining: 90, earliest: '2026-01-01', undated: 0, overLimit: false,
    });
  });

  it('follows the atlas Europe region excluding GB and distinguishes Schengen membership', () => {
    const countries: { cca2: string; region: string }[] = JSON.parse(readFileSync(resolve(__dirname, '../../../public/countries.json'), 'utf8'));
    for (const { cca2, region } of countries) {
      const summary = staySummary([stay(cca2, '2026-01-01')], '2026-01-01', 1);
      expect(summary.europe, cca2).toBe(Number(region === 'Europe' && cca2 !== 'GB'));
    }
    expect(schengenCodes.size).toBe(29);
    for (const code of ['RO', 'BG', 'CH', 'IS', 'LI', 'NO']) expect(schengenCodes.has(code)).toBe(true);
    for (const code of ['GB', 'IE', 'CY']) expect(schengenCodes.has(code)).toBe(false);
  });

  it('merges shared travel days across borders, year end and exclusions', () => {
    const visits = [stay('DE', '2026-01-01', '2026-01-03'), stay('FR', '2025-12-30', '2026-01-01'),
      stay('IE', '2026-01-04'), stay('CY', '2026-01-05'), stay('GB', '2026-01-06')];
    expect(staySummary(visits, '2026-01-06', 8)).toMatchObject({ europe: 7, used: 5, remaining: 85 });
    expect(staySummary(visits, '2026-01-06', 8, new Set([0]))).toMatchObject({ europe: 7, used: 3 });
  });

  it('counts the 180th day but drops the 181st, and releases days during a planned stay', () => {
    const visits = [stay('ES', '2026-01-01', '2026-03-31')];
    expect(staySummary(visits, '2026-06-29', 90)).toMatchObject({ used: 90, remaining: 0, earliest: '2026-06-30' });
    expect(staySummary(visits, '2026-06-30', 90)).toMatchObject({ used: 89, remaining: 1, earliest: '2026-06-30' });
  });

  it('counts the exit date once and waits 90 clear days before a new overnight stay', () => {
    const visits = [stay('PT', '2026-01-01', '2026-03-31')];
    expect(staySummary(visits, '2026-03-31', 1).earliest).toBe('2026-03-31');
    expect(staySummary(visits, '2026-03-31', 2).earliest).toBe('2026-06-30');
    expect(staySummary(visits, '2026-04-01', 1).earliest).toBe('2026-06-30');
  });

  it('waits until the whole stay fits across separated previous visits', () => {
    const visits = [stay('ES', '2026-01-01', '2026-01-02'), stay('DE', '2026-02-01', '2026-04-28')];
    expect(staySummary(visits, '2026-06-29', 3).earliest).toBe('2026-06-29');
    expect(staySummary(visits, '2026-06-29', 4).earliest).toBe('2026-07-28');
  });

  it('clips continuing stays, ignores future trips and counts leap days', () => {
    const visits = [stay('NO', '2024-02-28', '2024-03-30'), stay('IT', '2024-03-03', null)];
    expect(staySummary(visits, '2024-03-01', 4)).toMatchObject({ europe: 3, used: 3, undated: 0 });
  });

  it('withholds the date when over the limit and bounds the rolling window for long visits', () => {
    expect(staySummary([stay('DE', '1900-01-01', '2026-12-01')], '2026-12-01', 1))
      .toMatchObject({ used: 180, remaining: 0, earliest: null, overLimit: true });
  });

  it('flags missing, reversed and invalid Schengen stays unless excluded', () => {
    const visits = [stay('FR', null), stay('HR', '2026-02-30'), stay('BG', '2026-01-03', '2026-01-02'), stay('IE', null)];
    expect(staySummary(visits, '2026-03-01', 2)).toMatchObject({ undated: 3, earliest: null });
    expect(staySummary(visits, '2026-03-01', 2, new Set([0, 1, 2])).earliest).toBe('2026-03-01');
  });

  it('rejects bad reference dates and gives no suggestion for invalid durations', () => {
    expect(() => staySummary([], '2026-02-30', 1)).toThrow(RangeError);
    for (const n of [-1, 0, 1.5, 91, NaN]) expect(staySummary([], '2026-01-01', n).earliest).toBeNull();
  });
});
