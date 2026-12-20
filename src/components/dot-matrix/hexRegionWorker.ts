/// <reference lib="webworker" />
import { VectorTile } from '@mapbox/vector-tile';
import { cellToBoundary, cellToLatLng, getResolution } from 'h3-js';
import { PbfReader } from 'pbf';
import { hexPlaceLabel, loadRegionLevel, regionOf } from './hexRegions';
import { doorAt, doorsIn, REACH_M } from './hexDoors';
import { STREET_ZOOM, streetIn, streetsIn, tileKeys } from './hexStreets';
import { placeAt, placesIn, STREET_RES, TOWN_KM } from './placeNames';

export interface PlaceRequest {
    cell: string;
    country: string;
    /** The place the hex is in, where the page has one loaded. */
    area?: string;
    /** Where the pointer is, in degrees, for a hex named by the door nearest it. */
    at?: [number, number];
}

export interface PlaceResult extends PlaceRequest {
    label: string | null;
}

/** New tiles wait for the pointer to rest this long, so a sweep across the map fetches none. */
const REST_MS = 150;
const TIMEOUT_MS = 8000;
/** A tile that failed is not asked for again for this long. */
const RETRY_MS = 10_000;
const MAX_TILES = 24;

function tileStore<T>(decode: (tile: VectorTile, key: string) => T[]) {
    const tiles = new Map<string, Promise<T[]>>();
    const load = (key: string) => {
        const tile: Promise<T[]> = tiles.get(key) ?? fetch(`https://vector.openstreetmap.org/shortbread_v1/${key}.mvt`, { signal: AbortSignal.timeout(TIMEOUT_MS) })
            .then(async (response) => {
                if (!response.ok) throw new Error('Place names unavailable');
                return decode(new VectorTile(new PbfReader(await response.arrayBuffer())), key);
            })
            .catch(() => {
                setTimeout(() => {
                    if (tiles.get(key) === tile) tiles.delete(key);
                }, RETRY_MS);
                return [];
            });
        // Back to the end of the queue, so the tiles in use are the last to go.
        tiles.delete(key);
        tiles.set(key, tile);
        if (tiles.size > MAX_TILES) tiles.delete(tiles.keys().next().value!);
        return tile;
    };
    return {
        has: (keys: string[]) => keys.every(key => tiles.has(key)),
        /** Everything in `keys`, less any tile that failed. */
        load: async (keys: string[]) => (await Promise.all(keys.map(load))).flat(),
    };
}

const streets = tileStore((tile, key) => [{ lines: streetsIn(tile, key), doors: doorsIn(tile, key) }]);
const places = tileStore(placesIn);

/** The tiles as far as `km` from a point: what is over a tile's edge counts too. */
function keysAround(lat: number, lon: number, km: number, zoom: number) {
    const dLat = km / 111;
    const dLon = dLat / Math.max(0.1, Math.cos(lat * Math.PI / 180));
    return tileKeys([[lat - dLat, lon - dLon], [lat - dLat, lon + dLon], [lat + dLat, lon - dLon], [lat + dLat, lon + dLon]], zoom);
}

// A fine region catalogue is several MB. Decode and keep it in the worker;
// only the label for the latest hover ever needs to cross back to the map.
const scope = self as unknown as DedicatedWorkerGlobalScope;
let latest: PlaceRequest | null;
/** Null when the pointer has moved to something that needs no name looked up. */
scope.onmessage = async ({ data }: MessageEvent<PlaceRequest | null>) => {
    latest = data;
    if (!data) return;
    const { cell, country, at } = data;
    const reply = (label: string | null) => {
        if (latest === data) scope.postMessage({ ...data, label } satisfies PlaceResult);
    };
    const res = getResolution(cell);
    const [lat, lon] = cellToLatLng(cell);
    const areaKeys = data.area || res < 7 ? [] : keysAround(lat, lon, TOWN_KM, 10);
    const streetKeys = res < STREET_RES ? []
        : at ? keysAround(lat, lon, REACH_M / 1000, STREET_ZOOM)
        : tileKeys(cellToBoundary(cell), STREET_ZOOM);
    if (!places.has(areaKeys) || !streets.has(streetKeys)) await new Promise(resolve => setTimeout(resolve, REST_MS));
    if (latest !== data) return;
    const [around, tiles] = await Promise.all([places.load(areaKeys), streets.load(streetKeys)]);
    if (latest !== data) return;

    const area = data.area ?? placeAt(around, { lat, lon }, cell);
    const lines = tiles.flatMap(tile => tile.lines);
    // Japan numbers its buildings by block, not along a street.
    const doors = tiles.flatMap(tile => tile.doors).filter(door => door.name || country !== 'Japan');
    const street = at ? doorAt(doors, lines, cell, at) : streetIn(lines, cell);
    if (area) return reply(street && street !== area ? `${street}, ${area}` : `${area}, ${country}`);

    // Null puts back the name the map had before it asked. The loader retries on the next request.
    const level = await loadRegionLevel(res).catch(() => undefined);
    if (street) reply(`${street}, ${(level && regionOf(level, cell)) ?? country}`);
    else reply(level ? hexPlaceLabel(cell, country, level) : null);
};
