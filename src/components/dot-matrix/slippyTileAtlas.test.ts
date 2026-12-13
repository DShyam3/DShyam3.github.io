import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_MAP_PROJECTION, getMapProjection } from '@/lib/mapProjections';
import type { GlobeView } from './globeProjection';
import { isPerPixelTileSurface, MAP_SURFACES, readSurface, surfaceColorLegend, surfaceStyleId } from './mapSurface';
import { SlippyTileAtlas, latToMercatorY, lonToMercatorX } from './slippyTileAtlas';

describe('SlippyTileAtlas viewport coverage', () => {
    it('keeps parent imagery behind partially cached child tiles while zooming out', () => {
        const atlas = new SlippyTileAtlas(() => {});
        const drawImage = vi.fn();
        const parent = { src: 'parent' } as HTMLImageElement;
        const child = { src: 'child' } as HTMLImageElement;
        atlas['cache'].set('street|2|0|0', parent);
        atlas['cache'].set('street|4|0|0', child);
        atlas['ctx'] = { clearRect: vi.fn(), drawImage } as unknown as CanvasRenderingContext2D;
        atlas['loading'].add('street|3|0|0');
        atlas['compose']('street', 3, 0, 0, 1);
        expect(drawImage.mock.calls).toEqual([
            [parent, 0, 0, 128, 128, 0, 0, 256, 256],
            [child, 0, 0, 128, 128],
        ]);
    });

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

    it('streams Classic from global zoom and caps Topographic at Terrarium zoom 15', () => {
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
        atlas.update(globalView, projection, 'classic', 3);
        const [gz, , , gGridW] = (atlas as unknown as { bounds: [number, number, number, number] }).bounds;
        expect(gz).toBe(2);
        expect(gGridW).toBe(4);

        const deepView: GlobeView = { ...globalView, radius: 320 * 16384, flatW: 1280 * 16384, flatH: 640 * 16384 };
        atlas.update(deepView, projection, 'topographic', 8);
        const [z, , , gridW] = (atlas as unknown as { bounds: [number, number, number, number] }).bounds;
        expect(z).toBe(15);
        expect(gridW).toBe(6);
    });
});

describe('Travel map appearance', () => {
    afterEach(() => vi.unstubAllGlobals());

    it.each([
        ['bathymetry', 'classic'], ['unknown', 'classic'], [null, 'classic'],
        ['recon', 'survey'], ['military', 'survey'], ['night', 'satellite'],
        ['satellite', 'satellite'], ['street', 'street'], ['tabletop', 'tabletop'],
    ])('restores %s as %s', (stored, expected) => {
        vi.stubGlobal('window', { localStorage: { getItem: () => stored } });
        expect(readSurface()).toBe(expected);
    });

    it('keeps Topographic and changes only Classic with the theme', () => {
        vi.stubGlobal('window', { localStorage: { getItem: () => 'topographic' } });
        expect(readSurface()).toBe('topographic');
        expect(Object.keys(MAP_SURFACES)).toEqual(['classic', 'topographic', 'satellite', 'street', 'tabletop', 'survey']);
        expect(surfaceStyleId('classic', false)).toBe(7);
        expect(surfaceStyleId('classic', true)).toBe(8);
        expect(surfaceStyleId('topographic', false)).toBe(1);
        expect(surfaceStyleId('topographic', true)).toBe(1);
        expect(isPerPixelTileSurface('classic')).toBe(true);
        expect(isPerPixelTileSurface('topographic')).toBe(false);
        expect(surfaceColorLegend('topographic')).toHaveLength(5);
    });
});
