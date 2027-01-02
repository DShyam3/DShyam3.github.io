import { describe, expect, it } from 'vitest';
import { staysFromFlights } from './flight-stays';
import { cityIdentity, type TravelItinerary, type TravelVisit } from './journal-types';
import { parseAirportCoords } from './travel-routes';
import type { VisitedCity } from './useVisitedCities';

const airports = parseAirportCoords([
  'LHR|51.47|-0.45|GB|London', 'LGW|51.15|-0.19|GB|London', 'LIS|38.77|-9.13|PT|Lisbon',
  'STN|51.885|0.235|GB|London, Essex', 'DOH|25.27|51.61|QA|Doha', 'SIN|1.35|103.99|SG|Singapore',
  'OPO|41.24|-8.68|PT|Porto', 'HND|35.55|139.78|JP|Tokyo', 'HNL|21.32|-157.92|US|Honolulu',
].join('\n'));

let next = 0;
const flight = (origin: string, destination: string, date: string, over: Partial<TravelItinerary> = {}) =>
  ({ id: `f${++next}`, kind: 'flight', status: 'completed', trip_id: null, origin, destination, start_date: date, end_date: null, start_time: null, ...over }) as TravelItinerary;

const lisbon: VisitedCity = { id: 1, country_code: 'PT', city_name: 'Lisboa', lat: 38.72, lon: -9.14, dot_col: 0, dot_row: 0, created_at: '' };
const visit = (over: Partial<TravelVisit> = {}) =>
  ({ ...cityIdentity(lisbon), trip_id: null, start_date: '2031-03-02', end_date: '2031-03-04', status: 'confirmed', ...over }) as TravelVisit;

const stays = (itinerary: TravelItinerary[], over: { visits?: TravelVisit[]; cities?: VisitedCity[]; declined?: string[] } = {}) =>
  staysFromFlights({ itinerary, airports, visits: over.visits ?? [], cities: over.cities ?? [lisbon], declined: new Set(over.declined) });

const out = (over: Partial<TravelItinerary> = {}) => flight('LHR', 'LIS', '2031-03-01', over);
const back = (over: Partial<TravelItinerary> = {}) => flight('LIS', 'LHR', '2031-03-04', over);

