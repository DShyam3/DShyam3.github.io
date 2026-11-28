import {
    cellToBoundary,
    cellToChildren,
    cellToLatLng,
    cellToParent,
    cellsToDirectedEdge,
    directedEdgeToBoundary,
    getResolution,
    gridDisk,
    latLngToCell,
} from 'h3-js';
import type { MapProjection } from '@/lib/mapProjections';
import {
    HIDE_ACROSS_ANTIMERIDIAN,
    HIDE_BEYOND_CUT,
    codeFromStyleIndex,
    countryStyleIndex,
    degToUnit,
    splitLongToHex,
    type HexCell,
    type HexLevelJson,
    type HexPatchData,
} from './hexMapData';

/**
 * The finer hex levels, 4 (~45 km apart), 5 (~17 km), 6 (~6 km), 7 (~2 km)
 * and 8 (~1 km), shown as the map zooms in. Finer levels have hundreds of
 * thousands to hundreds of millions of land cells, far too many to build or
 * hold at once, so they are cut into patches (resolution-1 cells for levels 4
 * and 5, resolution-2 for level 6, resolution-3 for level 7, and resolution-4
 * for level 8) and only the patches on screen are built. Levels 7 and 8 are
 * synthesized on demand from level 6's compacted interior hierarchy plus
 * `hex-vector-10m.bin` along coastlines and borders.
 */

export type DetailRes = 4 | 5 | 6 | 7 | 8;

/** Default patch resolution for levels 4 and 5; finer levels scale patchRes so each patch holds ~300-600 cells. */
export const PATCH_RES = 1;

export function patchResFor(res: DetailRes): number {
    if (res >= 8) return 4;
    if (res === 7) return 3;
    return res === 6 ? 2 : 1;
}

/** What the page needs of a level: which country any cell belongs to. */
export interface HexDetailLookup {
    res: DetailRes;
    /** Compacted cell (any resolution up to `res`) to country. */
    compact: Pick<ReadonlyMap<string, string>, 'get' | 'size'>;
    /** Optional direct country resolver for vector-synthesized levels (7 and 8). */
    countryAt?(cell: string): string | undefined;
}

/** Decoded 1:10m country vector chunks for on-demand sub-6km cell classification. */
export interface HexFineVectors {
    countryAtLatLon(latDeg: number, lonDeg: number): string | undefined;
    polysInBbox(minLonDeg: number, minLatDeg: number, maxLonDeg: number, maxLatDeg: number): number[];
    countryAtLatLonInPolys(latDeg: number, lonDeg: number, polyIndices: readonly number[]): string | undefined;
}

function align4(bytes: number): number {
    return (bytes + 3) & ~3;
}

