import type { MapProjection } from '@/lib/mapProjections';
import type { UnitVector } from './hexMapData';

/**
 * Everything one frame needs to place a point on the map, and to work back
 * from a pointer to the place under it. CSS pixels throughout.
 */
export interface GlobeView {
    width: number;
    height: number;
    dpr: number;
    /** The globe's radius at the current zoom. */
    radius: number;
    cosRot: number;
    sinRot: number;
    cosLat: number;
    sinLat: number;
    /** The flat map's size and top-left corner at the current zoom and pan. */
    flatW: number;
    flatH: number;
    flatX: number;
    flatY: number;
    /** 0 is the flat map, 1 the globe; between the two, the morph. */
    progress: number;
}

export interface GlobePoint {
    x: number;
    y: number;
    /** -1 at the back of the globe, 1 at the front. */
    z: number;
}

/** A point on the unit sphere, turned and tilted onto the globe. */
export function projectToGlobe(view: GlobeView, p: UnitVector): GlobePoint {
    const { radius: R, cosRot, sinRot, cosLat, sinLat } = view;
    const x3d = R * p.ux;
    const y3d = R * p.uy;
    const z3d = R * p.uz;
    const xRot = x3d * cosRot - z3d * sinRot;
    const zRot = x3d * sinRot + z3d * cosRot;
    const yTilt = y3d * cosLat - zRot * sinLat;
    const zTilt = y3d * sinLat + zRot * cosLat;
    return { x: view.width / 2 + xRot, y: view.height / 2 + yTilt, z: zTilt / R };
}

/**
 * The radian lon/lat on the front of the globe under a canvas point, or null
 * off the disc. `projectToGlobe` run backwards: the tilt undone, then the turn.
 */
export function globePointAt(view: GlobeView, x: number, y: number): { lon: number; lat: number } | null {
    const { radius: R, cosRot, sinRot, cosLat, sinLat } = view;
    const xRot = x - view.width / 2;
    const yTilt = y - view.height / 2;
    const d2 = xRot * xRot + yTilt * yTilt;
    if (R <= 0 || d2 > R * R) return null;
    const zTilt = Math.sqrt(R * R - d2);

    const y3d = yTilt * cosLat + zTilt * sinLat;
    const zRot = -yTilt * sinLat + zTilt * cosLat;
    const x3d = xRot * cosRot + zRot * sinRot;
    const z3d = -xRot * sinRot + zRot * cosRot;
    return {
        lon: Math.atan2(x3d, z3d),
        lat: Math.asin(Math.max(-1, Math.min(1, -y3d / R))),
    };
}

/**
 * The place under a canvas point on whichever map is showing. Null mid-morph,
 * when a point on screen is between two places and stands for neither.
 */
export function mapPointAt(
    view: GlobeView,
    x: number,
    y: number,
    projection: Pick<MapProjection, 'unproject'>,
): { lon: number; lat: number } | null {
    if (view.progress === 1) return globePointAt(view, x, y);
    if (view.progress === 0) {
        return projection.unproject((x - view.flatX) / view.flatW, (y - view.flatY) / view.flatH);
    }
    return null;
}

/** Keep both world views fitted at 1× and match pixels per radian at street scale. */
export function switchMapCamera(view: GlobeView, projection: MapProjection, zoom: number, nextBase: number, maxZoom: number) {
    const centre = mapPointAt(view, view.width / 2, view.height / 2, projection);
    const scale = view.progress === 1 ? view.radius : view.flatW / (2 * Math.PI);
    const ratio = nextBase > 0 && scale > 0 ? scale / (zoom * nextBase) : 1;
    // Scale up to half the larger zoom, then interpolate to the shared limit so reversal is lossless.
    const pivot = 1 + (maxZoom - 1) / (2 * Math.max(1, ratio));
    const mappedPivot = 1 + (pivot - 1) * ratio;
    const convert = (value: number) => value <= pivot
        ? 1 + Math.max(0, value - 1) * ratio
        : maxZoom - (maxZoom - value) * (maxZoom - mappedPivot) / (maxZoom - pivot);
    return { centre, convert };
}

/** At world scale a phone can pan horizontally while the full map height already fits. */
export function flatPanAt(position: number, size: number, viewport: number, held: boolean) {
    const pan = size * (0.5 - position);
    const limit = Math.max(0, (size - viewport) / 2);
    return held ? pan : Math.max(-limit, Math.min(limit, pan));
}

/** Ease in ratios so equal steps feel the same at city and world scale. */
export function zoomFrame(current: number, target: number, dt: number): number {
    const gap = Math.log(target / current);
    if (Math.abs(gap) < 0.0004) return target;
    const elapsed = Math.min(dt, 32);
    const step = gap * (1 - Math.exp(-elapsed / 58));
    const limit = elapsed * 0.008;
    return current * Math.exp(Math.max(-limit, Math.min(limit, step)));
}

/** Keep a point fixed through a radius change. Coordinates are relative to the disc centre. */
export function globeZoomAnchor(x: number, y: number, before: number, after: number, tilt: number) {
    const d = Math.hypot(x, y);
    if (!d || d >= Math.min(before, after)) return null;
    const z = Math.sqrt(before * before - d * d);
    const north = (y * Math.cos(tilt) + z * Math.sin(tilt)) / before;
    const forward = (z * Math.cos(tilt) - y * Math.sin(tilt)) / before;
    const nextForwardSq = 1 - north * north - (x / after) ** 2;
    // Beyond a pole or the limb, a fixed anchor would flip the globe.
    if (forward <= 0 || nextForwardSq <= 0) return null;
    const nextForward = Math.sqrt(nextForwardSq);
    const nextTilt = Math.atan2(north, nextForward) - Math.atan2(y, Math.sqrt(after * after - d * d));
    return {
        rotationDelta: Math.atan2(x / before, forward) - Math.atan2(x / after, nextForward),
        tilt: Math.max(-Math.PI / 2, Math.min(Math.PI / 2, nextTilt)),
    };
}
