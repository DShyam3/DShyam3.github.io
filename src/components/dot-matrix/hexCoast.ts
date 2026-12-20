import type { VectorTile } from '@mapbox/vector-tile';
import type { DetailRes, HexFineVectors } from './hexDetail';
import { latToMercatorY, lonToMercatorX } from './slippyTileAtlas';

/**
 * Land the 1:10m country outlines leave in the sea, read from the water in the
 * zoom 10 tiles the page has already loaded for its place names. It only ever
 * adds land: until a tile is here, the outlines stand as they are.
 */

/** The coarsest level drawn this closely: a 1 km cell is as wide as the error it would mend. */
export const COAST_RES: DetailRes = 9;
/** The zoom of the place name tiles. */
const ZOOM = 10;
/** Rows a tile is read in, about 19 m each at the equator. */
const ROWS = 2048;

/** Where the edges of a tile's water cross the middle of each row: `x * 2`, plus 1 where the edge runs up. */
export interface CoastTile {
    /** The first crossing of each row, and the end of the last. */
    starts: Uint32Array;
    crossings: Int16Array;
}

/** Null for a tile with neither sea nor land cover: it cannot be told from a broken one. */
export function coastIn({ layers }: VectorTile): CoastTile | null {
    if (!layers.ocean && !layers.land) return null;
    const rows: number[][] = Array.from({ length: ROWS }, () => []);
    // Lagoons and dammed seas such as the IJsselmeer are water but not ocean.
    for (const layer of [layers.ocean, layers.water_polygons]) {
        for (let i = 0; layer && i < layer.length; i++) {
            const feature = layer.feature(i);
            if (feature.type !== 3 || feature.properties.kind === 'glacier') continue;
            const scale = ROWS / layer.extent;
            for (const ring of feature.loadGeometry()) {
                for (let p = 1; p < ring.length; p++) {
                    const up = ring[p].y < ring[p - 1].y;
                    const [top, bottom] = up ? [ring[p], ring[p - 1]] : [ring[p - 1], ring[p]];
                    const slope = (bottom.x - top.x) / (bottom.y - top.y);
                    const last = Math.min(ROWS, Math.ceil(bottom.y * scale - 0.5));
                    for (let row = Math.max(0, Math.ceil(top.y * scale - 0.5)); row < last; row++) {
                        const x = (top.x + ((row + 0.5) / scale - top.y) * slope) * scale;
                        rows[row].push(Math.round(x) * 2 + Number(up));
                    }
                }
            }
        }
    }
    const starts = new Uint32Array(ROWS + 1);
    rows.forEach((row, i) => { starts[i + 1] = starts[i] + row.length; });
    return { starts, crossings: Int16Array.from(rows.flat()) };
}

/** Kept for the visit, as the place names are: a tile is only ever loaded once, so a dropped one would not come back. */
const tiles = new Map<string, CoastTile>();
const listeners = new Set<(key: string, tile: CoastTile) => void>();

/** A point in tiles from the map's north-west corner. */
const onTiles = (lat: number, lon: number): [number, number] =>
    [lonToMercatorX((lon * Math.PI) / 180, ZOOM), latToMercatorY((lat * Math.PI) / 180, ZOOM)];

/** The tile a point is in, as `addCoastTile` is given it. */
export function coastTileAt(lat: number, lon: number): string {
    const [x, y] = onTiles(lat, lon);
    return `${ZOOM}/${Math.floor(x)}/${Math.floor(y)}`;
}

/** Whether a tile may hold any of a patch, given its corners. Its cells reach a little past them. */
export function coastTileMeets(key: string, corners: [lat: number, lon: number][]): boolean {
    const points = corners.map((corner) => onTiles(...corner));
    return key.split('/').slice(1).map(Number).every((edge, axis) => {
        const along = points.map((point) => point[axis]);
        return Math.max(...along) > edge - 0.1 && Math.min(...along) < edge + 1.1;
    });
}

export function addCoastTile(key: string, tile: CoastTile) {
    tiles.set(key, tile);
    for (const listener of listeners) listener(key, tile);
}

/** Keeps the coast of a place name tile, if it is one that shows it closely enough. */
export function readCoast(tile: VectorTile, key: string) {
    const coast = key.startsWith(`${ZOOM}/`) && coastIn(tile);
    if (coast) addCoastTile(key, coast);
}

/** Hears of every tile, those already here first. Returns how to stop. */
export function onCoastTile(listener: (key: string, tile: CoastTile) => void): () => void {
    for (const [key, tile] of tiles) listener(key, tile);
    listeners.add(listener);
    return () => listeners.delete(listener);
}

/** Whether a loaded tile has land at a point. */
function dry(lat: number, lon: number): boolean {
    const tile = tiles.get(coastTileAt(lat, lon));
    if (!tile) return false;
    const [x, y] = onTiles(lat, lon);
    const row = Math.floor((y % 1) * ROWS);
    const at = (x % 1) * ROWS * 2;
    // Counted by direction rather than in turn, as water polygons can overlap.
    let around = 0;
    for (let i = tile.starts[row]; i < tile.starts[row + 1]; i++) {
        // The sea's own edge is at 0, so a point level with a crossing is past it, whichever way it runs.
        if ((tile.crossings[i] & ~1) <= at) around += tile.crossings[i] & 1 ? 1 : -1;
    }
    return around === 0;
}

/** The outlines, with land they miss given to the nearest country. */
export function withCoast(vectors: HexFineVectors): HexFineVectors {
    return {
        polysInBbox: vectors.polysInBbox,
        nearestCountry: vectors.nearestCountry,
        countryAtLatLon: (lat, lon) => vectors.countryAtLatLon(lat, lon)
            ?? (dry(lat, lon) ? vectors.nearestCountry(lat, lon) : undefined),
        countryAtLatLonInPolys: (lat, lon, polys) => vectors.countryAtLatLonInPolys(lat, lon, polys)
            ?? (dry(lat, lon) ? vectors.nearestCountry(lat, lon, polys) : undefined),
    };
}
