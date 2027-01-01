import { describe, expect, it } from 'vitest';
import type { TravelItinerary, TravelTrip } from './journal-types';
import { inLines, PAGE, passportPages, PER_PAGE, privateIds, SHAPES } from './passport-model';
import type { AirportCoordsMap } from './travel-routes';

const journey = (id: string, more: Partial<TravelItinerary> = {}) => ({
  id, kind: 'flight', status: 'completed', title: 'Example flight', start_date: '2025-03-04', start_time: null, origin: 'AAA',
  destination: 'BBB', service_number: 'XX123', is_public: true, trip_id: null, ...more,
}) as TravelItinerary;
const airports: AirportCoordsMap = new Map(['AAA', 'BBB'].map((code, i) => [code, { code, city: code, country: i ? 'PT' : 'GB', lat: i, lon: i }] as never));

describe('passportPages', () => {
  it('sticks in only journeys that happened', () => {
    const rows = [journey('1'), journey('2', { status: 'planned' }), journey('3', { status: 'cancelled' }), journey('4', { kind: 'stay' })];
    expect(passportPages(rows, airports).flatMap(page => page.stickers.map(s => s.item.id))).toEqual(['1']);
  });

  it('turns to a new page for a full page and for a new year, oldest first', () => {
    const rows = [journey('z', { start_date: '2026-01-01' }), ...Array.from({ length: PER_PAGE + 1 }, (_, i) => journey(`a${i}`)), journey('n', { start_date: null })];
    expect(passportPages(rows, airports).map(page => [page.year, page.stickers.length])).toEqual([[null, 1], ['2025', PER_PAGE], ['2025', 1], ['2026', 1]]);
  });

  it('gives a journey the same sticker whatever else is there', () => {
    const looks = (rows: TravelItinerary[]) => {
      const s = passportPages(rows, airports).flatMap(page => page.stickers).find(one => one.item.id === 'b')!;
      return [s.shape, s.tone, s.tilt];
    };
    const own = journey('b', { start_date: '2025-06-01', origin: 'CCC' });
    expect(looks([journey('a'), own])).toEqual(looks([own]));
  });

  it('counts a published journey in a private trip as private', () => {
    const trips = [{ id: 'open', is_public: true }, { id: 'mine', is_public: false }] as TravelTrip[];
    const rows = [journey('1'), journey('2', { is_public: false }), journey('3', { trip_id: 'mine' }), journey('4', { trip_id: 'open' }), journey('5', { trip_id: 'gone' })];
    expect(privateIds(rows, trips)).toEqual(['2', '3', '5']);
  });

  it('uses every shape, and keeps each sticker on its page', () => {
    const stickers = passportPages(Array.from({ length: 200 }, (_, i) => journey(String(i), { service_number: `XX${i}` })), airports).flatMap(page => page.stickers);
    expect(new Set(stickers.map(s => s.shape)).size).toBe(SHAPES.length);
    for (const s of stickers) {
      expect(s.x).toBeGreaterThan(80); expect(s.x).toBeLessThan(PAGE.width - 80);
      expect(s.y).toBeGreaterThan(90); expect(s.y).toBeLessThan(PAGE.height - 50);
    }
  });

  it('breaks a long name once, and cuts a word that has no end', () => {
    expect(inLines('Paris')).toEqual(['Paris']);
    expect(inLines('Exampletown-upon-Example')).toEqual(['Exampletown-u…']);
    expect(inLines('Example St James')).toEqual(['Example', 'St James']);
  });

  it('says what it knows and nothing else', () => {
    const [flight, drive] = passportPages([journey('1'), journey('2', {
      kind: 'drive', origin: null, destination: 'A Very Long Example Town', service_number: null, start_time: '09:00',
    })], airports)[0]!.stickers;
    expect(flight).toMatchObject({ place: ['BBB'], from: 'AAA', airline: 'XX', service: 'XX123', country: 'PT', date: '4 Mar 2025' });
    expect(drive).toMatchObject({ place: ['A Very Long', 'Example Town'], from: null, airline: null, service: null, country: null });
  });
});
