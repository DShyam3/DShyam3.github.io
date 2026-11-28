import { describe, expect, it } from 'vitest';
import { DEFAULT_MAP_PROJECTION, getMapProjection } from '@/lib/mapProjections';
import type { GlobeView } from './globeProjection';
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
});
