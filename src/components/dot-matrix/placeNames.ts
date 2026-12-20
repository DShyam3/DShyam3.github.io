import type { VectorTile } from '@mapbox/vector-tile';
import { getHexagonEdgeLengthAvg, getResolution, greatCircleDistance, latLngToCell } from 'h3-js';

// Kept free of React: the naming worker uses this too.

/** The coarsest level named by street, 350 m across. A larger hex holds too many for one to stand for it. */
export const STREET_RES = 9;
/** The coarsest level named by door, 50 m across, and by where in the hex the pointer is. */
export const DOOR_RES = 11;

const ranks = ['capital', 'state_capital', 'city', 'town', 'suburb', 'village', 'quarter', 'neighbourhood', 'hamlet', 'locality'];
/** How far from its label each of `ranks` can claim a point over its neighbours, in km. */
const coreKm = [0.5, 0.5, 0.5, 1.5, 1.5, 1.2, 1, 0.8, 0.6, 0.4];
/** How far a town reaches where nothing claims the point. A city reaches twice as far. */
export const TOWN_KM = 2.5;

export interface Place { name: string; rank: number; lat: number; lon: number }

export function placesIn({ layers: { place_labels: layer } }: VectorTile, key: string): Place[] {
    const [Z, x, y] = key.split('/').map(Number);
    const places: Place[] = [];
    for (let i = 0; layer && i < layer.length; i++) {
        const feature = layer.feature(i);
        const { kind, name_en, name } = feature.properties;
        const rank = ranks.indexOf(String(kind));
        const label = name_en || name;
        if (feature.type !== 1 || rank < 0 || typeof label !== 'string' || !label || label.length > 100) continue;
        const geometry = feature.toGeoJSON(x, y, Z).geometry;
        if (geometry.type !== 'Point') continue;
        const [lon, lat] = geometry.coordinates;
        if (Number.isFinite(lon) && Number.isFinite(lat)) places.push({ name: label, rank, lat, lon });
    }
    return places;
}

/**
 * The place a point, or the hex around it, is in: the biggest one labelled
 * inside a 1 km or larger hex, else the one whose core it is furthest within,
 * else the town or city it is on the edge of.
 */
export function placeAt(places: Place[], point: { lat: number; lon: number }, cell?: string): string | undefined {
    const res = cell ? getResolution(cell) : STREET_RES;
    const cellKm = res < STREET_RES ? getHexagonEdgeLengthAvg(res, 'km') * 1.2 : 0;
    let best: string | undefined;
    let least = Infinity;
    let town: string | undefined;
    let townKm = Infinity;
    for (const { name, rank, lat, lon } of places) {
        const km = greatCircleDistance([point.lat, point.lon], [lat, lon], 'km');
        // Lowest wins: below zero for a place inside the hex, biggest first, then nearest.
        let score = Infinity;
        if (km < cellKm && latLngToCell(lat, lon, res) === cell) score = rank - ranks.length + km / cellKm;
        else if (km <= coreKm[rank]) score = km / coreKm[rank];
        if (score < least) {
            least = score;
            best = name;
        }
        // Only the nearest of the towns and villages: a city does not reach past one to a point beyond it.
        if ((rank <= 3 || rank === 5) && km < townKm) {
            townKm = km;
            town = km <= (rank < 3 ? 2 * TOWN_KM : rank === 3 ? TOWN_KM : 0) ? name : undefined;
        }
    }
    return best ?? town;
}
