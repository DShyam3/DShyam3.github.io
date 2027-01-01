import { describe, expect, it } from 'vitest';
import { leadTrip } from './lead-trip';

const trip = (id: string, start_date: string | null, status = 'planned', end_date: string | null = null) =>
  ({ id, start_date, end_date, status: status as 'planned' });
const lead = (...trips: ReturnType<typeof trip>[]) => {
  const found = leadTrip(trips, '2030-06-15');
  return found && `${found.trip.id} ${found.label}`;
};

describe('leadTrip', () => {
  it('takes the soonest planned trip, or the one under way', () => {
    const later = trip('later', '2030-09-01');
    expect(lead(later, trip('soon', '2030-07-01'), trip('past', '2030-01-01', 'completed'))).toBe('soon Next trip');
    expect(lead(later, trip('now', '2030-06-10', 'planned', '2030-06-20'))).toBe('now Current trip');
  });
  it('puts an undated plan after a dated one and before the past', () => {
    const someday = trip('someday', null);
    expect(lead(someday, trip('soon', '2030-07-01'))).toBe('soon Next trip');
    expect(lead(someday, trip('past', '2030-01-01', 'completed'))).toBe('someday Next trip');
  });
  it('falls back to the latest trip, never a cancelled one', () => {
    expect(lead(trip('old', '2028-01-01', 'completed'), trip('recent', '2030-02-01'), trip('off', '2030-08-01', 'cancelled'))).toBe('recent Last trip');
    expect(lead(trip('off', '2030-08-01', 'cancelled'))).toBeNull();
    expect(lead()).toBeNull();
  });
});
