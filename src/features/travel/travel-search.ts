import type { SearchEntry } from '@/collections/record-search';
import { cityIdentity, type CityIdentity, type TravelJournal } from './journal-types';
import type { VisitedCity } from './useVisitedCities';
import type { VisitedCountry } from './useVisitedCountries';

// One formatter for a thousand bookings: making one each time is most of the work.
const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const when = (date: string | null) => (date && !Number.isNaN(Date.parse(date)) ? DAY.format(new Date(date)) : null);
const line = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(' · ');
export const KIND = { flight: 'Flight', train: 'Train', ferry: 'Ferry', bus: 'Bus', drive: 'Drive', stay: 'Stay', activity: 'Activity' } as const;

/**
 * Countries, cities, trips and bookings for the site search. A visit's or a memory's words find the city
 * they belong to. The journal is the one the reader may see: a visitor's holds published records only.
 */
export function travelEntries(
  countries: VisitedCountry[] | undefined,
  cities: VisitedCity[] | undefined,
  journal: TravelJournal | undefined,
): SearchEntry[] {
  const countryName = new Map((countries ?? []).map((country) => [country.country_code, country.country_name]));
  const places = new Map<string, { city: CityIdentity; texts: string[] }>();
  const place = (city: CityIdentity, ...texts: string[]) => {
    const known = places.get(city.city_key) ?? { city, texts: [city.city_name] };
    known.texts.push(...texts);
    places.set(city.city_key, known);
  };
  for (const city of cities ?? []) place(cityIdentity(city));
  for (const visit of journal?.visits ?? []) place(visit, visit.notes);
  for (const memory of journal?.memories ?? []) place(memory, memory.title, memory.body, memory.category);

  return [
    ...(countries ?? []).map((country) => ({
      key: `/travel:country:${country.country_code}`, title: country.country_name, subtitle: 'Country', app: 'Travel',
      to: `/travel?country=${country.country_code}`, texts: [country.country_name],
    })),
    ...[...places.values()].map(({ city, texts }) => ({
      key: `/travel:city:${city.city_key}`, title: city.city_name, subtitle: line('City', countryName.get(city.country_code)), app: 'Travel',
      to: `/travel?${new URLSearchParams({ country: city.country_code, city: city.city_key })}`, texts,
    })),
    ...(journal?.trips ?? []).map((trip) => ({
      key: `/travel:trip:${trip.id}`, title: trip.title, subtitle: line('Trip', when(trip.start_date)), app: 'Travel',
      to: `/travel?${new URLSearchParams({ view: 'trips', trip: trip.id })}`, texts: [trip.title, trip.notes],
    })),
    ...(journal?.itinerary ?? []).map((item) => ({
      key: `/travel:item:${item.id}`, title: item.title, subtitle: line(KIND[item.kind], when(item.start_date)), app: 'Travel',
      to: `/travel?${new URLSearchParams({ view: 'trips', ...(item.trip_id ? { trip: item.trip_id } : {}), item: item.id })}`,
      texts: [item.title, item.origin, item.destination, item.carrier, item.service_number, item.notes].map((text) => text ?? ''),
    })),
  ];
}
