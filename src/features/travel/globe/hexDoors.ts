import type { VectorTile } from '@mapbox/vector-tile';
import { hexOnMap, onMap, STREET_ZOOM, streetIn, worldShift, type Point, type StreetLine } from './hexStreets';

/** Names a 50 m hex by the building or house number in it nearest the pointer, else the nearest street. */

/** A named building or business, or a house number, in tiles from the map's north-west corner. */
export interface Door extends Point { name?: string; number?: string }

/** A street further from a door than this is not the one it is on. */
export const REACH_M = 60;
/**
 * How much nearer than any other street a number's own has to be, as the number
 * comes without one. Against 12,000 of OpenStreetMap's own addresses the nearest
 * street was wrong for one in six in London, Paris and Berlin, mostly on corners.
 * With this lead it is right for 97% in London, 96% in Paris, 92% in Phoenix, 91%
 * in Bengaluru, 89% in Berlin and 86% in Sydney, and two in five or more go unsaid.
 */
const LEAD_M = 10;
const TILE_M = 40_075_017 / (1 << STREET_ZOOM);

/** Things with a name of their own that do not name the place they stand in. */
const FURNITURE = /^(atm|bicycle_.*|car_sharing|charging_station|defibrillator|information|memorial|parking.*|phone|post_box|recycling|surveillance|telephone|vending_machine|waste_.*)$/;

export function doorsIn({ layers }: VectorTile, key: string): Door[] {
    const [, tileX, tileY] = key.split('/').map(Number);
    const doors: Door[] = [];
    // Addresses last: where a shop and its house number share a spot, the first one read is kept.
    for (const id of ['pois', 'public_transport', 'addresses']) {
        const layer = layers[id];
        for (let i = 0; layer && i < layer.length; i++) {
            const feature = layer.feature(i);
            const { housename, housenumber, name_en, name, kind, amenity, tourism, historic, man_made, emergency } = feature.properties;
            if (id === 'public_transport' && !/station$|terminal$/.test(String(kind))) continue;
            const label = name_en || name || housename;
            const named = typeof label === 'string' && /\p{L}/u.test(label) && label.length <= 100
                && ![amenity, tourism, historic, man_made, emergency].some(value => FURNITURE.test(String(value)));
            const number = String(housenumber ?? '').replace(/\s*;\s*/g, ', ');
            const numbered = /\d/.test(number) && number.length <= 20;
            if (feature.type !== 1 || !(named || numbered)) continue;
            const { x, y } = feature.loadGeometry()[0][0];
            doors.push({ name: named ? label : undefined, number: numbered ? number : undefined, x: tileX + x / layer.extent, y: tileY + y / layer.extent });
        }
    }
    return doors;
}

/** Whether a point is in a convex hex whose corners run anticlockwise on the map, where y grows southwards. */
const inside = (p: Point, hex: Point[]) => hex.every((a, i) => {
    const b = hex[(i + 1) % hex.length];
    return (b.y - a.y) * (p.x - a.x) - (b.x - a.x) * (p.y - a.y) >= 0;
});

function distanceTo(points: Point[], x: number, y: number): number {
    let least = Infinity;
    for (let i = 1; i < points.length; i++) {
        const a = points[i - 1];
        const dx = points[i].x - a.x;
        const dy = points[i].y - a.y;
        const along = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
        least = Math.min(least, Math.hypot(a.x + along * dx - x, a.y + along * dy - y));
    }
    return least;
}

/** The names of the streets within reach of a point and how far each is, nearest first. A path counts as twice as far as it is. */
function streetsNear(lines: StreetLine[], { x, y }: Point, metres: number): [string, number][] {
    const found = new Map<string, number>();
    for (const { name, weight, points } of lines) {
        // Rivers and tunnels have no doors.
        if (weight < 0.25) continue;
        const away = distanceTo(points, x - worldShift(points[0].x, x), y) * metres;
        const far = weight < 1 ? away * 2 : away;
        if (away <= REACH_M && far < (found.get(name) ?? Infinity)) found.set(name, far);
    }
    return [...found].sort((a, b) => a[1] - b[1]);
}

/** What the pointer is on, in a 50 m hex: "Daunt Books", "84 Marylebone High Street" or "Marylebone High Street". */
export function doorAt(doors: Door[], lines: StreetLine[], cell: string, [lat, lon]: [number, number]): string | undefined {
    const hex = hexOnMap(cell);
    const metres = TILE_M * Math.cos(lat * Math.PI / 180);
    const spot = onMap(lat, lon);
    const at = { x: spot.x + worldShift(spot.x, hex[0].x), y: spot.y };
    let door: Door | undefined;
    let least = Infinity;
    for (const one of doors) {
        const here = { ...one, x: one.x + worldShift(one.x, at.x) };
        const away = Math.hypot(here.x - at.x, here.y - at.y);
        if (away >= least || !inside(here, hex)) continue;
        least = away;
        door = here;
    }
    if (door?.name) return door.name;
    if (door) {
        const [own, next] = streetsNear(lines, door, metres);
        if (own && (!next || next[1] - own[1] >= LEAD_M)) return `${door.number} ${own[0]}`;
    }
    return streetsNear(lines, at, metres)[0]?.[0] ?? streetIn(lines, cell);
}