export function decodeFineVectorsBin(buffer: ArrayBuffer): HexFineVectors {
    const header = new Uint32Array(buffer, 0, 4);
    if (header[0] !== 0x56584548) throw new Error('Invalid hex fine vector binary header');
    const polyCount = header[1];
    const ringCount = header[2];
    const pointCount = header[3];

    const offPolyCountry = 16;
    const offPolyBbox = align4(offPolyCountry + polyCount * 2);
    const offPolyRingStart = align4(offPolyBbox + polyCount * 8);
    const offRingPointStart = offPolyRingStart + (polyCount + 1) * 4;
    const offCoords = offRingPointStart + (ringCount + 1) * 4;

    const polyCountries = new Uint16Array(buffer, offPolyCountry, polyCount);
    const polyBboxes = new Int16Array(buffer, offPolyBbox, polyCount * 4);
    const polyRingStarts = new Uint32Array(buffer, offPolyRingStart, polyCount + 1);
    const ringPointStarts = new Uint32Array(buffer, offRingPointStart, ringCount + 1);
    const coords = new Int16Array(buffer, offCoords, pointCount * 2);

    const quantLon = (lon: number) => Math.max(-32767, Math.min(32767, Math.round((lon / 180) * 32767)));
    const quantLat = (lat: number) => Math.max(-32767, Math.min(32767, Math.round((lat / 90) * 32767)));

    const pointInRing = (qx: number, qy: number, pStart: number, pEnd: number): boolean => {
        let inside = false;
        for (let i = pStart, j = pEnd - 1; i < pEnd; j = i++) {
            const xi = coords[i * 2];
            const yi = coords[i * 2 + 1];
            const xj = coords[j * 2];
            const yj = coords[j * 2 + 1];
            if (yi > qy !== yj > qy && qx < ((xj - xi) * (qy - yi)) / (yj - yi) + xi) {
                inside = !inside;
            }
        }
        return inside;
    };

    const pointInPoly = (qx: number, qy: number, p: number): boolean => {
        const b = p * 4;
        if (qx < polyBboxes[b] || qy < polyBboxes[b + 1] || qx > polyBboxes[b + 2] || qy > polyBboxes[b + 3]) {
            return false;
        }
        const rStart = polyRingStarts[p];
        const rEnd = polyRingStarts[p + 1];
        if (!pointInRing(qx, qy, ringPointStarts[rStart], ringPointStarts[rStart + 1])) return false;
        for (let r = rStart + 1; r < rEnd; r++) {
            if (pointInRing(qx, qy, ringPointStarts[r], ringPointStarts[r + 1])) return false;
        }
        return true;
    };

    // 36x18 spatial grid (10x10 degree buckets) so point queries check only ~2-6 local polygon chunks.
    const COLS = 36;
    const ROWS = 18;
    const buckets: number[][] = Array.from({ length: COLS * ROWS }, () => []);
    for (let p = 0; p < polyCount; p++) {
        const b = p * 4;
        const minLon = (polyBboxes[b] / 32767) * 180;
        const minLat = (polyBboxes[b + 1] / 32767) * 90;
        const maxLon = (polyBboxes[b + 2] / 32767) * 180;
        const maxLat = (polyBboxes[b + 3] / 32767) * 90;
        const c0 = Math.max(0, Math.min(COLS - 1, Math.floor(((minLon + 180) / 360) * COLS)));
        const c1 = Math.max(0, Math.min(COLS - 1, Math.floor(((maxLon + 180) / 360) * COLS)));
        const r0 = Math.max(0, Math.min(ROWS - 1, Math.floor(((minLat + 90) / 180) * ROWS)));
        const r1 = Math.max(0, Math.min(ROWS - 1, Math.floor(((maxLat + 90) / 180) * ROWS)));
        for (let r = r0; r <= r1; r++) {
            for (let c = c0; c <= c1; c++) {
                buckets[r * COLS + c].push(p);
            }
        }
    }

    return {
        countryAtLatLon(latDeg, lonDeg) {
            const qx = quantLon(lonDeg);
            const qy = quantLat(latDeg);
            const col = Math.max(0, Math.min(COLS - 1, Math.floor(((lonDeg + 180) / 360) * COLS)));
            const row = Math.max(0, Math.min(ROWS - 1, Math.floor(((latDeg + 90) / 180) * ROWS)));
            const list = buckets[row * COLS + col];
            for (let i = 0; i < list.length; i++) {
                const p = list[i];
                if (pointInPoly(qx, qy, p)) return codeFromStyleIndex(polyCountries[p]);
            }
            return undefined;
        },
        polysInBbox(minLonDeg, minLatDeg, maxLonDeg, maxLatDeg) {
            const qMinX = quantLon(minLonDeg);
            const qMinY = quantLat(minLatDeg);
            const qMaxX = quantLon(maxLonDeg);
            const qMaxY = quantLat(maxLatDeg);
            const c0 = Math.max(0, Math.min(COLS - 1, Math.floor(((minLonDeg + 180) / 360) * COLS)));
            const c1 = Math.max(0, Math.min(COLS - 1, Math.floor(((maxLonDeg + 180) / 360) * COLS)));
            const r0 = Math.max(0, Math.min(ROWS - 1, Math.floor(((minLatDeg + 90) / 180) * ROWS)));
            const r1 = Math.max(0, Math.min(ROWS - 1, Math.floor(((maxLatDeg + 90) / 180) * ROWS)));
            const seen = new Set<number>();
            const out: number[] = [];
            for (let r = r0; r <= r1; r++) {
                for (let c = c0; c <= c1; c++) {
                    for (const p of buckets[r * COLS + c]) {
                        if (seen.has(p)) continue;
                        seen.add(p);
                        const b = p * 4;
                        if (
                            polyBboxes[b + 2] >= qMinX &&
                            polyBboxes[b] <= qMaxX &&
                            polyBboxes[b + 3] >= qMinY &&
                            polyBboxes[b + 1] <= qMaxY
                        ) {
                            out.push(p);
                        }
                    }
                }
            }
            return out;
        },
        countryAtLatLonInPolys(latDeg, lonDeg, polyIndices) {
            const qx = quantLon(lonDeg);
            const qy = quantLat(latDeg);
            for (let i = 0; i < polyIndices.length; i++) {
                const p = polyIndices[i];
                if (pointInPoly(qx, qy, p)) return codeFromStyleIndex(polyCountries[p]);
            }
            return undefined;
        },
    };
}

