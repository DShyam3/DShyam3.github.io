import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { VectorTile } from '@mapbox/vector-tile';
import { cellToChildren, cellToLatLng, cellToParent, gridDisk, latLngToCell } from 'h3-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { HexGlRenderer } from './hexGlRenderer';
import type { PatchBuilt } from './hexPatchWorker';

type Ring = [x: number, y: number][];
type Polygon = { kind?: string; rings: Ring[] };

const file = (path: string) => {
    const bytes = readFileSync(resolve(__dirname, '../../../public', path.slice(1)));
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
};

/** A map tile with these polygons in its layers, in 2,048ths of the tile. */
const tileOf = (layers: Record<string, Polygon[]>) => ({
    layers: Object.fromEntries(Object.entries(layers).map(([id, polygons]) => [id, {
        length: polygons.length,
        extent: 2048,
        feature: (i: number) => ({
            type: 3,
            properties: { kind: polygons[i].kind },
            loadGeometry: () => polygons[i].rings.map(ring => [...ring, ring[0]].map(([x, y]) => ({ x, y }))),
        }),
    }])),
}) as unknown as VectorTile;

const square = (from: number, to: number): Ring => [[from, from], [to, from], [to, to], [from, to]];

/** South Mumbai: the sea of tile 10/719/457, with a rough outline of the peninsula left out of it. */
const MUMBAI = '10/719/457';
const peninsula: Ring = [
    [190, 0], [152, 123], [106, 186], [110, 243], [204, 147], [258, 176], [291, 231], [289, 284], [259, 331], [303, 366], [252, 374], [178, 436],
    [202, 535], [256, 481], [260, 440], [302, 440], [354, 344], [390, 316], [393, 282], [428, 153], [446, 0],
];
const mumbai = tileOf({ ocean: [{ rings: [square(0, 2048), peninsula] }] });
/** The Prince of Wales Museum, the Town Hall and the main station, which the 1:10m outline of India leaves in the harbour. */
const FORT: [number, number][] = [[18.9269, 72.8327], [18.9316, 72.8361], [18.9398, 72.8355]];
const HARBOUR: [number, number] = [18.92, 72.87];
const OPEN_SEA: [number, number] = [18.93, 72.79];

let coast: typeof import('./hexCoast');
let detail: typeof import('./hexDetail');

beforeEach(async () => {
    // Each test starts with no tiles loaded.
    vi.resetModules();
    coast = await import('./hexCoast');
    detail = await import('./hexDetail');
});

const levelOf = (res: 8 | 9 | 10) => detail.buildFineDetailLevel(
    res as 8,
    detail.decodeDetailLevelBin(file('/data/hex-map-v2-r6.bin')),
    detail.decodeFineVectorsBin(file('/data/hex-vector-10m.bin')),
);

describe('a coast the outlines miss', () => {
    it.each([9, 10] as const)('puts hexes under South Mumbai at level %i, and none on the sea around it', async (res) => {
        const { getMapProjection } = await import('@/lib/mapProjections');
        const level = levelOf(res);
        const codeAt = (point: [number, number]) => detail.codeOf(level, latLngToCell(...point, res));
        const patchAt = (point: [number, number]) =>
            detail.buildPatch(level, latLngToCell(...point, detail.patchResFor(res)), getMapProjection('equal-earth'));
        // Asked for before the tile is here, so a remembered answer must not outlive it.
        expect(FORT.map(codeAt)).toEqual([undefined, undefined, undefined]);
        const before = [patchAt(FORT[0]), patchAt(HARBOUR), patchAt(OPEN_SEA)];

        coast.addCoastTile(MUMBAI, coast.coastIn(mumbai)!);
        expect(FORT.map(codeAt)).toEqual(['IN', 'IN', 'IN']);
        expect(codeAt(HARBOUR)).toBeUndefined();
        expect(codeAt(OPEN_SEA)).toBeUndefined();

        const [fort, harbour, sea] = [patchAt(FORT[0]), patchAt(HARBOUR), patchAt(OPEN_SEA)];
        expect(fort.h3).toContain(latLngToCell(...FORT[0], res));
        expect(fort.data.count).toBeGreaterThan(before[0].data.count);
        expect(fort.h3).toEqual(expect.arrayContaining(before[0].h3));
        for (const [patch, point, old] of [[harbour, HARBOUR, before[1]], [sea, OPEN_SEA, before[2]]] as const) {
            const near = new Set(gridDisk(latLngToCell(...point, res), 2));
            expect(patch.h3.filter(cell => near.has(cell))).toEqual([]);
            expect(patch.data.count).toBe(old.data.count);
        }
    });

    it('leaves 1 km hexes as they are', () => {
        coast.addCoastTile(MUMBAI, coast.coastIn(mumbai)!);
        expect(detail.codeOf(levelOf(8), latLngToCell(...FORT[0], 8))).toBeUndefined();
    });

    it('has no hexes on the open ocean, with or without a tile', () => {
        const level = levelOf(9);
        const cells = gridDisk(latLngToCell(30, -40, 9), 5);
        const codes = () => new Set(cells.map(cell => detail.codeOf(level, cell)));
        expect(codes()).toEqual(new Set([undefined]));
        // Even under a tile that wrongly calls it dry: no country is near.
        coast.addCoastTile(coast.coastTileAt(30, -40), coast.coastIn(tileOf({ land: [] }))!);
        expect(codes()).toEqual(new Set([undefined]));
    });
});

