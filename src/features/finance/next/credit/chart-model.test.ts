import { describe, expect, it } from 'vitest';
import type { CreditScoreEntry } from '@/lib/finance/types';
import { scoreChart } from './chart-model';

const on = (date: string, score: number): CreditScoreEntry => ({ id: date, date, score });

describe('scoreChart', () => {
  it('draws only the bands the scores are near, filling the height', () => {
    const { stripes } = scoreChart('experian', [on('2030-01-01', 850), on('2030-06-01', 1010)]);
    expect(stripes.map(s => s.name)).toEqual(['Fair', 'Good', 'Very Good']);
    expect(stripes[0].bottom).toBe(0);
    expect(stripes.reduce((sum, s) => sum + s.height, 0)).toBeCloseTo(100);
  });

  it('leaves room for the name of the band at each end', () => {
    // One point into Very Good, and one short of leaving Fair.
    const { stripes } = scoreChart('experian', [on('2030-01-01', 860), on('2030-06-01', 1001)]);
    expect(stripes).toHaveLength(3);
    for (const stripe of stripes) expect(stripe.height).toBeGreaterThan(15);
  });

  it('shows no sliver of a band no score is in', () => {
    // Both ends of Fair, with Needs Work a point below and Good a point above.
    const { stripes, points } = scoreChart('transunion', [on('2030-01-01', 566), on('2030-06-01', 603)]);
    expect(stripes).toEqual([{ name: 'Fair', bottom: 0, height: 100 }]);
    expect(points[0].y).toBe(0);
  });

  it('keeps every score inside the drawing, at both ends of the scale', () => {
    for (const ends of [[0, 710], [0, 0], [710, 710], [600, 601], [800, 805]]) {
      const { points } = scoreChart('transunion', [on('2030-01-01', ends[0]), on('2030-02-01', ends[1])]);
      for (const { x, y } of points) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(100);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(100);
      }
    }
  });

  it('spaces the scores by date and stops two years back', () => {
    const { points } = scoreChart('equifax', [on('2027-12-31', 400), on('2028-01-01', 500), on('2029-01-01', 510), on('2030-01-01', 520)]);
    expect(points.map(p => p.entry.date)).toEqual(['2028-01-01', '2029-01-01', '2030-01-01']);
    expect(points[1].x).toBeCloseTo(50, 0);
  });

  it('ends the top band where it ends, with a score past it left above', () => {
    const { stripes, points } = scoreChart('transunion', [on('2030-01-01', 700), on('2030-02-01', 750)]);
    const top = stripes[stripes.length - 1]!;
    expect(top.name).toBe('Excellent');
    expect(top.bottom + top.height).toBeLessThan(points[1]!.y);
  });

  it('has nothing to draw with no scores', () => {
    expect(scoreChart('experian', [])).toEqual({ stripes: [], points: [] });
  });
});
