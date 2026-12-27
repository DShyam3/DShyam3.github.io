import type { TravelItinerary, TravelTrip } from './journal-types';

export type Question = { table: 'trips'; row: TravelTrip } | { table: 'itinerary'; row: TravelItinerary };

/**
 * Planned trips and itinerary items that are over, most recent first, a trip followed by its own items.
 * `today` and the rows' dates are plain `YYYY-MM-DD` calendar dates, compared as text.
 */
export function questionsToAsk(trips: TravelTrip[], itinerary: TravelItinerary[], today: string): Question[] {
  // The later of the two: a flight over the date line can land the day before it leaves.
  const lastDay = (row: TravelTrip | TravelItinerary) => [row.start_date ?? '', row.end_date ?? ''].sort()[1] ?? '';
  const over = (row: TravelTrip | TravelItinerary) => row.status === 'planned' && lastDay(row) !== '' && lastDay(row) < today;
  const asked: Question[] = [
    ...trips.filter(over).map(row => ({ table: 'trips' as const, row })),
    ...itinerary.filter(over).map(row => ({ table: 'itinerary' as const, row })),
  ];
  const askedTrips = new Map(trips.filter(over).map(trip => [trip.id, trip]));
  // An item of a trip that is asked about takes the trip's place in the queue.
  const lead = (question: Question) => (question.table === 'itinerary' && askedTrips.get(question.row.trip_id ?? '')) || question.row;
  return asked.sort((a, b) => lastDay(lead(b)).localeCompare(lastDay(lead(a)))
    || lead(a).id.localeCompare(lead(b).id)
    || Number(a.table !== 'trips') - Number(b.table !== 'trips')
    || lastDay(b.row).localeCompare(lastDay(a.row))
    || (('start_time' in b.row && b.row.start_time) || '').localeCompare(('start_time' in a.row && a.row.start_time) || ''));
}