describe('coastIn', () => {
    /** Whether a tile in Mumbai's place gives land out in the harbour, well inside it. */
    const givesLand = (tile: VectorTile) => {
        const read = coast.coastIn(tile);
        if (read) coast.addCoastTile(MUMBAI, read);
        const [lat, lon] = HARBOUR;
        const vectors = detail.decodeFineVectorsBin(file('/data/hex-vector-10m.bin'));
        expect(vectors.countryAtLatLon(lat, lon)).toBeUndefined();
        return coast.withCoast(vectors).countryAtLatLon(lat, lon) === 'IN';
    };

    it('takes a lagoon for water, but not a glacier', () => {
        expect(givesLand(tileOf({ land: [] }))).toBe(true);
        expect(givesLand(tileOf({ land: [], water_polygons: [{ kind: 'water', rings: [square(0, 2048)] }] }))).toBe(false);
        expect(givesLand(tileOf({ land: [], water_polygons: [{ kind: 'glacier', rings: [square(0, 2048)] }] }))).toBe(true);
    });

    it('keeps water where two polygons overlap, and land in a hole', () => {
        const overlapping = [{ rings: [square(0, 2048)] }, { rings: [square(100, 2000)] }];
        expect(givesLand(tileOf({ ocean: overlapping }))).toBe(false);
        expect(givesLand(tileOf({ ocean: [{ rings: [square(0, 2048), square(100, 2000).reverse()] }] }))).toBe(true);
    });

    it('has no land down the edge two sea tiles share', () => {
        const sea = coast.coastIn(tileOf({ ocean: [{ rings: [square(0, 2048)] }] }))!;
        for (const key of ['10/718/457', MUMBAI]) coast.addCoastTile(key, sea);
        const outlines = coast.withCoast(detail.decodeFineVectorsBin(file('/data/hex-vector-10m.bin')));
        const edge = (719 / 1024) * 360 - 180;
        for (const off of [-1e-4, -1e-5, 0, 1e-5, 1e-4]) expect(outlines.countryAtLatLon(18.69, edge + off)).toBeUndefined();
    });

    it('makes nothing of an empty tile', () => {
        expect(coast.coastIn(tileOf({}))).toBeNull();
    });
});

it('gives land the outlines miss to the nearest country, and none to a far one', () => {
    const vectors = detail.decodeFineVectorsBin(file('/data/hex-vector-10m.bin'));
    expect(vectors.nearestCountry(51.1, 1.42)).toBe('GB');
    expect(vectors.nearestCountry(50.95, 1.75)).toBe('FR');
    expect(vectors.nearestCountry(30, -40)).toBeUndefined();
});

it('draws land wherever the page finds it, out to the furthest it looks', async () => {
    const { getMapProjection } = await import('@/lib/mapProjections');
    const level = levelOf(10);
    // Off Bergen, where a patch's own outlines are as far off as they can be.
    const key = cellToParent('8a09819b1007fff', detail.patchResFor(10));
    const [lat, lon] = cellToLatLng(key);
    coast.addCoastTile(coast.coastTileAt(lat, lon), coast.coastIn(tileOf({ land: [] }))!);
    const found = cellToChildren(key, 10).filter(cell => detail.codeOf(level, cell));
    expect(found.length).toBeGreaterThan(0);
    expect(new Set(detail.buildPatch(level, key, getMapProjection('equal-earth')).h3)).toEqual(new Set(found));
});

it('keeps every tile of a long visit, as each is only loaded once', () => {
    const level = levelOf(9);
    coast.addCoastTile(MUMBAI, coast.coastIn(mumbai)!);
    for (let x = 0; x < 200; x++) coast.addCoastTile(`10/${x}/500`, coast.coastIn(tileOf({ land: [] }))!);
    expect(detail.codeOf(level, latLngToCell(...FORT[0], 9))).toBe('IN');
});