/** What the worker needs as well: the level cut into patches. */
export interface HexDetailLevel extends HexDetailLookup {
    /** Patch key (a resolution-1..4 cell) to the compacted cells inside it and their countries. */
    patches: Map<string, [string, string][]>;
    /**
     * Pre-baked directed border edges per patch from `hex-map-v2-r{4,5,6}.bin`,
     * 4 uint32 words per edge: `[edgeLo, edgeHi, cellIdx | (localNbIdx << 16), countryA | (countryB << 16)]`.
     * When present, `buildPatch` skips `gridDisk` and `codeOf` completely.
     */
    prebakedEdges?: Map<string, Uint32Array>;
    /** Decoded 1:10m country vector chunks when `res >= 7`. */
    vectors?: HexFineVectors;
}

export function buildDetailLookup(json: HexLevelJson): HexDetailLookup {
    const compact = new Map<string, string>();
    for (const code of Object.keys(json.countries)) {
        for (const cell of json.countries[code]) compact.set(cell, code);
    }
    return { res: json.res as DetailRes, compact };
}

/** Index patch headers immediately and decode only the countries queried by a city or pointer. */
export function decodeDetailLookupBin(buffer: ArrayBuffer): HexDetailLookup {
    const header = new Uint32Array(buffer, 0, 5);
    if (header[0] !== 0x44584548) throw new Error('Invalid hex detail binary header');
    const res = header[1] as DetailRes;
    const patchCount = header[2];
    const compactCount = header[3];

    const offPatchH3 = 20;
    const offPatchStart = offPatchH3 + patchCount * 8;
    const offEdgeStart = offPatchStart + (patchCount + 1) * 4;
    const offCompactH3 = offEdgeStart + (patchCount + 1) * 4;
    const offCompactCountry = offCompactH3 + compactCount * 8;

    const compactH3 = new Uint32Array(buffer, offCompactH3, compactCount * 2);
    const compactCountry = new Uint16Array(buffer, offCompactCountry, compactCount);
    const patchH3 = new Uint32Array(buffer, offPatchH3, patchCount * 2);
    const patchStart = new Uint32Array(buffer, offPatchStart, patchCount + 1);
    const patchIndices = new Map<string, number>();
    for (let p = 0; p < patchCount; p++) {
        patchIndices.set(splitLongToHex(patchH3[p * 2], patchH3[p * 2 + 1]), p);
    }
    const patchRes = patchResFor(res);
    const decoded = new Map<string, Map<string, string>>();
    return {
        res,
        compact: {
            size: compactCount,
            get(cell) {
                const r = getResolution(cell);
                // The binary has already expanded coarser entries to the patch level.
                if (r < patchRes) return undefined;
                const home = r === patchRes ? cell : cellToParent(cell, patchRes);
                const p = patchIndices.get(home);
                if (p === undefined) return undefined;
                let countries = decoded.get(home);
                if (!countries) {
                    countries = new Map();
                    for (let i = patchStart[p]; i < patchStart[p + 1]; i++) {
                        const code = codeFromStyleIndex(compactCountry[i]);
                        if (code) countries.set(splitLongToHex(compactH3[i * 2], compactH3[i * 2 + 1]), code);
                    }
                    decoded.set(home, countries);
                }
                return countries.get(cell);
            },
        },
    };
}

