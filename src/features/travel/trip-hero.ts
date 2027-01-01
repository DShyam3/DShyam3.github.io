import { toISODate } from '@/lib/finance/dates';
import { formatDayMonth } from '@/lib/format-date';
import type { TravelMemory, TravelTrip, TravelVisit } from './journal-types';

/** A cover linked to the trip, else its first photo. Only rows this reader was given can be chosen. */
export function tripHeroPhoto(memories: TravelMemory[], tripId: string): string | null {
  const [first] = memories.filter(memory => memory.trip_id === tripId && memory.photo_path)
    .sort((a, b) => Number(b.is_cover) - Number(a.is_cover) || a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at));
  return first?.photo_path ?? null;
}

const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** Dates, then the countdown or day of the trip when true, else its places. */
export function tripHeroLine(trip: TravelTrip, visits: TravelVisit[], now = new Date()): string {
  const { start_date: start, end_date: end } = trip;
  const today = toISODate(now);
  let when = '';
  if (start && trip.status !== 'cancelled') {
    if (start > today) {
      const until = days(today, start);
      when = until === 1 ? 'tomorrow' : `in ${until} days`;
    } else if (end && today <= end) when = `Day ${days(start, today) + 1} of ${days(start, end) + 1}`;
  }
  const cities = [...new Set(visits.filter(visit => visit.trip_id === trip.id && visit.status !== 'transit').map(visit => visit.city_name))];
  const place = cities.length > 2 ? `${cities.slice(0, 2).join(', ')} +${cities.length - 2}` : cities.join(', ');
  const from = formatDayMonth(start, { withYear: true }) || 'Dates not recorded';
  const dates = end && end !== start ? `${from} – ${formatDayMonth(end, { withYear: true })}` : from;
  return [dates, when || place].filter(Boolean).join(' · ');
}
