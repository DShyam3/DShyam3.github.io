import { cellToLatLng, latLngToCell } from 'h3-js';
import { expect, it } from 'vitest';
import { placeAt } from './placeNames';

const city = { lat: 0, lon: 0, rank: 2, name: 'City' };
const at = (lon: number) => ({ lat: 0, lon });

it('names a point by the place it is furthest within the reach of', () => {
    const places = [city, { ...at(0.01), rank: 6, name: 'Quarter' }, { ...at(0.03), rank: 9, name: 'Locality' }];
    expect(placeAt(places, at(0.009))).toBe('Quarter');
    expect(placeAt(places, at(0.029))).toBe('Locality');
    // 1.1 km from the locality, past its reach, and 2.2 km from the city, within its own.
    expect(placeAt(places, at(0.02))).toBe('City');
    expect(placeAt(places, at(0.06))).toBeUndefined();
});

it('lets a city or town name its centre, and beyond it only what no smaller place does', () => {
    const quarter = { ...at(0.008), rank: 6, name: 'Quarter' };
    expect(placeAt([city, quarter], at(0.001))).toBe('City');
    expect(placeAt([city, quarter], at(0.003))).toBe('Quarter');
    expect(placeAt([{ ...city, rank: 3, name: 'Town' }, quarter], at(0.003))).toBe('Town');
    expect(placeAt([{ ...city, rank: 3, name: 'Town' }, quarter], at(0.0165))).toBe('Quarter');
});

it('gives an edge to the town or city nearest it, never one past another', () => {
    const town = { ...at(0.0205), rank: 3, name: 'Town' };
    expect(placeAt([city], at(0.044))).toBe('City');
    // 2.6 km past the town, 4.9 km from the city.
    expect(placeAt([city, town], at(0.044))).toBeUndefined();
    expect(placeAt([city, { ...town, rank: 5, name: 'Village' }], at(0.033))).toBeUndefined();
    // A quarter just out of reach does not stop the city around it.
    expect(placeAt([city, { ...town, rank: 6, name: 'Quarter' }], at(0.033))).toBe('City');
});

it('prefers the biggest place inside a hex of 1 km or more, then the one nearest its middle', () => {
    const cell = latLngToCell(51.5, -0.1, 7);
    const [lat, lon] = cellToLatLng(cell);
    const places = [
        { lat: lat + 0.006, lon, rank: 3, name: 'Far town' },
        { lat: lat + 0.004, lon, rank: 3, name: 'Town' },
        { lat: lat + 0.001, lon, rank: 8, name: 'Hamlet' },
    ];
    expect(placeAt(places, { lat, lon }, cell)).toBe('Town');
    expect(placeAt(places, { lat, lon }, latLngToCell(lat, lon, 10))).toBe('Hamlet');
});