/** Decodes a full `hex-map-v2-r{4,5}.bin` buffer with pre-grouped patches and pre-baked border edges. */
export function decodeDetailLevelBin(buffer: ArrayBuffer): HexDetailLevel {
    const header = new Uint32Array(buffer, 0, 5);
    if (header[0] !== 0x44584548) throw new Error('Invalid hex detail binary header');
    const res = header[1] as DetailRes;
    const patchCount = header[2];
    const compactCount = header[3];
    const edgeCount = header[4];

    const offPatchH3 = 20;
    const offPatchStart = offPatchH3 + patchCount * 8;
    const offEdgeStart = offPatchStart + (patchCount + 1) * 4;
    const offCompactH3 = offEdgeStart + (patchCount + 1) * 4;
    const offCompactCountry = offCompactH3 + compactCount * 8;
    const offEdges = (offCompactCountry + compactCount * 2 + 3) & ~3;

    const patchH3 = new Uint32Array(buffer, offPatchH3, patchCount * 2);
    const patchStart = new Uint32Array(buffer, offPatchStart, patchCount + 1);
    const edgeStart = new Uint32Array(buffer, offEdgeStart, patchCount + 1);
    const compactH3 = new Uint32Array(buffer, offCompactH3, compactCount * 2);
    const compactCountry = new Uint16Array(buffer, offCompactCountry, compactCount);
    const edges = new Uint32Array(buffer, offEdges, edgeCount * 4);

    const compact = new Map<string, string>();
    const patches = new Map<string, [string, string][]>();
    const prebakedEdges = new Map<string, Uint32Array>();

    for (let p = 0; p < patchCount; p++) {
        const pKey = splitLongToHex(patchH3[p * 2], patchH3[p * 2 + 1]);
        const cStart = patchStart[p];
        const cEnd = patchStart[p + 1];
        const list: [string, string][] = new Array(cEnd - cStart);
        for (let i = cStart; i < cEnd; i++) {
            const cell = splitLongToHex(compactH3[i * 2], compactH3[i * 2 + 1]);
            const code = codeFromStyleIndex(compactCountry[i]) ?? 'ZZ';
            compact.set(cell, code);
            list[i - cStart] = [cell, code];
        }
        patches.set(pKey, list);
        const eStart = edgeStart[p];
        const eEnd = edgeStart[p + 1];
        prebakedEdges.set(pKey, edges.subarray(eStart * 4, eEnd * 4));
    }

    return { res, compact, patches, prebakedEdges };
}

export interface HexPatch {
    key: string;
    res: DetailRes;
    /** The projection `data`'s flat side is in. */
    projection: string;
    h3: string[];
    codes: string[];
    data: HexPatchData;
}

export function buildDetailLevel(json: HexLevelJson): HexDetailLevel {
    const res = json.res as DetailRes;
    const patchRes = patchResFor(res);
    const compact = new Map<string, string>();
    const patches = new Map<string, [string, string][]>();
    const add = (key: string, cell: string, code: string) => {
        let list = patches.get(key);
        if (!list) {
            list = [];
            patches.set(key, list);
        }
        list.push([cell, code]);
    };
    for (const code of Object.keys(json.countries)) {
        for (const cell of json.countries[code]) {
            compact.set(cell, code);
            const r = getResolution(cell);
            if (r < patchRes) {
                // Coarser than a patch: each child is a whole patch of this country.
                for (const child of cellToChildren(cell, patchRes)) add(child, child, code);
            } else {
                add(r === patchRes ? cell : cellToParent(cell, patchRes), cell, code);
            }
        }
    }
    return { res, compact, patches };
}

async function fetchLevelBin(res: DetailRes): Promise<ArrayBuffer | null> {
    try {
        const response = await fetch(`/data/hex-map-v2-r${res}.bin`);
        if (response.ok) return await response.arrayBuffer();
    } catch {
        // Fall back to JSON.
    }
    return null;
}

async function fetchLevel(res: DetailRes): Promise<HexLevelJson> {
    const response = await fetch(`/data/hex-map-v2-r${res}.json`);
    if (!response.ok) throw new Error(`Hex map level ${res} unavailable`);
    const json = (await response.json()) as HexLevelJson;
    if (json.res !== res || typeof json.countries !== 'object') throw new Error(`Invalid hex map level ${res}`);
    return json;
}

function cached<T>(
    cache: Map<DetailRes, Promise<T>>,
    res: DetailRes,
    fromBin: (buf: ArrayBuffer) => T,
    fromJson: (json: HexLevelJson) => T,
): Promise<T> {
    let promise = cache.get(res);
    if (!promise) {
        promise = (async () => {
            const bin = await fetchLevelBin(res);
            if (bin) return fromBin(bin);
            return fromJson(await fetchLevel(res));
        })().catch((error) => {
            cache.delete(res);
            throw error;
        });
        cache.set(res, promise);
    }
    return promise;
}

const levelPromises = new Map<DetailRes, Promise<HexDetailLevel>>();
const lookupPromises = new Map<DetailRes, Promise<HexDetailLookup>>();
let fineVectorsPromise: Promise<HexFineVectors> | null = null;

