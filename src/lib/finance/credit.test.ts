import { describe, expect, it } from 'vitest';
import { BUREAU_BANDS, getBandForScore } from './credit';

describe('BUREAU_BANDS', () => {
  it('covers each bureau’s range without gaps', () => {
    for (const bands of Object.values(BUREAU_BANDS)) {
      bands.forEach((band, i) => {
        if (i > 0) expect(band.min).toBe(bands[i - 1].max + 1);
      });
    }
  });

  it('has four bands for TransUnion, not five', () => {
    expect(BUREAU_BANDS.transunion).toHaveLength(4);
  });
});

describe('getBandForScore', () => {
  it('finds the band a score sits in', () => {
    expect(getBandForScore('experian', 900)?.name).toBe('Good');
    expect(getBandForScore('transunion', 610)?.name).toBe('Good');
    expect(getBandForScore('equifax', 800)?.name).toBe('Soaring High');
  });

  it('includes both boundaries', () => {
    expect(getBandForScore('experian', 861)?.name).toBe('Good');
    expect(getBandForScore('experian', 1000)?.name).toBe('Good');
  });

  it('returns null outside every band', () => {
    expect(getBandForScore('experian', 2000)).toBeNull();
  });
});
