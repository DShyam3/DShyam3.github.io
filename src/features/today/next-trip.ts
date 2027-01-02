import { leadTrip } from '@/features/travel/lead-trip';
import { tripHeroLine } from '@/features/travel/trip-hero';
import type { TravelJournal } from '@/features/travel/journal-types';
import { toISODate } from '@/lib/finance/dates';
import { formatDayMonth } from '@/lib/format-date';

/** The trip now on or coming next, and its next booking. Null when nothing is planned: a past trip is not news. */
export function nextTrip(journal: TravelJournal, now: Date) {
  const today = toISODate(now);
  const lead = leadTrip(journal.trips, today);
  if (!lead || lead.label === 'Last trip') return null;
  const { trip, label } = lead;
  // shortcut: the clock of the device, not of the booking's own time zone; upgrade if a trip ever shows the wrong one.
  const time = [now.getHours(), now.getMinutes()].map((part) => String(part).padStart(2, '0')).join(':');
  const [booking] = journal.itinerary
    .filter((item) => item.trip_id === trip.id && item.status === 'planned' && item.start_date && item.start_date >= today
      && !(item.start_date === today && item.start_time && item.start_time < time))
    .sort((a, b) => a.start_date!.localeCompare(b.start_date!) || (a.start_time ?? '').localeCompare(b.start_time ?? ''));
  return {
    label,
    title: trip.title,
    line: tripHeroLine(trip, journal.visits, now),
    to: `/travel?${new URLSearchParams({ view: 'trips', trip: trip.id })}`,
    booking: booking ? { title: booking.title, when: [formatDayMonth(booking.start_date), booking.start_time?.slice(0, 5)].filter(Boolean).join(', ') } : null,
  };
}