export function loadFineVectors(): Promise<HexFineVectors> {
    if (!fineVectorsPromise) {
        fineVectorsPromise = (async () => {
            const response = await fetch('/data/hex-vector-10m.bin');
            if (!response.ok) throw new Error('Hex fine vector bundle unavailable');
            return decodeFineVectorsBin(await response.arrayBuffer());
        })().catch((error) => {
            fineVectorsPromise = null;
            throw error;
        });
    }
    return fineVectorsPromise;
}

/**
 * Builds a dynamic lookup for level 7 (~2.4 km) or 8 (~900 m) from level 6's
 * compacted hierarchy plus 1:10m country vector polygons along coastlines and borders.
 */
export function buildFineDetailLookup(res: 7 | 8, level6: HexDetailLookup, vectors: HexFineVectors): HexDetailLookup {
    const cache = new Map<string, string | null>();
    const countryAt = (cell: string): string | undefined => {
        const hit = cache.get(cell);
        if (hit !== undefined) return hit ?? undefined;
        const r = getResolution(cell);
        for (let k = Math.min(r, 5); k >= 0; k--) {
            const coarse = level6.compact.get(k === r ? cell : cellToParent(cell, k));
            if (coarse !== undefined) {
                cache.set(cell, coarse);
                return coarse;
            }
        }
        const [lat, lon] = cellToLatLng(cell);
        const code = vectors.countryAtLatLon(lat, lon);
        cache.set(cell, code ?? null);
        return code;
    };
    return {
        res,
        compact: level6.compact,
        countryAt,
    };
}

/**
 * Builds a dynamic patch index and on-demand synthesizer for level 7 or 8 from
 * level 6's patches and the 1:10m vector bundle.
 */
export function buildFineDetailLevel(res: 7 | 8, level6: HexDetailLevel, vectors: HexFineVectors): HexDetailLevel {
    const lookup = buildFineDetailLookup(res, level6, vectors);
    const patchRes = patchResFor(res);
    const patches = new Map<string, [string, string][]>();
    const add = (pKey: string, cell: string, code: string) => {
        let list = patches.get(pKey);
        if (!list) {
            list = [];
            patches.set(pKey, list);
        }
        list.push([cell, code]);
    };
    for (const entries of level6.patches.values()) {
        for (const [cell, code] of entries) {
            const r = getResolution(cell);
            if (r < patchRes) {
                for (const child of cellToChildren(cell, patchRes)) add(child, child, code);
            } else {
                const pKey = r === patchRes ? cell : cellToParent(cell, patchRes);
                add(pKey, cell, code);
            }
        }
    }
    return {
        res,
        compact: lookup.compact,
        countryAt: lookup.countryAt,
        patches,
        vectors,
    };
}

/** The whole level, patches and all: for the worker. */
export function loadDetailLevel(res: DetailRes): Promise<HexDetailLevel> {
    if (res >= 7) {
        let promise = levelPromises.get(res);
        if (!promise) {
            promise = Promise.all([loadDetailLevel(6), loadFineVectors()])
                .then(([l6, vectors]) => buildFineDetailLevel(res as 7 | 8, l6, vectors))
                .catch((error) => {
                    levelPromises.delete(res);
                    throw error;
                });
            levelPromises.set(res, promise);
        }
        return promise;
    }
    return cached(levelPromises, res, decodeDetailLevelBin, buildDetailLevel);
}

/** Only the country lookup: for the page, where cutting the level into patches would stall a frame. */
export function loadDetailLookup(res: DetailRes): Promise<HexDetailLookup> {
    if (res >= 7) {
        let promise = lookupPromises.get(res);
        if (!promise) {
            promise = Promise.all([loadDetailLookup(6), loadFineVectors()])
                .then(([l6, vectors]) => buildFineDetailLookup(res as 7 | 8, l6, vectors))
                .catch((error) => {
                    lookupPromises.delete(res);
                    throw error;
                });
            lookupPromises.set(res, promise);
        }
        return promise;
    }
    return cached(lookupPromises, res, decodeDetailLookupBin, buildDetailLookup);
}

/** The country a cell of this level belongs to, or undefined at sea. */
export function codeOf(level: HexDetailLookup, cell: string): string | undefined {
    if (level.countryAt) return level.countryAt(cell);
    const res = getResolution(cell);
    for (let r = res; r >= 0; r--) {
        const code = level.compact.get(r === res ? cell : cellToParent(cell, r));
        if (code !== undefined) return code;
    }
    return undefined;
}