describe('staysFromFlights', () => {
  it('suggests the nights between landing and leaving, in the saved city', () => {
    const first = out();
    expect(stays([back({ trip_id: 'spring' }), first])).toEqual([{
      key: `stay:${first.id}`, trip_id: 'spring', country_code: 'PT', city_name: 'Lisboa',
      city_key: cityIdentity(lisbon).city_key, start_date: '2031-03-01', end_date: '2031-03-04', nights: 3,
    }]);
    expect(stays([out({ trip_id: 'one' }), back({ trip_id: 'two' })])[0].trip_id).toBe('one');
  });

  it('takes the nearest saved city, and marks one that is not on the map', () => {
    const farther = { ...lisbon, id: 2, city_name: 'Sintra', lat: 38.8, lon: -9.39 };
    expect(stays([out(), back()], { cities: [farther, lisbon] })[0].city_name).toBe('Lisboa');
    expect(stays([out(), back()], { cities: [{ ...lisbon, country_code: 'ES' }] })[0])
      .toMatchObject({ city_name: 'Lisbon', country_code: 'PT', city_key: null });
  });

  it('counts from the landing date of an overnight flight', () => {
    expect(stays([out({ end_date: '2031-03-02' }), back()])[0]).toMatchObject({ start_date: '2031-03-02', nights: 2 });
  });

  it('keeps the local arrival date over the date line', () => {
    const over = [
      flight('LHR', 'HND', '2031-04-01'), flight('HND', 'HNL', '2031-04-05', { end_date: '2031-04-04' }),
      flight('HNL', 'LHR', '2031-04-08'),
    ];
    expect(stays(over, { cities: [] }).map(stay => [stay.city_name, stay.start_date, stay.nights]))
      .toEqual([['Honolulu', '2031-04-04', 4], ['Tokyo', '2031-04-01', 4]]);
  });

  it('needs a night, so a connection is nothing', () => {
    expect(stays([out(), flight('LIS', 'LHR', '2031-03-01', { start_time: '23:00' })])).toEqual([]);
  });

  it('matches two airports of one city, and nothing further apart', () => {
    // Out through LHR and home through LGW is one London, so Lisbon stands and home is not suggested.
    expect(stays([out(), flight('LIS', 'LGW', '2031-03-04'), flight('LHR', 'LIS', '2031-03-20')]).map(stay => stay.start_date)).toEqual(['2031-03-01']);
    expect(stays([out(), flight('OPO', 'LHR', '2031-03-04')])).toEqual([]);
  });

  it('says nothing when another journey could have moved them', () => {
    for (const date of ['2031-03-01', '2031-03-04']) {
      expect(stays([out(), back(), flight('Lisbon', 'Porto', date, { kind: 'train' })])).toEqual([]);
    }
    expect(stays([out(), back(), flight('LIS', 'Faro', '2031-03-02')])).toEqual([]);
    expect(stays([out(), back(), flight('a', 'b', '2031-03-05', { kind: 'bus' })])).toHaveLength(1);
    expect(stays([out(), back(), flight('a', 'b', '2031-03-02', { kind: 'drive', status: 'planned' })])).toHaveLength(1);
    expect(stays([out(), back(), flight('a', 'b', '2031-03-02', { kind: 'stay' })])).toHaveLength(1);
  });

  it('uses only completed, dated flights between known airports', () => {
    expect(stays([out({ status: 'planned' }), back()])).toEqual([]);
    expect(stays([out(), back({ start_date: null })])).toEqual([]);
    expect(stays([out(), back({ kind: 'train' })])).toEqual([]);
    expect(stays([flight('LHR', 'ZZZ', '2031-03-01'), back()])).toEqual([]);
    expect(stays([flight('LHR', 'lis', '2031-03-01'), back()])).toEqual([]);
  });

  it('calls the earliest departure home when two areas are level', () => {
    // London and Lisbon have two ends each.
    expect(stays([out(), back()]).map(stay => stay.city_name)).toEqual(['Lisboa']);
    expect(stays([flight('LIS', 'LHR', '2031-03-01'), flight('LHR', 'LIS', '2031-03-04')], { cities: [] }).map(stay => stay.city_name)).toEqual(['London']);
  });

  it('never takes the place they change planes for home', () => {
    const trip = (away: string, home: string) => [
      flight('LHR', 'DOH', away, { start_time: '08:00' }), flight('DOH', 'SIN', away, { start_time: '20:00', end_date: away }),
      flight('SIN', 'DOH', home, { start_time: '08:00' }), flight('DOH', 'LHR', home, { start_time: '20:00' }),
    ];
    expect(stays([...trip('2031-01-01', '2031-01-10'), ...trip('2031-02-20', '2031-02-25')]).map(stay => [stay.city_name, stay.start_date]))
      .toEqual([['Singapore', '2031-02-20'], ['Singapore', '2031-01-01']]);
  });

  it('puts a day of flights without times in the order they join up', () => {
    const day = (date: string, legs: [string, string][]) => legs.map(([from, to]) => flight(from, to, date));
    expect(stays([...day('2031-01-01', [['DOH', 'SIN'], ['LHR', 'DOH']]), ...day('2031-01-10', [['DOH', 'LHR'], ['SIN', 'DOH']])])
      .map(stay => [stay.city_name, stay.nights])).toEqual([['Singapore', 9]]);
  });

  it('does not count a few hours over midnight as a night', () => {
    const over = (left: string) => [
      out({ start_date: '2030-12-01' }), back({ start_date: '2030-12-01' }), flight('LHR', 'DOH', '2031-01-01', { end_date: '2031-01-01', end_time: '23:30' }), flight('DOH', 'SIN', '2031-01-02', { start_time: left }),
    ];
    expect(stays(over('02:00'))).toEqual([]);
    expect(stays(over('09:00'))).toHaveLength(1);
  });

  it('knows home from any of its airports', () => {
    expect(stays([flight('LGW', 'LIS', '2031-03-01'), flight('LIS', 'STN', '2031-03-04'), flight('STN', 'OPO', '2031-03-19')]).map(stay => stay.city_name)).toEqual(['Lisboa']);
  });

  it('leaves out a stay too long to be a trip', () => {
    expect(stays([out(), flight('LIS', 'LHR', '2031-05-30')])[0].nights).toBe(90);
    expect(stays([out(), flight('LIS', 'LHR', '2031-05-31')])).toEqual([]);
  });

  it('skips what is already a visit or was declined', () => {
    const skipped = (over: Partial<TravelVisit>, trip_id: string | null = null) => stays([out({ trip_id }), back()], { visits: [visit(over)] }).length === 0;
    expect(skipped({ status: 'planned' })).toBe(true);
    expect(skipped({ city_key: 'PT:38.8000,-9.2000' })).toBe(true);
    expect(skipped({ city_key: 'PT:41.1500,-8.6100' })).toBe(false);
    expect(skipped({ start_date: '2031-02-01', end_date: '2031-02-03' })).toBe(false);
    expect(skipped({ start_date: '2031-03-04', end_date: null })).toBe(true);
    expect(skipped({ start_date: null, end_date: '2031-03-09' })).toBe(false);
    expect(skipped({ start_date: null, end_date: null, trip_id: 'spring' }, 'spring')).toBe(true);
    expect(skipped({ start_date: null, end_date: null })).toBe(false);
    const first = out();
    expect(stays([first, back()], { declined: [`stay:${first.id}`] })).toEqual([]);
  });
});
