import type { GeoPoint } from '@/features/travel/travel-routes';
import type { MapProjection } from '@/lib/mapProjections';
import type { GlobeView } from './globeProjection';
import { mapPosition } from './localPlaces';

export type SavedPin = GeoPoint & { id: string };
export type PinHit = { id: string; x: number; y: number };

export function photoBins(points: GeoPoint[], view: GlobeView, projection: MapProjection) {
    const bins = new Map<number, { x: number; y: number; count: number }>();
    const columns = Math.ceil(view.width / 16) + 1;
    for (const point of points) {
        const p = mapPosition(point, view, projection);
        if (!p || p.x < 0 || p.x > view.width || p.y < 0 || p.y > view.height) continue;
        const key = Math.floor(p.x / 16) + columns * Math.floor(p.y / 16);
        const bin = bins.get(key);
        if (bin) {
            bin.count++;
            bin.x += (p.x - bin.x) / bin.count;
            bin.y += (p.y - bin.y) / bin.count;
        } else bins.set(key, { x: p.x, y: p.y, count: 1 });
    }
    return bins.values();
}

export function drawPlanner(ctx: CanvasRenderingContext2D, view: GlobeView, projection: MapProjection,
    pins: SavedPin[], photos: GeoPoint[], selected?: string) {
    const hits: PinHit[] = [];
    if (!pins.length && !photos.length) return hits;
    ctx.save();
    for (const { x, y, count } of photoBins(photos, view, projection)) {
        const strength = Math.min(1, Math.log2(count) / 5);
        const radius = 14 + strength * 18;
        const heat = ctx.createRadialGradient(x, y, 0, x, y, radius);
        heat.addColorStop(0, 'rgba(255,247,157,' + (0.65 + strength * 0.35) + ')');
        heat.addColorStop(0.4, 'rgba(255,119,40,' + (0.45 + strength * 0.45) + ')');
        heat.addColorStop(1, 'rgba(225,40,64,0)');
        ctx.fillStyle = heat;
        ctx.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
    }
    for (const pin of pins) {
        const p = mapPosition(pin, view, projection);
        if (!p || p.x < 0 || p.x > view.width || p.y < 0 || p.y > view.height) continue;
        const { x, y } = p;
        const r = pin.id === selected ? 9 : 6;
        hits.push({ id: pin.id, x, y: y - r });
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.arc(x, y - 1.6 * r, r, Math.PI * 0.8, Math.PI * 2.2);
        ctx.closePath();
        ctx.fillStyle = '#8b2450';
        ctx.strokeStyle = '#fff8eb';
        ctx.lineWidth = 1.5;
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, y - 1.6 * r, r / 3, 0, Math.PI * 2);
        ctx.fillStyle = '#fff8eb';
        ctx.fill();
    }
    ctx.restore();
    return hits;
}

export function nearestPin(pins: PinHit[], x: number, y: number) {
    let distance = 22;
    let id: string | undefined;
    for (const pin of pins) {
        const d = Math.hypot(x - pin.x, y - pin.y);
        if (d <= distance) { distance = d; id = pin.id; }
    }
    return id;
}
