import type { VectorTile } from '@mapbox/vector-tile';
import { cellToBoundary, cellToLatLng, latLngToCell } from 'h3-js';
import { expect, it } from 'vitest';
import { doorAt, doorsIn, type Door } from './hexDoors';
import { onMap, type StreetLine } from './hexStreets';

type Spot = [number, number];
const UPPER = 'Upper Street';

/** Builds doors and streets in metres east and north of a 50 m hex's centre. */
function around(lat: number, lon: number) {
    const cell = latLngToCell(lat, lon, 11);
    const [cLat, cLon] = cellToLatLng(cell);
    const at = (east: number, north: number): Spot => [cLat + north / 111_195, cLon + east / (111_195 * Math.cos(cLat * Math.PI / 180))];
    const street = (name: string, from: Spot, to: Spot, weight = 1): StreetLine => ({ name, weight, points: [from, to].map(([e, n]) => onMap(...at(e, n))) });
    const door = (east: number, north: number, door: Partial<Door>): Door => ({ ...onMap(...at(east, north)), ...door });
    return { cell, at, street, door };
}

it('names the door in the hex nearest the pointer, at any latitude', () => {
    for (const [lat, lon] of [[51.5362, -0.103], [12.9719, 77.6412], [-33.87, 151.21], [69.65, 18.96], [-16.8, 179.99999]]) {
        const { cell, at, street, door } = around(lat, lon);
        const doors = [door(-12, 0, { number: '14' }), door(12, 0, { name: 'Daunt Books', number: '16' }), door(0, 70, { name: 'Next hex' })];
        const lines = [street(UPPER, [-90, -12], [90, -12])];
        expect(doorAt(doors, lines, cell, at(-8, 2))).toBe(`14 ${UPPER}`);
        expect(doorAt(doors, lines, cell, at(8, 2))).toBe('Daunt Books');
        // Closer to the pointer, but the outlined hex does not hold it.
        const [[eLat, eLon]] = cellToBoundary(cell);
        const [cLat, cLon] = cellToLatLng(cell);
        const east = eLon + 360 * Math.round((cLon - eLon) / 360);
        const beyond = (share: number): Spot => [cLat + (eLat - cLat) * share, cLon + (east - cLon) * share];
        expect(doorAt([...doors, { ...onMap(...beyond(1.02)), name: 'Over the edge' }], lines, cell, beyond(0.98))).not.toBe('Over the edge');
    }
});

it('leaves a number off where it could belong to either of two streets', () => {
    const { cell, at, street, door } = around(51.5362, -0.103);
    const lines = [street(UPPER, [-90, -12], [90, -12]), street('Gaskin Street', [20, -90], [20, 90])];
    expect(doorAt([door(-5, 0, { number: '33' })], lines, cell, at(0, 0))).toBe(`33 ${UPPER}`);
    expect(doorAt([door(5, 0, { number: '33' })], lines, cell, at(0, 0))).toBe(UPPER);
    // The pointer's own street, where the hex holds no door at all.
    expect(doorAt([], lines, cell, at(0, 0))).toBe(UPPER);
    expect(doorAt([], lines, cell, at(16, 5))).toBe('Gaskin Street');
});

it('puts no number on a street out of reach, a river or a tunnel, and takes a path for a road twice as far', () => {
    const { cell, at, street, door } = around(51.5362, -0.103);
    const doors = [door(0, 0, { number: '7' })];
    expect(doorAt(doors, [street(UPPER, [-90, 65], [90, 65])], cell, at(0, 0))).toBeUndefined();
    expect(doorAt(doors, [street('River Thames', [-90, 5], [90, 5], 0.001)], cell, at(0, 0))).toBe('River Thames');
    const path = street('Canal path', [-90, 14], [90, 14], 0.25);
    expect(doorAt(doors, [path, street(UPPER, [-90, -15], [90, -15])], cell, at(0, 0))).toBe(`7 ${UPPER}`);
});

it('reads doors, buildings and stations, and not the street furniture among them', () => {
    const layer = (...features: Record<string, unknown>[]) => ({
        length: features.length, extent: 4096,
        feature: (i: number) => ({ type: 1, properties: features[i], loadGeometry: () => [[{ x: 1024, y: 2048 }]] }),
    });
    const tile = {
        layers: {
            addresses: layer({ housenumber: '9;9 bis' }, { housename: 'The Old Bakery', housenumber: '2' }, { housename: '11 1/2' }, { housenumber: 'q' }, { housenumber: '1,3,5,7,9,11,13,15,17,19' }),
            pois: layer(
                { name: 'दुकान', name_en: 'Corner Shop', shop: 'convenience' }, { amenity: 'cafe' }, { amenity: 'cafe', housenumber: '40' },
                { name: 'Pret A Manger', amenity: 'cafe', housename: 'Northway House' },
                { name: 'Santander Cycles', amenity: 'bicycle_rental' }, { name: 'Walk NYC', tourism: 'information' }, { name: 'Blue plaque', historic: 'memorial' },
                { name: 'Défibrillateur', emergency: 'defibrillator' }, { name: 'City webcam', man_made: 'surveillance' },
            ),
            public_transport: layer({ name: 'Angel', kind: 'station' }, { name: 'Angel (Stop B)', kind: 'bus_stop' }),
        },
    } as unknown as VectorTile;
    const doors = doorsIn(tile, '14/8187/5447');
    expect(doors.map(({ name, number }) => name ?? number)).toEqual(['Corner Shop', '40', 'Pret A Manger', 'Angel', '9, 9 bis', 'The Old Bakery']);
    expect(doors[0]).toMatchObject({ x: 8187.25, y: 5447.5 });

    // All on one spot: a name is shown rather than a number.
    const [lat, lon]: Spot = [Math.atan(Math.sinh(Math.PI * (1 - 2 * 5447.5 / 16384))) * 180 / Math.PI, 8187.25 / 16384 * 360 - 180];
    expect(doorAt(doors.filter(one => one.name !== 'Corner Shop' && one.number !== '40'), [], latLngToCell(lat, lon, 11), [lat, lon])).toBe('Pret A Manger');
});
