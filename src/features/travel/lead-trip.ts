import type { TravelTrip } from './journal-types';

type Dated = Pick<TravelTrip, 'start_date' | 'end_date' | 'status'>;
export type Lead<T> = { trip: T; label: 'Current trip' | 'Next trip' | 'Last trip' };

// The later of the two: a flight over the date line can land the day before it leaves.
const lastDay = (trip: Dated) => [trip.start_date ?? '', trip.end_date ?? ''].sort()[1] ?? '';

/** The trip the list opens on: the soonest planned one not yet over, else an undated plan, else the latest. */
export function leadTrip<T extends Dated>(trips: T[], today: string): Lead<T> | null {
  const live = trips.filter(trip => trip.status !== 'cancelled');
  const first = (trip: Dated) => trip.start_date || lastDay(trip) || '9999';
  const [next] = live.filter(trip => trip.status === 'planned' && (!lastDay(trip) || lastDay(trip) >= today))
    .sort((a, b) => first(a).localeCompare(first(b)));
  if (next) return { trip: next, label: next.start_date && next.start_date <= today ? 'Current trip' : 'Next trip' };
  const [last] = [...live].sort((a, b) => lastDay(b).localeCompare(lastDay(a)));
  return last ? { trip: last, label: 'Last trip' } : null;
}