it('reads the coast from a place name tile and hands it to each patch worker until the map goes', async () => {
    const posts: { type: string; key?: string }[] = [];
    vi.doMock('@mapbox/vector-tile', () => ({ VectorTile: class { layers = mumbai.layers; } }));
    vi.stubGlobal('fetch', async (path: string) => ({ ok: true, arrayBuffer: async () => (path.startsWith('/') ? file(path) : new ArrayBuffer(0)) }));
    const removed: string[] = [];
    let worker: { onmessage?: (_: { data: unknown }) => void } = {};
    vi.stubGlobal('Worker', function () {
        return worker = { postMessage: (message: { type: string }) => posts.push(message), terminate() {} } as typeof worker;
    });
    try {
        const [{ loadPlaces }, { HexLevels }, { decodeHexTierBin, hexSpacingRad }, { getMapProjection }] = await Promise.all([
            import('./localPlaces'), import('./hexLevels'), import('./hexMapData'), import('@/lib/mapProjections'),
        ]);
        const coasts = () => posts.filter(({ type }) => type === 'coast').map(({ key }) => key);
        const levels = new HexLevels();
        const changed = vi.fn();
        levels.setOnChange(changed);
        const tier = decodeHexTierBin(file('/data/hex-map-v2-r3.bin'));
        levels.reset({ addPatch() {}, hasPatch: () => true, removePatch: (key: string) => removed.push(key), setPatchStyles() {} } as unknown as HexGlRenderer, tier, getMapProjection('equal-earth'));
        const radius = 10 / hexSpacingRad(9);
        const view = { width: 800, height: 600, dpr: 1, radius, progress: 1, flatW: 0, flatH: 0, flatX: 0, flatY: 0, cosRot: 1, sinRot: 0, cosLat: 1, sinLat: 0 };
        const frame = () => levels.frame(view, 16, radius, { version: 1, base: new Uint8Array(tier.cells.length), detail: () => undefined });
        frame();
        await vi.waitFor(() => expect(levels.level(9)).toBeDefined(), { timeout: 5000 });
        const before = levels.level(9);

        // A coarser tile draws the coast too roughly to use.
        await loadPlaces('9/359/228', new AbortController().signal);
        expect(coasts()).toEqual([]);
        changed.mockClear();
        await loadPlaces(MUMBAI, new AbortController().signal);
        expect(coasts()).toEqual([MUMBAI]);
        // A new object, so visited cities are placed again, and a frame to draw them.
        expect(levels.level(9)).not.toBe(before);
        expect(changed).toHaveBeenCalled();

        for (const res of [8, 9]) worker.onmessage!({ data: { type: 'built', res, projection: 'equal-earth', key: 'old', h3: [], data: {} } });
        levels.dispose();
        await loadPlaces(MUMBAI, new AbortController().signal);
        expect(coasts()).toEqual([MUMBAI]);

        // The next worker is told of the coast, and asked again for patches it could not mend.
        removed.length = 0;
        frame();
        expect(coasts()).toEqual([MUMBAI, MUMBAI]);
        expect(removed).toEqual(['9:old']);
        levels.dispose();
    } finally {
        vi.doUnmock('@mapbox/vector-tile');
        vi.unstubAllGlobals();
    }
}, 20_000);

it('tells a late listener of the tiles already here, until it stops', () => {
    const tile = coast.coastIn(mumbai)!;
    coast.addCoastTile(MUMBAI, tile);
    const heard = vi.fn();
    const stop = coast.onCoastTile(heard);
    expect(heard.mock.calls).toEqual([[MUMBAI, tile]]);
    stop();
    coast.addCoastTile(MUMBAI, tile);
    expect(heard).toHaveBeenCalledTimes(1);
});

it('sends a built patch again only when its coast changed and the page still has it', async () => {
    const sent: PatchBuilt[] = [];
    const scope = { postMessage: (message: PatchBuilt) => sent.push(message), onmessage: (_: { data: unknown }) => {} };
    vi.stubGlobal('self', scope);
    vi.stubGlobal('fetch', async (path: string) => ({ ok: true, arrayBuffer: async () => file(path) }));
    try {
        await import('./hexPatchWorker');
        const fort = latLngToCell(...FORT[0], detail.patchResFor(9));
        const sea = latLngToCell(...OPEN_SEA, detail.patchResFor(9));
        const inland = latLngToCell(21.15, 79.09, detail.patchResFor(9));
        const post = async (data: unknown, expected = 0) => {
            sent.length = 0;
            scope.onmessage({ data });
            await vi.waitFor(() => expect(sent.length).toBeGreaterThanOrEqual(expected), { timeout: 5_000 });
            // Long enough for one that should not have been sent to arrive.
            await new Promise(done => setTimeout(done, 50));
            return sent.map(({ key }) => key);
        };
        const want = { type: 'want', projection: 'equal-earth', patches: [[9, fort], [9, sea], [9, inland]] };
        const tile = coast.coastIn(mumbai)!;

        expect(await post(want, 3)).toEqual([fort, sea, inland]);
        const cells = sent[0].h3.length;
        expect(await post({ type: 'coast', key: MUMBAI, tile }, 1)).toEqual([fort]);
        expect(sent[0].h3.length).toBeGreaterThan(cells);
        expect(sent[0].h3.every(cell => cellToParent(cell, detail.patchResFor(9)) === fort)).toBe(true);
        expect(await post({ type: 'coast', key: MUMBAI, tile })).toEqual([]);

        // Dropped by the page: not sent until it is asked for.
        await post({ type: 'forget', res: 9, projection: 'equal-earth', keys: [fort] });
        expect(await post({ type: 'coast', key: MUMBAI, tile })).toEqual([]);
        expect(await post(want, 1)).toEqual([fort]);
    } finally {
        vi.unstubAllGlobals();
    }
}, 20_000);
