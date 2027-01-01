import { describe, expect, it } from 'vitest';
import { searchEntries } from '@/collections/record-search';
import type { TravelJournal } from './journal-types';
import { travelEntries } from './travel-search';

const countries = [{ id: 1, country_code: 'XA', country_name: 'Exampleland', flag_url: null, created_at: '' }];
const cities = [{ id: 1, country_code: 'XA', city_name: 'Sampleton', lat: 1, lon: 2, dot_col: 0, dot_row: 0, created_at: '' }];
const row = { owner_id: 'o', created_at: '', updated_at: '', is_public: true };
const journal = (cityKey: string): TravelJournal => ({
  trips: [{ ...row, id: 't1', title: 'Spring break', start_date: '2026-04-03', end_date: null, status: 'completed', notes: 'Bring the blue tent' }],
  visits: [],
  memories: [{ ...row, id: 'm1', trip_id: null, visit_id: null, country_code: 'XA', city_key: cityKey, city_name: 'Sampleton', kind: 'note', title: 'Noodle bar', body: 'By the canal', category: '', link_url: null, photo_path: null, is_cover: false, sort_order: 0 }],
  itinerary: [{ ...row, id: 'i1', trip_id: null, kind: 'flight', title: 'AAA to BBB', start_date: '2026-04-03', end_date: null, start_time: null, end_time: null, time_zone: null, arrival_time_zone: null, origin: 'Aville', destination: 'Bville', notes: '', seat: '12A', source_key: null, source_name: null, status: 'completed' }],
});

describe('travelEntries', () => {
  const key = new URLSearchParams(travelEntries(countries, cities, undefined)[1].to.split('?')[1]).get('city')!;
  const find = (query: string) => searchEntries(travelEntries(countries, cities, journal(key)), query).flatMap((group) => group.hits);

  it('finds a country, and a city once however many records name it', () => {
    expect(find('exampleland').map((hit) => hit.to)).toEqual(['/travel?country=XA']);
    expect(find('sampleton').map((hit) => hit.key)).toEqual([`/travel:city:${key}`]);
  });

  it('finds the city a memory belongs to, and a trip by its notes', () => {
    expect(find('noodle canal')[0]).toMatchObject({ title: 'Sampleton', subtitle: 'Noodle bar' });
    expect(find('blue tent')[0]).toMatchObject({ to: '/travel?view=trips&trip=t1', subtitle: 'Bring the blue tent' });
  });

  it('opens a booking with no trip by itself, and never searches its seat', () => {
    expect(find('bville')[0].to).toBe('/travel?view=trips&item=i1');
    expect(find('12a')).toEqual([]);
  });
});
