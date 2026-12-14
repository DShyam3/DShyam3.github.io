import { describe, expect, it } from 'vitest';
import { projectEqualEarth } from '@/lib/equalEarth';
import { getMapProjection } from '@/lib/mapProjections';
import { flatPanAt, switchMapCamera, globeZoomAnchor, zoomFrame, globePointAt, mapPointAt, projectToGlobe, type GlobeView } from './globeProjection';

const rad = (deg: number) => (deg * Math.PI) / 180;

const unit = (lat: number, lon: number) => ({
    ux: Math.cos(lat) * Math.sin(lon),
    uy: -Math.sin(lat),
    uz: Math.cos(lat) * Math.cos(lon),
});

function view(overrides: Partial<GlobeView> = {}): GlobeView {
    const rotation = 0.7;
    const tilt = -0.4;
    return {
        width: 800,
        height: 600,
        dpr: 2,
        radius: 270,
        cosRot: Math.cos(rotation),
        sinRot: Math.sin(rotation),
        cosLat: Math.cos(tilt),
        sinLat: Math.sin(tilt),
        flatW: 1600,
        flatH: 780,
        flatX: -300,
        flatY: -90,
        progress: 1,
        ...overrides,
    };
}

describe('globePointAt', () => {
    it('undoes projectToGlobe for every point on the front of the globe', () => {
        const v = view();
        let checked = 0;
        for (let latDeg = -80; latDeg <= 80; latDeg += 10) {
            for (let lonDeg = -170; lonDeg <= 170; lonDeg += 20) {
                const p = projectToGlobe(v, unit(rad(latDeg), rad(lonDeg)));
                if (p.z <= 0.05) continue; // the back, and the limb where the inverse is ill-conditioned
                const back = globePointAt(v, p.x, p.y);
                expect(back).not.toBeNull();
                expect(back!.lat).toBeCloseTo(rad(latDeg), 6);
                expect(back!.lon).toBeCloseTo(rad(lonDeg), 6);
                checked++;
            }
        }
        expect(checked).toBeGreaterThan(50);
    });

    it('is null off the disc', () => {
        const v = view();
        expect(globePointAt(v, 0, 0)).toBeNull();
        expect(globePointAt(v, v.width / 2 + v.radius + 1, v.height / 2)).toBeNull();
    });
});

describe('mapPointAt', () => {
    it('reads the flat map when it is showing', () => {
        const v = view({ progress: 0 });
        const flat = projectEqualEarth(rad(-3.2), rad(55.9));
        const back = mapPointAt(v, flat.nx * v.flatW + v.flatX, flat.ny * v.flatH + v.flatY, getMapProjection('equal-earth'));
        expect(back!.lat).toBeCloseTo(rad(55.9), 9);
        expect(back!.lon).toBeCloseTo(rad(-3.2), 9);
    });

    it('names nowhere mid-morph', () => {
        expect(mapPointAt(view({ progress: 0.5 }), 400, 300, getMapProjection('equal-earth'))).toBeNull();
    });
});

describe('switchMapCamera', () => {
    it('respects the available pan on a narrow screen unless a selection is held', () => {
        expect(flatPanAt(0.2, 400, 400, false)).toBe(0);
        expect(flatPanAt(0.9, 800, 360, false)).toBe(-220);
        expect(flatPanAt(0.2, 400, 400, true)).toBe(120);
    });

    it.each(['equal-earth', 'mercator', 'winkel-tripel', 'robinson'] as const)('round trips a zoomed location through %s', id => {
        const projection = getMapProjection(id);
        const globe = view({ radius: 270 * 800 });
        const flatBase = 760 / (2 * Math.PI);
        const flat = switchMapCamera(globe, projection, 800, flatBase, 16000);
        expect(flat.convert(1)).toBe(1);
        const { nx, ny } = projection.project(flat.centre!.lon, flat.centre!.lat);
        const flatW = 760 * flat.convert(800);
        const flatH = flatW / projection.aspect;
        const back = switchMapCamera(view({
            progress: 0, flatW, flatH, flatX: 400 - nx * flatW, flatY: 300 - ny * flatH,
        }), projection, flat.convert(800), 270, 16000);
        expect(back.centre!.lon).toBeCloseTo(0.7, 6);
        expect(back.centre!.lat).toBeCloseTo(0.4, 6);
        for (const zoom of [1, 800, 6800, 15999, 16000]) {
            expect(flat.convert(zoom)).toBeLessThanOrEqual(16000);
            expect(back.convert(flat.convert(zoom))).toBeCloseTo(zoom);
        }
    });
});

describe('atlas zoom', () => {
    it('keeps the same place under an off-centre pointer on a tilted globe in both directions', () => {
        for (const radius of [225, 450]) {
            const v = view();
            const place = globePointAt(v, 505, 234)!;
            const anchor = globeZoomAnchor(105, -66, v.radius, radius, -0.4)!;
            const rotation = 0.7 + anchor.rotationDelta;
            const projected = projectToGlobe(view({
                radius, sinRot: Math.sin(rotation), cosRot: Math.cos(rotation),
                sinLat: Math.sin(anchor.tilt), cosLat: Math.cos(anchor.tilt),
            }), unit(place.lat, place.lon));
            expect(projected.x).toBeCloseTo(505);
            expect(projected.y).toBeCloseTo(234);
        }
        expect(globeZoomAnchor(300, 0, 270, 400, 0)).toBeNull();
        expect(globeZoomAnchor(250, 0, 270, 180, 0)).toBeNull();
    });

    it('is refresh-rate independent, limits jumps after stalls and comes to rest', () => {
        expect(zoomFrame(1, 1.5, 16)).toBeCloseTo(zoomFrame(zoomFrame(1, 1.5, 8), 1.5, 8));
        expect(zoomFrame(1, 16000, 100)).toBeLessThan(1.3);
        let zoom = 16000;
        for (let frame = 0; frame < 120; frame++) zoom = zoomFrame(zoom, 1, 16);
        expect(zoom).toBe(1);
    });
});
