import { nearestPin, photoBins } from './plannerOverlay';
import { expect, it } from 'vitest';
import { getMapProjection } from '@/lib/mapProjections';
import type { GlobeView } from './globeProjection';
import { mapPosition, placeTiles } from './localPlaces';

const projection = getMapProjection('mercator');
const view: GlobeView = {
    width: 800, height: 400, radius: 500000, dpr: 2, cosRot: 1, sinRot: 0, cosLat: 1, sinLat: 0,
    flatX: 0, flatY: 0, flatW: 800, flatH: 400, progress: 1,
};

it('projects a location at its coordinates on both maps, hiding the far hemisphere', () => {
    const origin = { lat: 0, lon: 0 };
    expect(mapPosition(origin, view, projection)).toMatchObject({ x: 400, y: 200 });
    expect(mapPosition(origin, { ...view, progress: 0 }, projection)).toEqual({ x: 400, y: projection.project(0, 0).ny * 400 });
    expect(mapPosition({ lat: 0, lon: 0.0001 }, view, projection)?.x).toBeGreaterThan(400);
    expect(mapPosition({ lat: 0, lon: 180 }, view, projection)).toBeNull();
});

it('requests only visible label tiles and wraps at the date line', () => {
    expect(placeTiles(view, projection, 12)).toBe('10/511/511,10/511/512,10/512/511,10/512/512');
    expect(placeTiles(view, projection, 6.2)).toBe('7/63/63,7/63/64,7/64/63,7/64/64');
    expect(placeTiles({ ...view, cosRot: -1 }, projection, 10)).toBe('10/1023/511,10/1023/512,10/0/511,10/0/512');
    expect(placeTiles({ ...view, progress: 0.5 }, projection, 10)).toBe('');
});

it('groups nearby photos by screen position, skips hidden photos and picks the closest pin', () => {
    const photos = [{ lat: 0, lon: 0 }, { lat: 0, lon: 0.0001 }, { lat: 0, lon: 180 }, { lat: 40, lon: 40 }];
    expect([...photoBins(photos, view, projection)]).toMatchObject([{ count: 2 }]);
    expect([...photoBins(photos, { ...view, progress: 0 }, projection)]).toHaveLength(3);
    const pins = [{ id: 'a', x: 10, y: 10 }, { id: 'b', x: 18, y: 10 }];
    expect(nearestPin(pins, 17, 9)).toBe('b');
    expect(nearestPin(pins, 100, 50)).toBeUndefined();
});