/** How far a cell must wait into the morph, as `hideBelow`, from its corners in degrees. */
function hideFor(projection: MapProjection, corners: number[][]): number {
    let minLon = Infinity;
    let maxLon = -Infinity;
    const sinMin = Math.sin(projection.minLat);
    const sinMax = Math.sin(projection.maxLat);
    let beyond = false;
    for (const [lat, lon] of corners) {
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
        const s = Math.sin((lat * Math.PI) / 180);
        if (s < sinMin || s > sinMax) beyond = true;
    }
    if (beyond) return HIDE_BEYOND_CUT;
    return maxLon - minLon > 180 ? HIDE_ACROSS_ANTIMERIDIAN : 0;
}

/** As `hideFor`, for a single cell. */
export function cellHideBelow(projection: MapProjection, cell: string): number {
    return hideFor(projection, cellToBoundary(cell));
}

/**
 * Every land cell of one patch, as GPU-ready arrays in `projection`, with its
 * coastlines and borders. A border with a cell in the next patch is drawn
 * from both sides, which the renderer's MAX blending makes one line.
 */
export function buildPatch(level: HexDetailLevel, key: string, projection: MapProjection): HexPatch {
    const res = level.res;
    const h3: string[] = [];
    const codes: string[] = [];
    const checkBorders: boolean[] = [];
    let localPolys: number[] | null = null;

    if (level.vectors) {
        const entries = level.patches.get(key) ?? [];
        const interiorParent6 = new Set<string>();
        for (const [cell, code] of entries) {
            const r = getResolution(cell);
            if (r <= 5) {
                for (const c6 of cellToChildren(cell, 6)) interiorParent6.add(c6);
                const ring = gridDisk(cell, 1);
                const strictlyInterior = ring.every((nb) => nb === cell || level.compact.get(nb) === code);
                for (const child of cellToChildren(cell, res)) {
                    h3.push(child);
                    codes.push(code);
                    checkBorders.push(!strictlyInterior);
                }
            }
        }
        const all6 = cellToChildren(key, 6);
        const fringe6 = all6.filter((c6) => !interiorParent6.has(c6));
        if (fringe6.length > 0) {
            const patchBoundary = cellToBoundary(key);
            let minLat = Infinity;
            let maxLat = -Infinity;
            let minLon = Infinity;
            let maxLon = -Infinity;
            for (const [lat, lon] of patchBoundary) {
                if (lat < minLat) minLat = lat;
                if (lat > maxLat) maxLat = lat;
                if (lon < minLon) minLon = lon;
                if (lon > maxLon) maxLon = lon;
            }
            const padLat = res === 7 ? 0.35 : 0.18;
            const padLon = res === 7 ? 0.65 : 0.35;
            localPolys = level.vectors.polysInBbox(minLon - padLon, minLat - padLat, maxLon + padLon, maxLat + padLat);
            if (localPolys.length > 0) {
                for (const c6 of fringe6) {
                    for (const child of cellToChildren(c6, res)) {
                        const [lat, lon] = cellToLatLng(child);
                        const code = level.vectors.countryAtLatLonInPolys(lat, lon, localPolys);
                        if (code) {
                            h3.push(child);
                            codes.push(code);
                            checkBorders.push(true);
                        }
                    }
                }
            }
        }
    } else {
        for (const [cell, code] of level.patches.get(key) ?? []) {
            const r = getResolution(cell);
            if (r === res) {
                h3.push(cell);
                codes.push(code);
                checkBorders.push(true);
            } else {
                for (const child of cellToChildren(cell, res)) {
                    h3.push(child);
                    codes.push(code);
                    checkBorders.push(true);
                }
            }
        }
    }
    const count = h3.length;
    const boundaries = h3.map((cell) => cellToBoundary(cell));
    let corners = 0;
    for (const b of boundaries) corners += b.length;
    const centre3 = new Float32Array(count * 3);
    const centre2 = new Float32Array(count * 2);
    const cornerStart = new Uint32Array(count + 1);
    const corner3 = new Float32Array(corners * 3);
    const corner2 = new Float32Array(corners * 2);
    const hide = new Float32Array(count);
    let k = 0;
    for (let i = 0; i < count; i++) {
        const [lat, lon] = cellToLatLng(h3[i]);
        const c = degToUnit(lat, lon);
        centre3[i * 3] = c.unit.ux;
        centre3[i * 3 + 1] = c.unit.uy;
        centre3[i * 3 + 2] = c.unit.uz;
        const f = projection.project(c.lon, c.lat);
        centre2[i * 2] = f.nx;
        centre2[i * 2 + 1] = f.ny;
        hide[i] = hideFor(projection, boundaries[i]);
        cornerStart[i] = k;
        for (const [vLat, vLon] of boundaries[i]) {
            const v = degToUnit(vLat, vLon);
            corner3[k * 3] = v.unit.ux;
            corner3[k * 3 + 1] = v.unit.uy;
            corner3[k * 3 + 2] = v.unit.uz;
            const vf = projection.project(v.lon, v.lat);
            corner2[k * 2] = vf.nx;
            corner2[k * 2 + 1] = vf.ny;
            k++;
        }
    }
    cornerStart[count] = k;

    const b3: number[] = [];
    const b2: number[] = [];
    const bHide: number[] = [];
    const borderCountries: number[] = [];
    const prebaked = level.prebakedEdges?.get(key);
    if (prebaked) {
        for (let e = 0; e < prebaked.length; e += 4) {
            const edge = splitLongToHex(prebaked[e], prebaked[e + 1]);
            const pts = directedEdgeToBoundary(edge);
            if (pts.length < 2) continue;
            const cellsWord = prebaked[e + 2];
            const cellIdx = cellsWord & 0xffff;
            const localNb = (cellsWord >>> 16) & 0xffff;
            const countriesWord = prebaked[e + 3];
            const c1 = countriesWord & 0xffff;
            const c2 = (countriesWord >>> 16) & 0xffff;
            const a = degToUnit(pts[0][0], pts[0][1]);
            const b = degToUnit(pts[pts.length - 1][0], pts[pts.length - 1][1]);
            const fa = projection.project(a.lon, a.lat);
            const fb = projection.project(b.lon, b.lat);
            b3.push(a.unit.ux, a.unit.uy, a.unit.uz, b.unit.ux, b.unit.uy, b.unit.uz);
            b2.push(fa.nx, fa.ny, fb.nx, fb.ny);
            borderCountries.push(c1, c2);
            bHide.push(Math.max(hide[cellIdx] ?? 0, localNb !== 0xffff ? (hide[localNb] ?? 0) : 0, hideFor(projection, pts)));
        }
    } else {
        const indexByH3 = new Map<string, number>();
        h3.forEach((cell, i) => indexByH3.set(cell, i));
        const neighborCode = (nb: string): string | undefined => {
            if (level.vectors && localPolys) {
                for (let r = 5; r >= 0; r--) {
                    const coarse = level.compact.get(cellToParent(nb, r));
                    if (coarse !== undefined) return coarse;
                }
                if (localPolys.length === 0) return undefined;
                const [lat, lon] = cellToLatLng(nb);
                return level.vectors.countryAtLatLonInPolys(lat, lon, localPolys);
            }
            return codeOf(level, nb);
        };
        for (let i = 0; i < count; i++) {
            if (!checkBorders[i]) continue;
            const cell = h3[i];
            const code = codes[i];
            for (const nb of gridDisk(cell, 1)) {
                if (nb === cell) continue;
                const local = indexByH3.get(nb);
                const nbCode = local !== undefined ? codes[local] : neighborCode(nb);
                if (nbCode === code) continue;
                // Two cells of this patch share the edge: draw it once.
                if (local !== undefined && nb < cell) continue;
                try {
                    const pts = directedEdgeToBoundary(cellsToDirectedEdge(cell, nb));
                    if (pts.length < 2) continue;
                    const a = degToUnit(pts[0][0], pts[0][1]);
                    const b = degToUnit(pts[pts.length - 1][0], pts[pts.length - 1][1]);
                    const fa = projection.project(a.lon, a.lat);
                    const fb = projection.project(b.lon, b.lat);
                    b3.push(a.unit.ux, a.unit.uy, a.unit.uz, b.unit.ux, b.unit.uy, b.unit.uz);
                    b2.push(fa.nx, fa.ny, fb.nx, fb.ny);
                    borderCountries.push(countryStyleIndex(code), countryStyleIndex(nbCode));
                    bHide.push(Math.max(hide[i], local !== undefined ? hide[local] : 0, hideFor(projection, pts)));
                } catch {
                    // Not neighbours after all (a pentagon's missing edge).
                }
            }
        }
    }

    // Bound the actual mesh once in the worker. The wider prefetch margin also
    // includes patches that never need a draw call at the current camera angle.
    const [patchLat, patchLon] = cellToLatLng(key);
    const center = degToUnit(patchLat, patchLon).unit;
    let radiusSq = 0;
    for (const points of [centre3, corner3, b3]) {
        for (let i = 0; i < points.length; i += 3) {
            const dx = points[i] - center.ux;
            const dy = points[i + 1] - center.uy;
            const dz = points[i + 2] - center.uz;
            radiusSq = Math.max(radiusSq, dx * dx + dy * dy + dz * dz);
        }
    }
    return {
        key,
        res,
        projection: projection.id,
        h3,
        codes,
        data: {
            count,
            globeBounds: { center, radius: Math.sqrt(radiusSq) },
            centre3,
            centre2,
            cornerStart,
            corner3,
            corner2,
            hide,
            borderCount: bHide.length,
            border3: new Float32Array(b3),
            border2: new Float32Array(b2),
            borderHide: new Float32Array(bHide),
            borderCountries: new Uint16Array(borderCountries),
        },
    };
}

