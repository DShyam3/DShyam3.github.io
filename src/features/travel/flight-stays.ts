import { cityIdentity, cityKeyPoint, type CityIdentity, type TravelItinerary, type TravelVisit } from './journal-types';
import { haversineKm, isTransportKind, type AirportCoord, type AirportCoordsMap, type GeoPoint } from './travel-routes';
import type { VisitedCity } from './useVisitedCities';

const SAME_AREA_KM = 80;
/** Wider than one area: London's airports are up to 87 km apart. */
const HOME_KM = 100;
/** Landing late and leaving soon after midnight is a change of planes, not a night there. */
const MIN_HOURS = 6;
/** Longer than this between two flights is a move or a gap in the records, not a trip. */
const MAX_NIGHTS = 90;

export interface StaySuggestion {
  /** What a "No" is remembered under. */
  key: string;
  trip_id: string | null;
  country_code: string;
  city_name: string;
  /** Null when no saved city is near the airport, so the city is not on the map yet. */
  city_key: string | null;
  start_date: string;
  end_date: string;
  nights: number;
}

interface Flight { row: TravelItinerary; date: string; from: AirportCoord; to: AirportCoord }

const near = (a: GeoPoint, b: GeoPoint) => haversineKm(a, b) <= SAME_AREA_KM;
const nightsBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;

const atHome = (home: GeoPoint, end: GeoPoint) => haversineKm(home, end) <= HOME_KM;
const arrival = ({ row, date }: Flight) => row.end_date ?? date;

/** Changing planes: leaving where the last flight landed, the same day or within a few hours of it. */
function connects(inbound: Flight | undefined, outbound: Flight | undefined) {
  if (!inbound || !outbound || !near(inbound.to, outbound.from)) return false;
  if (outbound.date <= arrival(inbound)) return true;
  const [landed, left] = [inbound.row.end_time, outbound.row.start_time];
  // Both are that airport's own clock, so they can be compared.
  return !!landed && !!left && (Date.parse(`${outbound.date}T${left}Z`) - Date.parse(`${arrival(inbound)}T${landed}Z`)) / 3_600_000 < MIN_HOURS;
}

/** Oldest first. Flights of one day with a time missing are put end to end instead: each leaves where the last one landed. */
function inOrder(flights: Flight[]): Flight[] {
  const sorted = [...flights].sort((a, b) => a.date.localeCompare(b.date)
    || (a.row.start_time ?? '').localeCompare(b.row.start_time ?? '')
    || a.row.id.localeCompare(b.row.id));
  const ordered: Flight[] = [];
  while (sorted.length) {
    const day = sorted.filter(flight => flight.date === sorted[0].date);
    const last = ordered.at(-1);
    const next = day.every(flight => flight.row.start_time) ? day[0]
      : (last && day.find(flight => near(last.to, flight.from)))
        ?? day.find(flight => !day.some(other => other !== flight && near(other.to, flight.from))) ?? day[0];
    ordered.push(...sorted.splice(sorted.indexOf(next), 1));
  }
  return ordered;
}

/**
 * The area most flights start or end in, changes of planes aside; on a tie the one seen first, so the earliest
 * flight's origin leads.
 */
function homeArea(flights: Flight[]): GeoPoint | undefined {
  const areas: { at: GeoPoint; ends: number }[] = [];
  const ends = flights.flatMap((flight, i) => [
    ...(connects(flights[i - 1], flight) ? [] : [flight.from]),
    ...(connects(flight, flights[i + 1]) ? [] : [flight.to]),
  ]);
  for (const end of ends) {
    const area = areas.find(item => atHome(item.at, end));
    if (area) area.ends++;
    else areas.push({ at: end, ends: 1 });
  }
  return areas.sort((a, b) => b.ends - a.ends)[0]?.at;
}

function alreadyVisited(visit: TravelVisit, city: CityIdentity, at: GeoPoint, trip: string | null, arrived: string, left: string) {
  const point = cityKeyPoint(visit.city_key);
  if (visit.city_key !== city.city_key && !(visit.country_code === city.country_code && point && near(point, at))) return false;
  const from = visit.start_date ?? visit.end_date;
  const to = visit.end_date ?? visit.start_date;
  if (!from || !to) return trip !== null && visit.trip_id === trip;
  return from <= left && to >= arrived;
}

/**
 * Stays implied by completed flights, newest first: a night between landing and leaving the same area.
 * Dates are the local `YYYY-MM-DD` of each flight and are compared as text.
 */
export function staysFromFlights({ itinerary, visits, cities, airports, declined }: {
  itinerary: TravelItinerary[];
  visits: TravelVisit[];
  cities: VisitedCity[];
  airports: AirportCoordsMap;
  declined: ReadonlySet<string>;
}): StaySuggestion[] {
  const airport = (place: string | null) => (/^[A-Z]{3}$/.test(place?.trim() ?? '') ? airports.get(place!.trim()) : undefined);
  const done = itinerary.filter(row => row.status === 'completed' && isTransportKind(row.kind) && row.start_date);
  const flights = inOrder(done.flatMap((row): Flight[] => {
    const from = airport(row.origin);
    const to = airport(row.destination);
    return row.kind === 'flight' && from && to ? [{ row, date: row.start_date!, from, to }] : [];
  }));
  const home = homeArea(flights);
  // Surface journeys, and flights whose airports are unknown: either may have taken them elsewhere.
  const resolved = new Set(flights.map(flight => flight.row.id));
  const elsewhere = done.filter(row => !resolved.has(row.id));

  const stays: StaySuggestion[] = [];
  for (let i = 0; i + 1 < flights.length; i++) {
    const inbound = flights[i];
    const outbound = flights[i + 1];
    const arrived = arrival(inbound);
    const left = outbound.date;
    const at = inbound.to;
    const key = `stay:${inbound.row.id}`;
    if (left <= arrived || nightsBetween(arrived, left) > MAX_NIGHTS || declined.has(key)) continue;
    if (!near(at, outbound.from) || connects(inbound, outbound)) continue;
    if (home && [at, outbound.from].some(end => atHome(home, end))) continue;
    if (elsewhere.some(row => row.start_date! >= arrived && row.start_date! <= left)) continue;

    const saved = cities
      .filter(city => city.country_code === at.country && near(city, at))
      .sort((a, b) => haversineKm(a, at) - haversineKm(b, at))[0];
    const point = saved ?? at;
    const city = cityIdentity(saved ?? { country_code: at.country, city_name: at.city || at.code, lat: at.lat, lon: at.lon });
    const trip_id = inbound.row.trip_id ?? outbound.row.trip_id;
    if (visits.some(visit => alreadyVisited(visit, city, point, trip_id, arrived, left))) continue;

    stays.push({
      key,
      trip_id,
      country_code: city.country_code,
      city_name: city.city_name,
      city_key: saved ? city.city_key : null,
      start_date: arrived,
      end_date: left,
      nights: nightsBetween(arrived, left),
    });
  }
  return stays.reverse();
}
