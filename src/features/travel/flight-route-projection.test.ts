import { describe, expect, it } from 'vitest';
import {
  buildRouteMapFrame,
  circularMeanLon,
  graticuleStepDeg,
  unitToLatLonDeg,
  wrapDeltaLon,
} from './flight-route-projection';

describe('flight-route-projection', () => {
  it('wraps longitude deltas into [-180, 180]', () => {
    expect(wrapDeltaLon(190)).toBe(-170);
    expect(wrapDeltaLon(-190)).toBe(170);
    expect(wrapDeltaLon(0)).toBe(0);
    expect(wrapDeltaLon(180)).toBe(180);
  });

  it('computes circular mean longitude across the antimeridian', () => {
    const mean = circularMeanLon([170, -170]);
    expect(Math.abs(Math.abs(mean) - 180)).toBeLessThan(1e-6);
  });

  it('frames TPA -> LGW inside the viewport with an eastward heading', () => {
    const frame = buildRouteMapFrame(
      { lat: 27.9755, lon: -82.5332 },
      { lat: 51.1481, lon: -0.1903 },
      360,
      128,
    );
    expect(frame.origin.x).toBeGreaterThan(20);
    expect(frame.origin.x).toBeLessThan(frame.destination.x);
    expect(frame.destination.x).toBeLessThan(340);
    expect(frame.origin.y).toBeGreaterThan(frame.destination.y); // LGW is north of TPA
    expect(Math.cos(frame.plane.angle)).toBeGreaterThan(0); // Heading east
  });

  it('frames a trans-Pacific antimeridian route (SFO -> HND) without streaking across the canvas', () => {
    const frame = buildRouteMapFrame(
      { lat: 37.6213, lon: -122.379 },
      { lat: 35.5494, lon: 139.7798 },
      360,
      128,
    );
    // Consecutive projected segments should never jump across the canvas
    for (let i = 1; i < frame.path.length; i++) {
      const dx = Math.abs(frame.path[i].x - frame.path[i - 1].x);
      expect(dx).toBeLessThan(30);
    }
    // SFO is east of HND across the Pacific, so flight heads westward (origin.x > destination.x)
    expect(frame.origin.x).toBeGreaterThan(frame.destination.x);
  });

  it('uses recorded track points when supplied', () => {
    const track: [number, number][] = [
      [51.47, -0.45],
      [52.0, 2.0],
      [52.31, 4.76],
    ];
    const frame = buildRouteMapFrame(
      { lat: 51.47, lon: -0.45 },
      { lat: 52.31, lon: 4.76 },
      320,
      128,
      { trackPoints: track },
    );
    expect(frame.path).toHaveLength(3);
  });

  it('uses the full great-circle path if any stored waypoint is malformed', () => {
    const origin = { lat: 51, lon: -1 };
    const destination = { lat: 52, lon: 5 };
    const fallback = buildRouteMapFrame(origin, destination, 320, 128);
    for (const point of [null, {}, '1,2', [1], [1, 2, 3], ['1', 2], [NaN, 1], [1, Infinity], [91, 0], [0, -181]]) {
      const trackPoints = [[51, -1], point, [52, 5]] as [number, number][];
      const frame = buildRouteMapFrame(origin, destination, 320, 128, { trackPoints });
      expect(frame.path).toEqual(fallback.path);
      expect(frame.plane).toEqual(fallback.plane);
    }
  });

  it('converts HexMapData unit vectors back to degrees', () => {
    // London (~51.5°N, 0°E): ux = 0, uy = -sin(51.5°), uz = cos(51.5°)
    const rad = (51.5 * Math.PI) / 180;
    const pt = unitToLatLonDeg({ ux: 0, uy: -Math.sin(rad), uz: Math.cos(rad) });
    expect(pt.lat).toBeCloseTo(51.5, 4);
    expect(pt.lon).toBeCloseTo(0, 4);
  });

  it('chooses sensible graticule steps', () => {
    expect(graticuleStepDeg(12)).toBe(5);
    expect(graticuleStepDeg(35)).toBe(10);
    expect(graticuleStepDeg(70)).toBe(20);
    expect(graticuleStepDeg(140)).toBe(30);
  });
});
