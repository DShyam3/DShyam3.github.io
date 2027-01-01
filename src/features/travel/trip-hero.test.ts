import { describe, expect, it } from 'vitest';
import type { TravelMemory, TravelTrip, TravelVisit } from './journal-types';
import { tripHeroLine, tripHeroPhoto } from './trip-hero';

const memory = (id: string, changes: Partial<TravelMemory> = {}) =>
  ({ id, trip_id: 't', photo_path: `${id}.jpg`, is_cover: false, sort_order: 0, created_at: id, ...changes }) as TravelMemory;
const trip = (changes: Partial<TravelTrip> = {}) =>
  ({ id: 't', start_date: '2030-05-10', end_date: '2030-05-17', status: 'planned', ...changes }) as TravelTrip;
const visit = (city_name: string) => ({ trip_id: 't', city_name, status: 'planned' }) as TravelVisit;

describe('tripHeroPhoto', () => {
  it('prefers the cover, else the first photo by order', () => {
    const rows = [memory('b', { sort_order: 2 }), memory('a', { sort_order: 1 })];
    expect(tripHeroPhoto(rows, 't')).toBe('a.jpg');
    expect(tripHeroPhoto([...rows, memory('c', { is_cover: true, sort_order: 9 })], 't')).toBe('c.jpg');
  });
  it('has none without a photo on this trip', () => {
    expect(tripHeroPhoto([memory('a', { photo_path: null }), memory('b', { trip_id: 'other' })], 't')).toBeNull();
  });
});

describe('tripHeroLine', () => {
  const line = (day: number, changes: Partial<TravelTrip> = {}) => tripHeroLine(trip(changes), [visit('Kyoto')], new Date(2030, 4, day, 23));
  it('counts down, then counts the days', () => {
    expect(line(-2)).toContain(' · in 12 days');
    expect(line(9)).toContain(' · tomorrow');
    expect(line(10)).toContain(' · Day 1 of 8');
    expect(line(17)).toContain(' · Day 8 of 8');
  });
  it('names the place once over, or when cancelled', () => {
    expect(line(18)).toContain(' · Kyoto');
    expect(line(12, { status: 'cancelled' })).toContain(' · Kyoto');
  });
  it('says when dates are missing', () => {
    expect(line(1, { start_date: null, end_date: null })).toBe('Dates not recorded · Kyoto');
  });
});
