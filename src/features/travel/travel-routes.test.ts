import { describe, expect, it } from 'vitest';
import type { TravelItinerary } from './journal-types';
import {
  aggregateRoutes,
  availableModes,
  availablePeriods,
  filterTransportItems,
  greatCirclePoints,
  haversineKm,
  isRecordedTrack,
  parseAirportCoords,
  resolveLeg,
  splitAntimeridian,
} from './travel-routes';

const SAMPLE_PACKED = [
  'LHR|51.47|-0.45|GB|London',
  'JFK|40.64|-73.78|US|New York',
  'HND|35.55|139.78|JP|Tokyo',
  'SFO|37.62|-122.38|US|San Francisco',
  'SYD|-33.95|151.18|AU|Sydney',
].join('\n');

const airports = parseAirportCoords(SAMPLE_PACKED);

it('accepts complete tracks within the stored coordinate and waypoint limits', () => {
  expect(isRecordedTrack([[-90, -180], [90, 180]])).toBe(true);
  expect(isRecordedTrack(Array(500).fill([0, 0]))).toBe(true);
  expect(isRecordedTrack(Array(501).fill([0, 0]))).toBe(false);
  expect(isRecordedTrack([[0, 0]])).toBe(false);
  expect(isRecordedTrack(null)).toBe(false);
});

function makeFlight(overrides: Partial<TravelItinerary> = {}): TravelItinerary {
  return {
    id: overrides.id ?? 'f1',
    owner_id: 'owner',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    is_public: true,
    trip_id: null,
    kind: 'flight',
    title: 'BA 117 LHR → JFK',
    start_date: '2026-05-10',
    end_date: '2026-05-10',
    start_time: '08:25',
    end_time: '11:20',
    time_zone: null,
    arrival_time_zone: null,
    origin: 'LHR',
    destination: 'JFK',
    notes: '',
    source_key: null,
    source_name: null,
    status: 'completed',
    ...overrides,
  };
}

describe('travel-routes', () => {
  it('parses packed airport coordinates', () => {
    expect(airports.size).toBe(5);
    expect(airports.get('LHR')).toEqual({
      code: 'LHR',
      lat: 51.47,
      lon: -0.45,
      country: 'GB',
      city: 'London',
    });
  });

  it('computes accurate great-circle distance for LHR-JFK', () => {
    const km = haversineKm(airports.get('LHR')!, airports.get('JFK')!);
    expect(km).toBeGreaterThan(5500);
    expect(km).toBeLessThan(5600);
  });

  it('splits trans-Pacific great circles cleanly at the antimeridian', () => {
    const pts = greatCirclePoints(airports.get('SFO')!, airports.get('HND')!, 40);
    const chunks = splitAntimeridian(pts);
    expect(chunks.length).toBe(2);
    for (const chunk of chunks) {
      for (let i = 1; i < chunk.length; i++) {
        expect(Math.abs(chunk[i].lon - chunk[i - 1].lon)).toBeLessThanOrEqual(180);
      }
    }
  });

  it('resolves flights and keeps ferries with stored coordinates available without the airport table', () => {
    const flight = resolveLeg(makeFlight(), airports);
    expect(flight).not.toBeNull();
    expect(flight!.distanceKm).toBeGreaterThan(5500);
    expect(flight!.durationEstimated).toBe(true);
    expect(flight!.durationMinutes).toBeGreaterThan(400);

    const ferry = resolveLeg(
      makeFlight({
        id: 'ferry-1',
        kind: 'ferry',
        origin: 'Dover',
        destination: 'Calais',
        origin_lat: 51.13,
        origin_lon: 1.32,
        dest_lat: 50.96,
        dest_lon: 1.85,
        duration_minutes: 90,
      }),
      null,
    );
    expect(ferry).not.toBeNull();
    expect(ferry!.kind).toBe('ferry');
    expect(ferry!.durationEstimated).toBe(false);
    expect(ferry!.durationMinutes).toBe(90);
    expect(ferry!.distanceKm).toBeGreaterThan(35);
    expect(ferry!.distanceKm).toBeLessThan(50);
  });

  it('aggregates round-trip legs into a single route with combined count and tracks periods/modes', () => {
    const items = [
      makeFlight({ id: '1', origin: 'LHR', destination: 'JFK', start_date: '2026-05-10' }),
      makeFlight({ id: '2', origin: 'JFK', destination: 'LHR', start_date: '2026-05-18' }),
      makeFlight({ id: '3', origin: 'LHR', destination: 'HND', start_date: '2019-11-02' }),
      makeFlight({ id: '4', trip_id: 'next', origin: 'LHR', destination: 'SYD', status: 'planned', start_date: '2026-12-20' }),
      makeFlight({ id: '5', trip_id: 'next', origin: 'LHR', destination: 'JFK', status: 'cancelled', start_date: '2026-01-01' }),
    ];

    expect(availablePeriods(items)).toEqual({ years: [2026, 2019], decades: [2020, 2010] });
    expect(availableModes(items)).toEqual(['flight']);

    expect(filterTransportItems(items, { tripId: 'next', includePlanned: true }).map(i => i.id)).toEqual(['4']);
    const filtered2026 = filterTransportItems(items, { period: { kind: 'year', year: 2026 } });
    expect(filtered2026.map(i => i.id)).toEqual(['1', '2']);

    const legs = filtered2026.map(i => resolveLeg(i, airports)).filter(Boolean);
    const { routes, stops } = aggregateRoutes(legs as NonNullable<ReturnType<typeof resolveLeg>>[]);
    expect(routes).toHaveLength(1);
    expect(routes[0].count).toBe(2);
    expect(stops).toHaveLength(2);
  });
});
