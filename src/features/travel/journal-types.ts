import { safeHref } from '@/lib/safe-url';

export const MIN_SORT_ORDER = 0;
export const MAX_SORT_ORDER = 1_000_000;

/** An https link or a page path. Never looser than the travel_memories.link_url check in 31_travel_journal.sql. */
export const isMemoryLink = (link: string): boolean =>
  link.length <= 2048 && !/[\s\\\p{Cc}]/u.test(link)
  && (/^\/[^/]/.test(link) || (/^https:\/\/[^/]/.test(link) && safeHref(link) !== undefined));

export interface JournalRow {
  id: string;
  owner_id: string;
  created_at: string;
  updated_at: string;
  is_public: boolean;
}

export interface TravelTrip extends JournalRow {
  title: string;
  start_date: string | null;
  end_date: string | null;
  status: 'planned' | 'completed' | 'cancelled';
  notes: string;
}

export interface CityIdentity {
  country_code: string;
  city_key: string;
  city_name: string;
}

export interface TravelVisit extends JournalRow, CityIdentity {
  trip_id: string | null;
  start_date: string | null;
  end_date: string | null;
  status: 'confirmed' | 'planned' | 'transit';
  notes: string;
}

export interface TravelMemory extends JournalRow, CityIdentity {
  trip_id: string | null;
  visit_id: string | null;
  kind: 'note' | 'favourite' | 'photo';
  title: string;
  body: string;
  category: string;
  link_url: string | null;
  photo_path: string | null;
  is_cover: boolean;
  sort_order: number;
}

export type TravelTransportKind = 'flight' | 'train' | 'ferry' | 'bus' | 'drive';
export type TravelItineraryKind = TravelTransportKind | 'stay' | 'activity';

export interface TravelItinerary extends JournalRow {
  trip_id: string | null;
  kind: TravelItineraryKind;
  title: string;
  start_date: string | null;
  end_date: string | null;
  start_time: string | null;
  end_time: string | null;
  time_zone: string | null;
  arrival_time_zone: string | null;
  origin: string | null;
  destination: string | null;
  carrier?: string | null;
  service_number?: string | null;
  vehicle_type?: string | null;
  cabin?: string | null;
  seat?: string | null;
  duration_minutes?: number | null;
  delay_minutes?: number | null;
  distance_km?: number | null;
  origin_lat?: number | null;
  origin_lon?: number | null;
  dest_lat?: number | null;
  dest_lon?: number | null;
  /** Optional simplified [lat, lon] waypoints from KML / GPX / FR24 CSV track exports. */
  track_points?: [number, number][] | null;
  notes: string;
  source_key: string | null;
  source_name: string | null;
  status: 'planned' | 'completed' | 'cancelled';
}

export interface TravelJournal {
  trips: TravelTrip[];
  visits: TravelVisit[];
  memories: TravelMemory[];
  itinerary: TravelItinerary[];
}

export type JournalTable = 'trips' | 'visits' | 'memories' | 'itinerary';
export interface JournalRows {
  trips: TravelTrip;
  visits: TravelVisit;
  memories: TravelMemory;
  itinerary: TravelItinerary;
}
export type JournalDraft<T extends JournalRow> = Omit<T, 'id' | 'owner_id' | 'created_at' | 'updated_at'>;
export const EMPTY_JOURNAL: TravelJournal = { trips: [], visits: [], memories: [], itinerary: [] };

/** Coordinates disambiguate cities sharing a name; no public legacy ID becomes a foreign key. */
export function cityIdentity(city: { country_code: string; city_name: string; lat: number; lon: number }): CityIdentity {
  return { country_code: city.country_code, city_name: city.city_name, city_key: `${city.country_code}:${city.lat.toFixed(4)},${city.lon.toFixed(4)}` };
}

/** The coordinates `cityIdentity` wrote into a key; null for a key of any other shape. */
export function cityKeyPoint(cityKey: string): { lat: number; lon: number } | null {
  const match = /^[^:]+:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(cityKey);
  if (!match) return null;
  const lat = Number(match[1]);
  const lon = Number(match[2]);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}
