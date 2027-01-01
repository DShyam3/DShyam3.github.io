import { describe, expect, it } from 'vitest';
import { travelDays } from './travel-days';

const trip = (start_date: string | null, end_date: string | null, status = 'completed') =>
  ({ start_date, end_date, status });

describe('travelDays', () => {
  it('keeps lifetime figures unknown without a birthday', () => {
    expect(travelDays([], '2026-04-01')).toEqual({
      away: 0, thisYear: 0, undated: 0, daysAlive: null, lifetimeAway: null, percentAway: null,
    });
  });

  it('counts a single day trip even when born today', () => {
    expect(travelDays([trip('2026-01-01', '2026-01-01')], '2026-01-01', '2026-01-01')).toEqual({
      away: 1, thisYear: 1, undated: 0, daysAlive: 0, lifetimeAway: 1, percentAway: 100,
    });
  });

  it('counts overlapping, nested and shared dates once across New Year without reordering trips', () => {
    const trips = Object.freeze([
      trip('2026-01-03', '2026-01-04'), trip('2025-12-30', '2026-01-03'),
      trip('2026-01-01', '2026-01-02'), trip('2026-01-03', '2026-01-04'),
      trip('2026-01-06', '2026-01-08'),
    ]);
    expect(travelDays(trips, '2026-01-07')).toMatchObject({ away: 8, thisYear: 6, undated: 0 });
  });

  it('excludes future, planned and cancelled trips and flags only incomplete or invalid completed ranges', () => {
    expect(travelDays([
      trip('2026-01-02', '2026-01-03'), trip('2025-12-05', '2025-12-06', 'planned'),
      trip(null, null, 'cancelled'), trip('2025-12-01', null), trip(null, '2025-12-01'),
      trip('2025-02-29', '2025-03-02'), trip('2025-11-10', '2025-11-09'),
    ], '2026-01-01')).toMatchObject({ away: 0, thisYear: 0, undated: 4 });
  });

  it('clips the lifetime window at a leap birthday and includes both endpoints in the percentage', () => {
    expect(travelDays([trip('2024-02-27', '2024-03-01')], '2024-03-03', '2024-02-29')).toEqual({
      away: 4, thisYear: 4, undated: 0, daysAlive: 3, lifetimeAway: 2, percentAway: 50,
    });
  });

  it('counts calendar days across UK clock changes and negative epoch days', () => {
    expect(travelDays([
      trip('1969-12-31', '1970-01-01'), trip('2026-03-28', '2026-03-30'), trip('2026-10-24', '2026-10-26'),
    ], '2026-10-31')).toMatchObject({ away: 8, thisYear: 6 });
  });

  it.each(['2025-02-29', '2027-01-01', '2025-01-01T00:00:00Z'])('rejects invalid or future birthday %s', birth => {
    expect(travelDays([], '2026-01-01', birth)).toMatchObject({
      daysAlive: null, lifetimeAway: null, percentAway: null,
    });
  });

  it('refuses a malformed reference day', () => {
    expect(() => travelDays([], '2026-02-30')).toThrow(RangeError);
  });
});
