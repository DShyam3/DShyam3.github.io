import { expect, it } from 'vitest';
import { getMapProjection } from '@/lib/mapProjections';
import type { GlobeView } from './globeProjection';
import { mapPosition, nearbyPlace, placeTiles } from './localPlaces';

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

it('uses the closest place within 1.5 km and falls back outside that range', () => {
    const places = [{ lat: 0, lon: 0, rank: 2, name: 'City' }, { lat: 0, lon: 0.01, rank: 6, name: 'Quarter' }];
    expect(nearbyPlace(places, { lat: 0, lon: 0.009 })).toBe('Quarter');
    expect(nearbyPlace(places, { lat: 0, lon: 0.03 })).toBeUndefined();
});
