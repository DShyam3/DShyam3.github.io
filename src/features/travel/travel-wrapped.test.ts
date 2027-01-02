import { describe, expect, it } from 'vitest';
import type { TravelItinerary } from './journal-types';
import { parseAirportCoords } from './travel-routes';
import { buildTravelWrapped } from './travel-wrapped';

const airports = parseAirportCoords([
  'LHR|51.47|-0.45|GB|London',
  'JFK|40.64|-73.78|US|New York',
  'HND|35.55|139.78|JP|Tokyo',
  'CDG|49.01|2.55|FR|Paris',
].join('\n'));

function makeLeg(overrides: Partial<TravelItinerary> = {}): TravelItinerary {
  return {
    id: overrides.id ?? 'leg-1',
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
    carrier: 'British Airways',
    vehicle_type: 'Airbus A350-1000',
    cabin: 'Economy',
    duration_minutes: 455,
    delay_minutes: 5,
    notes: '',
    source_key: null,
    source_name: null,
    status: 'completed',
    ...overrides,
  };
}

describe('travel-wrapped', () => {
  it('computes Year Wrapped metrics, new airports unlocked, rhythm, and delays', () => {
    const items = [
      // Prior year flight establishes LHR and CDG
      makeLeg({ id: 'old', origin: 'LHR', destination: 'CDG', start_date: '2025-03-01', duration_minutes: 75, delay_minutes: 0 }),
      // 2026 flights unlock JFK and HND
      makeLeg({ id: 'y1', origin: 'LHR', destination: 'JFK', start_date: '2026-05-10', duration_minutes: 455, delay_minutes: 5 }),
      makeLeg({ id: 'y2', origin: 'JFK', destination: 'LHR', start_date: '2026-05-18', duration_minutes: 420, delay_minutes: 32 }),
      makeLeg({ id: 'y3', origin: 'LHR', destination: 'HND', start_date: '2026-10-02', carrier: 'Japan Airlines', vehicle_type: 'Boeing 787-9', duration_minutes: 780, delay_minutes: 0 }),
    ];

    const wrapped = buildTravelWrapped(items, airports, { period: { kind: 'year', year: 2026 } });

    expect(wrapped.totalLegs).toBe(3);
    expect(wrapped.uniqueStops).toBe(3);
    expect(wrapped.countries).toHaveLength(3);
    expect(wrapped.newStopsUnlocked.map(s => s.code).sort()).toEqual(['HND', 'JFK']);
    expect(wrapped.newCountriesUnlocked).toEqual(['JP', 'US']);
    expect(wrapped.totalDurationMinutes).toBe(455 + 420 + 780);
    expect(wrapped.hasEstimatedDuration).toBe(false);
    expect(wrapped.longestLeg?.destination.code).toBe('HND');
    expect(wrapped.shortestLeg?.distanceKm).toBeLessThan(wrapped.longestLeg!.distanceKm);
    expect(wrapped.peakBucket?.label).toBe('May');
    expect(wrapped.peakBucket?.count).toBe(2);
    expect(wrapped.topCarriers[0]).toEqual({ label: 'British Airways', count: 2 });
    expect(wrapped.delays).not.toBeNull();
    expect(wrapped.delays!.onTimeCount).toBe(2);
    expect(wrapped.delays!.delayedCount).toBe(1);
    expect(wrapped.delays!.worstDelay?.minutes).toBe(32);
  });

  it('handles empty data and decade rollups cleanly', () => {
    const empty = buildTravelWrapped([], airports, { period: { kind: 'all' } });
    expect(empty.totalLegs).toBe(0);
    expect(empty.totalDistanceKm).toBe(0);
    expect(empty.delays).toBeNull();
    expect(empty.peakBucket).toBeNull();

    const items = [
      makeLeg({ id: 'a', start_date: '2019-06-01' }),
      makeLeg({ id: 'b', start_date: '2022-04-01' }),
      makeLeg({ id: 'c', start_date: '2026-08-01' }),
    ];
    const decade2020s = buildTravelWrapped(items, airports, { period: { kind: 'decade', decade: 2020 } });
    expect(decade2020s.totalLegs).toBe(2);
    expect(decade2020s.rhythm.map(b => b.label)).toEqual(['2022', '2026']);
  });
});

describe('passport comparisons', () => {
  const period = { kind: 'year', year: 2026 } as const;
  const prior = makeLeg({ id: 'past', kind: 'train', start_date: '2025-03-03', distance_km: 120 });
  const current = makeLeg({ id: 'new', kind: 'train', distance_km: 145 });
  it('compares the same mode across consecutive years, counting unique stops only', () => {
    const items = [prior, current, makeLeg({ id: 'extra', kind: 'train', destination: 'CDG', distance_km: 50 }),
      makeLeg({ id: 'plane' }), makeLeg({ ...prior, id: 'plan', status: 'planned' })];
    expect(buildTravelWrapped(items, airports, { period, mode: 'train' }).comparison)
      .toEqual({ year: 2025, stopDelta: 1, distanceDeltaKm: 75 });
    expect(buildTravelWrapped(items, airports, { period, mode: 'flight' }).comparison).toBeNull();
    expect(buildTravelWrapped(items, airports, { period: { kind: 'all' } }).comparison).toBeNull();
  });
  it('uses recorded distances without inventing stops or comparing incomplete distances', () => {
    const unknown = { ...prior, destination: null };
    expect(buildTravelWrapped([unknown, current], airports, { period }).comparison)
      .toEqual({ year: 2025, stopDelta: null, distanceDeltaKm: 25 });
    expect(buildTravelWrapped([unknown, { ...current, origin: null, distance_km: null }], airports, { period }).comparison)
      .toEqual({ year: 2025, stopDelta: null, distanceDeltaKm: null });
    expect(buildTravelWrapped([current], airports, { period }).comparison).toBeNull();
  });
});
