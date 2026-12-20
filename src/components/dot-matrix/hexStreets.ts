import type { VectorTile } from '@mapbox/vector-tile';
import { cellToBoundary, cellToLatLng } from 'h3-js';
import { latToMercatorY, lonToMercatorX } from './slippyTileAtlas';

/**
 * Names the smallest hexes by the street with the most length inside them.
 * Place labels are single points, so here they can only say what is close by.
 */

export interface Point { x: number; y: number }
/** A named line, in tiles from the map's north-west corner. */
export interface StreetLine { name: string; weight: number; points: Point[] }

export const STREET_ZOOM = 14;
const RAIL = /rail|subway|tram|funicular|gauge/;
const MINOR = /footway|steps|path|cycleway|service|track|bridleway/;
// The layer does not mark tunnels, so only their names give them away. "Tunnel Avenue" is a street.
const TUNNEL = /tunnel$|^tunnel d(['’]|es?\b|u\b)|^túnel /i;

/** What a line's length counts for: a tunnel or river only names a hex nothing else crosses, a railway never does. */
export function lineWeight(kind: string, name: string, water = false): number {
    if (RAIL.test(kind)) return 0;
    if (water || TUNNEL.test(name)) return 0.001;
    return MINOR.test(kind) ? 0.25 : 1;
}

export function streetsIn({ layers }: VectorTile, key: string): StreetLine[] {
    const [, tileX, tileY] = key.split('/').map(Number);
    const lines: StreetLine[] = [];
    for (const id of ['street_labels', 'water_lines_labels']) {
        const layer = layers[id];
        for (let i = 0; layer && i < layer.length; i++) {
            const feature = layer.feature(i);
            const { kind, name_en, name } = feature.properties;
            const label = name_en || name;
            if (feature.type !== 2 || typeof label !== 'string' || !label || label.length > 100) continue;
            const weight = lineWeight(String(kind), label, id !== 'street_labels');
            if (!weight) continue;
            for (const points of feature.loadGeometry()) {
                lines.push({ name: label, weight, points: points.map(({ x, y }) => ({ x: tileX + x / layer.extent, y: tileY + y / layer.extent })) });
            }
        }
    }
    return lines;
}

export const onMap = (lat: number, lon: number, zoom = STREET_ZOOM): Point => ({
    x: lonToMercatorX(lon * Math.PI / 180, zoom),
    y: latToMercatorY(lat * Math.PI / 180, zoom),
});

/** The tiles under a shape's corners. Tiles do not overlap, and four in ten 350 m hexes cross an edge. */
export function tileKeys(corners: [number, number][], zoom: number): string[] {
    const n = 1 << zoom;
    return [...new Set(corners.map(([lat, lon]) => {
        const { x, y } = onMap(lat, lon, zoom);
        return `${zoom}/${(Math.floor(x) + n) % n}/${Math.floor(y)}`;
    }))];
}

const WORLD = 1 << STREET_ZOOM;
/** How far to move `x` to the same side of the date line as `to`: the tile over it is a whole map away. */
export const worldShift = (x: number, to: number) => WORLD * Math.round((to - x) / WORLD);

/** A cell's corners, where one past the date line carries on from the centre's side of it. */
export function hexOnMap(cell: string): Point[] {
    const centre = cellToLatLng(cell)[1];
    return cellToBoundary(cell).map(([lat, lon]) => onMap(lat, lon + 360 * Math.round((centre - lon) / 360)));
}

/** How much of a-b lies inside a convex hex whose corners run anticlockwise on the map. */
function lengthInside(a: Point, b: Point, hex: Point[]): number {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    let from = 0;
    let to = 1;
    for (let i = 0; i < hex.length; i++) {
        const p = hex[i];
        const q = hex[(i + 1) % hex.length];
        // Tile y grows southwards, which flips the usual sign.
        const start = (q.y - p.y) * (a.x - p.x) - (q.x - p.x) * (a.y - p.y);
        const slope = (q.y - p.y) * dx - (q.x - p.x) * dy;
        if (slope > 0) from = Math.max(from, -start / slope);
        else if (slope < 0) to = Math.min(to, -start / slope);
        else if (start < 0) return 0;
        if (from >= to) return 0;
    }
    return (to - from) * Math.hypot(dx, dy);
}

/** The name with the most weighted length inside a cell. */
export function streetIn(lines: StreetLine[], cell: string): string | undefined {
    const hex = hexOnMap(cell);
    const totals = new Map<string, number>();
    let best: string | undefined;
    let most = 0;
    for (const { name, weight, points } of lines) {
        const shift = worldShift(points[0].x, hex[0].x);
        const near = shift ? hex.map(({ x, y }) => ({ x: x - shift, y })) : hex;
        let total = totals.get(name) ?? 0;
        for (let i = 1; i < points.length; i++) total += weight * lengthInside(points[i - 1], points[i], near);
        totals.set(name, total);
        if (total > most) {
            most = total;
            best = name;
        }
    }
    return best;
}
