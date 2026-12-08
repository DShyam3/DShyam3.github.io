import { describe, expect, it } from 'vitest';
import { DEFAULT_MAP_PROJECTION, getMapProjection } from '@/lib/mapProjections';
import type { GlobeView } from './globeProjection';
import { buildOceanMeshData } from './hexGlRenderer';
import { isPerPixelTileSurface, surfaceColorLegend, surfaceStyleId } from './mapSurface';
import { SlippyTileAtlas, latToMercatorY, lonToMercatorX } from './slippyTileAtlas';

describe('SlippyTileAtlas viewport coverage', () => {
    it('centers the 6x6 tile window across high-latitude viewports without cutting off the right edge', () => {
        const atlas = new SlippyTileAtlas(() => {});
        const projection = getMapProjection(DEFAULT_MAP_PROJECTION);
        // Simulate a 1280x720 viewport zoomed into Basingstoke, UK (~51.26°N, -1.08°W) in 3D globe mode.
        const lat = (51.26 * Math.PI) / 180;
        const lon = (-1.08 * Math.PI) / 180;
        const view: GlobeView = {
            width: 1280,
            height: 720,
            dpr: 2,
            radius: 320 * 48,
            cosRot: Math.cos(lon),
            sinRot: Math.sin(lon),
            cosLat: Math.cos(-lat),
            sinLat: Math.sin(-lat),
            flatW: 1280 * 48,
            flatH: 640 * 48,
            flatX: 0,
            flatY: 0,
            progress: 1,
        };

        atlas.update(view, projection, 'street', 8);
        const [z, x0, y0, gridW] = (atlas as unknown as { bounds: [number, number, number, number] }).bounds;
        expect(gridW).toBe(6);

        const cx = lonToMercatorX(lon, z);
        const cy = latToMercatorY(lat, z);
        // The viewport center must sit near the middle of [x0, x0 + gridW] with >= 2.5 tiles of margin on both left and right.
        expect(cx - x0).toBeGreaterThanOrEqual(2.5);
        expect(x0 + gridW - cx).toBeGreaterThanOrEqual(2.5);
        expect(cy - y0).toBeGreaterThanOrEqual(2.5);
        expect(y0 + gridW - cy).toBeGreaterThanOrEqual(2.5);
    });

    it('streams bathymetry tiles from global zoom and caps at Terrarium max zoom 15', () => {
        const atlas = new SlippyTileAtlas(() => {});
        const projection = getMapProjection(DEFAULT_MAP_PROJECTION);
        const globalView: GlobeView = {
            width: 1280,
            height: 720,
            dpr: 2,
            radius: 320,
            cosRot: 1,
            sinRot: 0,
            cosLat: 1,
            sinLat: 0,
            flatW: 1280,
            flatH: 640,
            flatX: 0,
            flatY: 0,
            progress: 1,
        };
        atlas.update(globalView, projection, 'bathymetry', 3);
        const [gz, , , gGridW] = (atlas as unknown as { bounds: [number, number, number, number] }).bounds;
        expect(gz).toBe(2);
        expect(gGridW).toBe(4);

        const deepView: GlobeView = { ...globalView, radius: 320 * 16384, flatW: 1280 * 16384, flatH: 640 * 16384 };
        atlas.update(deepView, projection, 'bathymetry', 8);
        const [z, , , gridW] = (atlas as unknown as { bounds: [number, number, number, number] }).bounds;
        expect(z).toBe(15);
        expect(gridW).toBe(6);
        expect(surfaceStyleId('bathymetry', false)).toBe(10);
        expect(isPerPixelTileSurface('bathymetry')).toBe(true);
        expect(surfaceColorLegend('bathymetry')?.length).toBe(5);
    });
});

describe('buildOceanMeshData', () => {
    it('builds unit-sphere and projected coordinates within valid index bounds', () => {
        for (const id of ['equal-earth', 'mercator'] as const) {
            const projection = getMapProjection(id);
            const { vertices, indices } = buildOceanMeshData(projection, 12, 6);
            const vertCount = 13 * 7;
            expect(vertices.length).toBe(vertCount * 7);
            expect(indices.length).toBe(12 * 6 * 6);
            for (let i = 0; i < vertCount; i++) {
                const o = i * 7;
                const len = Math.hypot(vertices[o], vertices[o + 1], vertices[o + 2]);
                expect(len).toBeCloseTo(1, 5);
                expect(vertices[o + 3]).toBeGreaterThanOrEqual(0);
                expect(vertices[o + 3]).toBeLessThanOrEqual(1);
                expect(vertices[o + 4]).toBeGreaterThanOrEqual(0);
                expect(vertices[o + 4]).toBeLessThanOrEqual(1);
            }
            for (let i = 0; i < indices.length; i++) {
                expect(indices[i]).toBeLessThan(vertCount);
            }
        }
    });
});
