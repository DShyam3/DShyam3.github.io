import type { VectorTile } from '@mapbox/vector-tile';
import { cellToBoundary, cellToLatLng, gridDisk, latLngToCell } from 'h3-js';
import { expect, it } from 'vitest';
import { lineWeight, STREET_ZOOM, streetIn, streetsIn, tileKeys, type StreetLine } from './hexStreets';
import { latToMercatorY, lonToMercatorX } from './slippyTileAtlas';

const rad = Math.PI / 180;
const onMap = ([lat, lon]: [number, number]) => ({ x: lonToMercatorX(lon * rad, STREET_ZOOM), y: latToMercatorY(lat * rad, STREET_ZOOM) });
const line = (name: string, places: [number, number][], weight = 1): StreetLine => ({ name, weight, points: places.map(onMap) });

it('names a hex by the street with the most length inside it, at any latitude', () => {
    for (const [lat, lon] of [[51.5362, -0.103], [12.9719, 77.6412], [-33.87, 151.21], [69.65, 18.96], [-16.8, 179.9999]]) {
        for (const res of [9, 10]) {
            const cell = latLngToCell(lat, lon, res);
            const [cLat, cLon] = cellToLatLng(cell);
            const corners = cellToBoundary(cell);
            const at = (corner: number, share: number): [number, number] => {
                const east = corners[corner][1] + 360 * Math.round((cLon - corners[corner][1]) / 360);
                return [cLat + (corners[corner][0] - cLat) * share, cLon + (east - cLon) * share];
            };
            const lines = [
                // Far longer, but none of it inside.
                line('Outside', [at(0, 1.2), at(0, 9)]),
                line('Through', [at(1, 3), at(4, 3)]),
                // Two pieces, shorter together until a third joins them.
                line('Part', [at(2, 0.1), at(2, 5)]),
                line('Part', [at(5, 0.6), at(5, 5)]),
            ];
            expect(streetIn(lines, cell)).toBe('Through');
            expect(streetIn([...lines, line('Part', [at(5, 0.9), at(2, 0.9)])], cell)).toBe('Part');
            expect(streetIn([lines[0]], cell)).toBeUndefined();
            // A footpath needs four times a road's length to take the name from it.
            expect(streetIn([line('Road', [at(1, 0.3), at(4, 0.3)]), line('Path', [at(1, 1), at(4, 1)], 0.25)], cell)).toBe('Road');
        }
    }
});

it('measures the length inside as sampling the hex does', () => {
    const cell = latLngToCell(51.5362, -0.103, 10);
    const [lat, lon] = cellToLatLng(cell);
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
    for (let round = 0; round < 20; round++) {
        const lines: StreetLine[] = [];
        const sampled = ['A', 'B'].map((name) => {
            const from: [number, number] = [lat + random() * 0.003, lon + random() * 0.005];
            const to: [number, number] = [lat + random() * 0.003, lon + random() * 0.005];
            lines.push(line(name, [from, to]));
            const length = Math.hypot(to[0] - from[0], (to[1] - from[1]) * Math.cos(lat * rad));
            let hits = 0;
            for (let i = 0; i < 1000; i++) {
                const t = (i + 0.5) / 1000;
                if (latLngToCell(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, 10) === cell) hits++;
            }
            return (hits / 1000) * length;
        });
        if (Math.max(...sampled) === 0) expect(streetIn(lines, cell)).toBeUndefined();
        else if (Math.abs(sampled[0] - sampled[1]) > 0.00002) expect(streetIn(lines, cell)).toBe(sampled[0] > sampled[1] ? 'A' : 'B');
    }
});

it('reads a hex on a tile edge from both tiles', () => {
    const cell = gridDisk(latLngToCell(51.5362, -0.103, 9), 6).find(c => tileKeys(cellToBoundary(c), STREET_ZOOM).length === 2)!;
    const keys = tileKeys(cellToBoundary(cell), STREET_ZOOM);
    const [x0, y0] = keys[0].split('/').slice(1).map(Number);
    const [x1, y1] = keys[1].split('/').slice(1).map(Number);
    const middle = onMap(cellToLatLng(cell) as [number, number]);
    const other = Math.floor(middle.x) === x0 && Math.floor(middle.y) === y0 ? keys[1] : keys[0];
    // One road across the whole tile on the far side of the edge, just over it, and nothing in the tile the middle is in.
    const tile = (key: string) => {
        const points = x0 !== x1
            ? [0, 4096].map(y => ({ x: key.endsWith(`/${Math.min(x0, x1)}/${y0}`) ? 4095 : 1, y }))
            : [0, 4096].map(x => ({ x, y: key.endsWith(`/${Math.min(y0, y1)}`) ? 4095 : 1 }));
        const feature = { type: 2, properties: { kind: 'residential', name: 'Over the edge' }, loadGeometry: () => [points] };
        return { layers: key === other ? { street_labels: { length: 1, extent: 4096, feature: () => feature } } : {} } as unknown as VectorTile;
    };
    expect(streetIn(keys.flatMap(key => streetsIn(tile(key), key)), cell)).toBe('Over the edge');
});

it('reads streets from both sides of the date line', () => {
    // The hexes most evenly split by it, so that a line across the middle has a part on both sides.
    const offset = (cell: string) => 180 - Math.abs(cellToLatLng(cell)[1]);
    const across = gridDisk(latLngToCell(-16.8, 180, 9), 10).sort((a, b) => offset(a) - offset(b)).slice(0, 4);
    for (const cell of across) {
        for (const key of tileKeys(cellToBoundary(cell), STREET_ZOOM)) expect(['0', '16383']).toContain(key.split('/')[1]);
        const [lat] = cellToLatLng(cell);
        // As each tile has it: x from 0 on the far side, up to 16384 on the near one.
        const y = onMap([lat, 0]).y;
        for (const x of [0, 16383]) expect(streetIn([{ name: 'Lovonivonu Road', weight: 1, points: [{ x, y }, { x: x + 1, y }] }], cell)).toBe('Lovonivonu Road');
    }
});

it('counts roads over paths, both over tunnels and rivers, and railways not at all', () => {
    expect(lineWeight('residential', 'Pond Lane')).toBeGreaterThan(lineWeight('footway', 'Broad Walk'));
    for (const name of ['Sydney Harbour Tunnel', 'Elbtunnel', "Tunnel d'Orléans", 'Tunnel de Bicêtre', 'Túnel Rebouças']) {
        expect(lineWeight('footway', 'Broad Walk')).toBeGreaterThan(lineWeight('motorway', name));
    }
    expect(lineWeight('residential', 'Tunnel Avenue')).toBe(1);
    expect(lineWeight('residential', 'Tunnel Drive')).toBe(1);
    expect(lineWeight('river', 'Thames', true)).toBeGreaterThan(0);
    for (const kind of ['rail', 'light_rail', 'subway', 'tram', 'narrow_gauge']) expect(lineWeight(kind, 'Northern Line')).toBe(0);
});
