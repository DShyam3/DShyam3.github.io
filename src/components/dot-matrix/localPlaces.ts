import { useQueries, type UseQueryResult } from '@tanstack/react-query';
import type { MapProjection } from '@/lib/mapProjections';
import { haversineKm, type GeoPoint } from '@/features/travel/travel-routes';
import { mapPointAt, projectToGlobe, type GlobeView } from './globeProjection';
import { degToUnit } from './hexMapData';
import { latToMercatorY, lonToMercatorX } from './slippyTileAtlas';

const ranks = ['capital', 'state_capital', 'city', 'town', 'suburb', 'village', 'quarter', 'neighbourhood', 'hamlet', 'locality'];
export interface Place extends GeoPoint { name: string; rank: number }

// Shortbread adds neighbourhoods at z10. Reuse that level at street scale.
export function placeTiles(view: GlobeView, projection: MapProjection, zoom: number) {
    const Z = Math.max(7, Math.min(10, Math.floor(zoom) + 1));
    const N = 1 << Z;
    const center = mapPointAt(view, view.width / 2, view.height / 2, projection);
    if (!center || Math.abs(center.lat) > 85 * Math.PI / 180) return '';
    const cx = lonToMercatorX(center.lon, Z);
    const cy = latToMercatorY(center.lat, Z);
    let left = cx, right = cx, top = cy, bottom = cy;
    for (const x of [0, view.width / 2, view.width]) {
        for (const y of [0, view.height / 2, view.height]) {
            const point = mapPointAt(view, x, y, projection);
            if (!point) continue;
            const tx = lonToMercatorX(point.lon, Z);
            const wrapped = tx + N * Math.round((cx - tx) / N);
            const ty = latToMercatorY(point.lat, Z);
            left = Math.min(left, wrapped);
            right = Math.max(right, wrapped);
            top = Math.min(top, ty);
            bottom = Math.max(bottom, ty);
        }
    }
    // Bound work on wide screens and near the poles to the visible central tiles.
    const keys = [];
    for (let x = Math.floor(Math.max(left, cx - 1.5)); x <= Math.min(right, cx + 1.5); x++) {
        for (let y = Math.floor(Math.max(top, cy - 1)); y <= Math.min(bottom, cy + 1); y++) {
            keys.push(`${Z}/${(x + N) % N}/${y}`);
        }
    }
    return keys.join(',');
}

async function loadPlaces(key: string, signal: AbortSignal): Promise<Place[]> {
    const [Z, x, y] = key.split('/').map(Number);
    const [response, { VectorTile }, { PbfReader }] = await Promise.all([
        fetch(`https://vector.openstreetmap.org/shortbread_v1/${key}.mvt`, { signal }),
        import('@mapbox/vector-tile'), import('pbf'),
    ]);
    if (!response.ok) throw new Error('Local place names unavailable');
    const layer = new VectorTile(new PbfReader(await response.arrayBuffer())).layers.place_labels;
    const places: Place[] = [];
    for (let i = 0; layer && i < layer.length; i++) {
        const feature = layer.feature(i);
        const { kind, name_en, name } = feature.properties;
        const rank = ranks.indexOf(String(kind));
        const label = name_en || name;
        if (feature.type !== 1 || rank < 0 || typeof label !== 'string' || !label || label.length > 100) continue;
        const geometry = feature.toGeoJSON(x, y, Z).geometry;
        if (geometry.type !== 'Point') continue;
        const [lon, lat] = geometry.coordinates;
        if (Number.isFinite(lon) && Number.isFinite(lat)) places.push({ name: label, rank, lat, lon });
    }
    return places;
}

function combine(results: UseQueryResult<Place[]>[]) {
    return results.flatMap(result => result.data ?? []).sort((a, b) => a.rank - b.rank);
}

export function useLocalPlaces(keys: string) {
    return useQueries({
        queries: keys ? keys.split(',').map(key => ({
            queryKey: ['atlas-places', key],
            queryFn: ({ signal }: { signal: AbortSignal }) => loadPlaces(key, signal),
            staleTime: Infinity,
            retry: false,
        })) : [],
        combine,
    });
}

// A place label is a point, so avoid treating it as a neighbourhood boundary.
export function nearbyPlace(places: Place[], point: GeoPoint) {
    let nearest: string | undefined;
    let limit = 1.5;
    for (const place of places) {
        const distance = haversineKm(point, place);
        if (distance < limit) {
            limit = distance;
            nearest = place.name;
        }
    }
    return nearest;
}

export function mapPosition(point: GeoPoint, view: GlobeView, projection: MapProjection) {
    const { lat, lon, unit } = degToUnit(point.lat, point.lon);
    const globe = projectToGlobe(view, unit);
    if (view.progress >= 0.5 && globe.z < 0) return null;
    if (view.progress === 1) return globe;
    if (lat < projection.minLat || lat > projection.maxLat) return null;
    const { nx, ny } = projection.project(lon, lat);
    return {
        x: (view.flatX + nx * view.flatW) * (1 - view.progress) + globe.x * view.progress,
        y: (view.flatY + ny * view.flatH) * (1 - view.progress) + globe.y * view.progress,
    };
}

export function drawLocalPlaces(ctx: CanvasRenderingContext2D, places: Place[], view: GlobeView, projection: MapProjection, location: { x: number; y: number } | null) {
    const boxes: { x: number; y: number; half: number }[] = [];
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(12, 21, 32, .9)';
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const place of places) {
        const pos = mapPosition(place, view, projection);
        if (!pos || pos.x < 0 || pos.x > view.width || pos.y < 12 || pos.y > view.height - 12) continue;
        const { x } = pos;
        ctx.font = place.rank <= 3 ? 'bold 14px system-ui' : '600 12px system-ui';
        const half = ctx.measureText(place.name).width / 2 + 8;
        const avoidPin = location && Math.abs(location.x - x) < half && Math.abs(location.y - pos.y) < 16;
        const y = avoidPin ? location.y - 20 : pos.y;
        if (y < 12 || x < half || x + half > view.width) continue;
        if (boxes.some(box => Math.abs(box.y - y) < 30 && Math.abs(box.x - x) < half + box.half)) continue;
        boxes.push({ x, y, half });
        ctx.strokeText(place.name, x, y);
        ctx.fillText(place.name, x, y);
        if (boxes.length === 24) break;
    }
    ctx.restore();
}
