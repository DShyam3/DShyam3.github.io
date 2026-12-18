import { expect, it } from 'vitest';
import { getMapProjection } from '@/lib/mapProjections';
import type { GlobeView } from './globeProjection';
import { replayPosition, sampleLegPathAt, type MapReplayLeg } from './routeOverlay';

const projection = getMapProjection('mercator');
const view: GlobeView = {
  width: 800, height: 400, radius: 190, dpr: 1, cosRot: 1, sinRot: 0, cosLat: 1, sinLat: 0,
  flatX: 0, flatY: 0, flatW: 800, flatH: 400, progress: 1,
};
const leg: MapReplayLeg = {
  key: 'AB', kind: 'flight', distanceKm: 1100,
  a: { key: 'A', code: 'A', label: 'A', lat: 0, lon: 0 },
  b: { key: 'B', code: 'B', label: 'B', lat: 0, lon: 10 },
  trackPoints: [[0, 0], [0, 1], [0, 1], [0, 10]],
};

it('moves by distance over uneven and duplicate GPS samples', () => {
  expect(sampleLegPathAt(leg, 0.5).lon).toBeCloseTo(5);
  expect(sampleLegPathAt(leg, 0).lon).toBe(0);
  expect(sampleLegPathAt(leg, 1).lon).toBe(10);
  expect(replayPosition(leg, 0, view, projection)?.x).toBe(400);
});

it('replays the estimated route when a saved track contains an invalid point', () => {
  const invalid = { ...leg, trackPoints: [[0, 0], null, [0, 10]] as [number, number][] };
  expect(sampleLegPathAt(invalid, 0.5)).toEqual(sampleLegPathAt({ ...leg, trackPoints: null }, 0.5));
});

it('keeps a short ferry visible and pointing north', () => {
  const boat: MapReplayLeg = { ...leg, kind: 'ferry', trackPoints: [[0, 0], [0.01, 0]] };
  expect(replayPosition(boat, 0.5, view, projection)?.angle).toBeCloseTo(-Math.PI / 2);
});

it('keeps the eastward tangent on both sides of the date line and hides a far-side plane', () => {
  const crossing: MapReplayLeg = { ...leg, trackPoints: [[0, 179], [0, -179]] };
  for (const t of [0.49, 0.51]) {
    expect(replayPosition(crossing, t, { ...view, progress: 0 }, projection)?.angle).toBeCloseTo(0);
    expect(replayPosition(crossing, t, view, projection)).toBeNull();
  }
  expect(sampleLegPathAt(crossing, 0.75).lon).toBeCloseTo(-179.5);
});