/**
 * The cell for a city at this level: the one under it if it is the city's
 * country's, or else the nearest of that country's within a few rings (a
 * coastal city whose own cell is mostly sea).
 */
export function resolveDetailCityHex(
    latDeg: number,
    lonDeg: number,
    level: HexDetailLookup,
    countryCode?: string,
): string | null {
    const exact = latLngToCell(latDeg, lonDeg, level.res);
    const exactCode = codeOf(level, exact);
    if (!countryCode) return exactCode ? exact : null;
    if (exactCode === countryCode) return exact;
    const target = degToUnit(latDeg, lonDeg).unit;
    for (let ring = 1; ring <= 4; ring++) {
        let best: string | null = null;
        let bestDot = -Infinity;
        for (const cell of gridDisk(exact, ring)) {
            if (codeOf(level, cell) !== countryCode) continue;
            const [lat, lon] = cellToLatLng(cell);
            const u = degToUnit(lat, lon).unit;
            const dot = u.ux * target.ux + u.uy * target.uy + u.uz * target.uz;
            if (dot > bestDot) {
                bestDot = dot;
                best = cell;
            }
        }
        if (best) return best;
    }
    return null;
}

/** As `hexAtPoint`, for a detail level: the land cell under a point, or the nearest within `ring`. */
export function detailHexAtPoint(
    latDeg: number,
    lonDeg: number,
    level: HexDetailLookup,
    ring: number,
    drawn: (cell: string) => boolean,
): string | null {
    const exact = latLngToCell(latDeg, lonDeg, level.res);
    if (codeOf(level, exact) !== undefined && drawn(exact)) return exact;
    if (ring <= 0) return null;
    const target = degToUnit(latDeg, lonDeg).unit;
    let best: string | null = null;
    let bestDot = -Infinity;
    for (const cell of gridDisk(exact, ring)) {
        if (codeOf(level, cell) === undefined || !drawn(cell)) continue;
        const [lat, lon] = cellToLatLng(cell);
        const u = degToUnit(lat, lon).unit;
        const dot = u.ux * target.ux + u.uy * target.uy + u.uz * target.uz;
        if (dot > bestDot) {
            bestDot = dot;
            best = cell;
        }
    }
    return best;
}

/** One cell of any level in the shape the base level's cells have, for the selection outline. */
export function hexCellOf(cell: string, projection: MapProjection, code = ''): HexCell {
    const [lat, lon] = cellToLatLng(cell);
    const centre = degToUnit(lat, lon);
    const boundary = cellToBoundary(cell);
    const corners = boundary.map(([vLat, vLon]) => degToUnit(vLat, vLon));
    let minLon = Infinity;
    let maxLon = -Infinity;
    for (const c of corners) {
        minLon = Math.min(minLon, c.lon);
        maxLon = Math.max(maxLon, c.lon);
    }
    return {
        index: -1,
        h3Index: cell,
        code,
        lat: centre.lat,
        lon: centre.lon,
        center3d: centre.unit,
        center2d: projection.project(centre.lon, centre.lat),
        verts3d: corners.map((c) => c.unit),
        verts2d: corners.map((c) => projection.project(c.lon, c.lat)),
        crossesAntimeridian: maxLon - minLon > Math.PI,
        hideBelow: hideFor(projection, boundary),
    };
}
