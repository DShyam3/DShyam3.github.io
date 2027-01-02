import type { GeoPoint } from '@/features/travel/travel-routes';
import type { MapProjection } from './mapProjections';
import type { GlobeView } from './globeProjection';
import { mapPosition } from './localPlaces';

/** `pictures`, one to each thing at the point, makes it a picture pin that gathers with its neighbours. */
export type SavedPin = GeoPoint & { id: string; pictures?: (string | undefined)[] };
export type PinHit = { id: string; x: number; y: number; ids?: string[] };

const PICTURE_PIN = 28;

/**
 * The picture pins in view, those that would overlap gathered into one. Each joins the first group within a pin's
 * width of its first pin, in id order, so a group stays put while the map moves and no two groups overlap.
 */
export function groupPins(pins: SavedPin[], view: GlobeView, projection: MapProjection) {
    const groups: { id: string; ids: string[]; x: number; y: number; pictures: (string | undefined)[] }[] = [];
    for (const pin of pins.filter(({ pictures }) => pictures).sort((a, b) => a.id.localeCompare(b.id))) {
        const p = mapPosition(pin, view, projection);
        if (!p || p.x < 0 || p.x > view.width || p.y < 0 || p.y > view.height) continue;
        const near = groups.find(group => Math.hypot(group.x - p.x, group.y - p.y) < PICTURE_PIN);
        if (near) {
            near.ids.push(pin.id);
            near.pictures.push(...pin.pictures!);
        } else groups.push({ id: pin.id, ids: [pin.id], x: p.x, y: p.y, pictures: [...pin.pictures!] });
    }
    return groups;
}

// Each picture, made small once so that a frame does not scale the original. Null when it failed.
const thumbs = new Map<string, HTMLCanvasElement | HTMLImageElement | null>();

/** The square middle of a picture, sharp at three pixels to the point. */
function thumbOf(image: HTMLImageElement) {
    const thumb = document.createElement('canvas');
    thumb.width = thumb.height = PICTURE_PIN * 3;
    const ctx = thumb.getContext('2d');
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    if (!ctx || !side) return null;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, thumb.width, thumb.height);
    return thumb;
}

/** The first picture that is not broken, once it has arrived. Later ones are not asked for. */
function pictureOf(pictures: (string | undefined)[], redraw: () => void) {
    for (const src of pictures) {
        if (!src) continue;
        let thumb = thumbs.get(src);
        if (thumb === null) continue;
        if (!thumb) {
            // No crossOrigin: nothing reads this canvas back, and many picture hosts send no CORS headers.
            const image = thumb = new Image();
            thumbs.set(src, image);
            image.addEventListener('load', () => thumbs.set(src, thumbOf(image)));
            image.addEventListener('error', () => thumbs.set(src, null));
            image.src = src;
        }
        if (thumb instanceof HTMLCanvasElement) return thumb;
        // The same listener added twice counts once.
        thumb.addEventListener('load', redraw);
        thumb.addEventListener('error', redraw);
        return undefined;
    }
}

/** A round picture with its count on the edge; without one, a dot that holds its count. */
function drawPicturePin(ctx: CanvasRenderingContext2D, x: number, y: number, pictures: (string | undefined)[], redraw: () => void) {
    const picture = pictureOf(pictures, redraw);
    const count = pictures.length > 1 ? String(pictures.length) : '';
    const r = picture ? PICTURE_PIN / 2 : count ? 10 : 6;
    ctx.save();
    ctx.font = 'bold 11px "Space Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.beginPath();
    ctx.arc(x, y, r - 1, 0, Math.PI * 2);
    ctx.fillStyle = '#8b2450';
    ctx.fill();
    if (picture) {
        ctx.save();
        ctx.clip();
        ctx.drawImage(picture, x - r, y - r, PICTURE_PIN, PICTURE_PIN);
        ctx.restore();
    }
    ctx.strokeStyle = '#fff8eb';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    if (count && picture) {
        const width = Math.max(14, ctx.measureText(count).width + 6);
        ctx.beginPath();
        ctx.roundRect(x + r - 3 - width / 2, y - r - 4, width, 14, 7);
        ctx.fillStyle = '#8b2450';
        ctx.fill();
        ctx.fillStyle = '#fff8eb';
        ctx.fillText(count, x + r - 3, y - r + 3.5);
    } else if (count) {
        ctx.fillStyle = '#fff8eb';
        ctx.fillText(count, x, y + 0.5);
    }
    ctx.restore();
}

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
    pins: SavedPin[], photos: GeoPoint[], selected?: string, redraw: () => void = () => {}) {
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
    for (const group of groupPins(pins, view, projection)) {
        drawPicturePin(ctx, group.x, group.y, group.pictures, redraw);
        hits.push(group);
    }
    for (const pin of pins) {
        const p = !pin.pictures && mapPosition(pin, view, projection);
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
