import { useQuery } from '@tanstack/react-query';
import type { MapProjection } from './mapProjections';
import type { GlobeView } from './globeProjection';
import { mapPosition } from './localPlaces';
import type { Place } from './placeNames';
import type { MapSurface } from './mapSurface';

type Kind = 'continent' | 'ocean' | 'range' | 'country' | 'city' | 'peak' | 'visited';
type Label = [kind: Kind, name: string, lat: number, lon: number, minZoom: number];

// Area labels are positioned for legibility, independently of political boundaries.
const areas: Label[] = [
    ['continent', 'Africa', 7, 19, 0], ['continent', 'Asia', 49, 90, 0],
    ['continent', 'Europe', 54, 23, 0], ['continent', 'North America', 47, -105, 0],
    ['continent', 'South America', -13, -57, 0], ['continent', 'Australia', -25, 134, 0],
    ['continent', 'Antarctica', -83, 0, 0],
    ['ocean', 'North Atlantic', 30, -41, 0], ['ocean', 'South Atlantic', -17, -10, 0],
    ['ocean', 'Indian Ocean', -18, 78, 0], ['ocean', 'Arctic Ocean', 84, 45, 0],
    ['ocean', 'North Pacific', 25, -158, 0], ['ocean', 'South Pacific', -27, -137, 0],
    ['ocean', 'Southern Ocean', -61, 35, 0],
    ['range', 'Himalayas', 29, 84, 1], ['range', 'Andes', -17, -69, 1],
    ['range', 'Rocky Mountains', 49, -115, 1], ['range', 'Atlas Mountains', 32, -5, 1.8],
    ['range', 'Alps', 46.5, 10, 2], ['range', 'Pyrenees', 42.7, 0.6, 2.6],
    ['range', 'Urals', 60, 59, 1], ['range', 'Caucasus', 43, 44, 2],
    ['range', 'Western Ghats', 13, 75.5, 2], ['range', 'Appalachians', 38, -80, 2],
    ['range', 'Great Dividing Range', -29, 152, 2], ['range', 'Southern Alps', -43.5, 170.3, 2.5],
    ['ocean', 'Mediterranean Sea', 34.3, 18, 1.5], ['ocean', 'Caribbean Sea', 15, -75, 1.5],
    ['ocean', 'Arabian Sea', 13, 65, 1], ['ocean', 'Bay of Bengal', 13, 87, 1.5],
    ['ocean', 'South China Sea', 13, 114, 1.5], ['ocean', 'North Sea', 56, 3, 2],
    ['ocean', 'Black Sea', 43, 34, 2], ['ocean', 'Baltic Sea', 57.5, 19.8, 2.5],
];

export function useAtlasLabels() {
    return useQuery<Label[]>({
        queryKey: ['travel', 'atlas-labels'],
        queryFn: async () => {
            const response = await fetch('/data/atlas-labels.json');
            if (!response.ok) throw new Error('Atlas labels unavailable');
            return response.json();
        },
        staleTime: Infinity,
        retry: false,
    }).data;
}

// Screen scale is continuous even when the user holds one hex size.
export function atlasZoom(view: GlobeView) {
    const radius = view.progress >= 0.5 ? view.radius : view.flatW / (2 * Math.PI);
    return Math.log2(radius / 160);
}

const clamp = (n: number) => Math.max(0, Math.min(1, n));
// Satellite retains the mosaic longer. Street always uses the original map type.
export function tileBlend(look: MapSurface, zoom: number) {
    if (look === 'street') return 1;
    const t = look === 'satellite' ? clamp((zoom - 5) / 2.5) : clamp((zoom - 2) / 1.5);
    return t * t * (3 - 2 * t);
}

export function labelOpacity(kind: Kind, zoom: number, min: number) {
    if (kind === 'continent') return clamp((1.15 - zoom) * 3);
    if (kind === 'visited') return 1;
    const start = kind === 'country' ? min - 0.9 : kind === 'city' ? min - 0.5 : kind === 'peak' ? min - 2 : min;
    const end = kind === 'country' ? Math.max(4, min + 1) : kind === 'range' || kind === 'ocean' ? 5 : 9;
    return clamp((zoom - start) * 3 + (min === 0 ? 1.5 : 0)) * clamp((end - zoom) * 2);
}

/** Tile lettering is baked into the image. Leave the centre of the marker open. */
export function drawCityBrackets(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, dark: boolean) {
    ctx.save();
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.beginPath();
    for (const side of [-1, 1]) {
        ctx.moveTo(x - 9, y + side * 19);
        ctx.lineTo(x, y + side * 24);
        ctx.lineTo(x + 9, y + side * 19);
    }
    ctx.lineWidth = 4;
    ctx.strokeStyle = dark ? 'rgba(11,23,34,.92)' : 'rgba(255,244,213,.92)';
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.restore();
}

export function drawAtlasLabels(
    ctx: CanvasRenderingContext2D, view: GlobeView, projection: MapProjection,
    labels: Label[] | undefined, countries: Record<string, string>,
    visited: { lat: number; lon: number; name?: string }[] | undefined,
    towns: Place[], look: MapSurface, dark: boolean, ink: number, location: { x: number; y: number } | null,
) {
    const zoom = atlasZoom(view);
    const fade = Math.abs(view.progress * 2 - 1) * ink;
    if (fade < 0.05) return;
    const boxes: { x: number; y: number; half: number }[] = [];
    if (location) boxes.push({ ...location, half: 8 });
    const max = Math.min(26, Math.max(5, Math.floor(view.width * view.height / 15000)));
    const paper = (look === 'classic' && !dark) || look === 'survey' || look === 'topographic' || look === 'street';
    const names = new Set<string>();
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    function place(kind: Kind, title: string, lat: number, lon: number, min: number) {
        const opacity = labelOpacity(kind, zoom, min);
        if (!opacity) return;
        const p = mapPosition({ lat, lon }, view, projection);
        if (!p || p.x < 0 || p.x > view.width || p.y < 0 || p.y > view.height) return;
        const country = kind === 'country';
        const name = country ? countries[title] : title;
        if (!name || names.has(name)) return;
        const area = kind === 'continent' || country;
        const sea = kind === 'ocean';
        const point = kind === 'city' || kind === 'peak' || kind === 'visited';
        const small = view.width < 480;
        const size = kind === 'continent' && !small ? 15 : 12;
        ctx.font = sea || kind === 'range' ? 'italic 700 12px "Space Mono", monospace'
            : `${area || kind === 'visited' ? 700 : 600} ${size}px "Space Mono", monospace`;
        ctx.letterSpacing = area ? (small ? '1px' : '1.6px') : '0px';
        const text = area ? name.toUpperCase() : name;
        const half = ctx.measureText(text).width / 2 + 7;
        const x = p.x, y = p.y - (point ? 14 : 0);
        const edge = Math.min(x - half, view.width - x - half, y - 9, view.height - y - 9);
        const rim = view.progress === 1
            ? view.radius - Math.hypot(Math.abs(x - view.width / 2) + half, Math.abs(y - view.height / 2) + 8)
            : Infinity;
        const alpha = opacity * fade * clamp((Math.min(edge, rim) - 2) / 6);
        const spacing = zoom < 1 && kind === 'visited' ? 38 : 28;
        if (alpha < 0.05 || boxes.some(b => Math.abs(b.y - y) < spacing && Math.abs(b.x - x) < half + b.half)) return;
        boxes.push({ x, y, half });
        names.add(name);
        ctx.globalAlpha = alpha;
        const pale = sea ? look === 'survey' : paper;
        ctx.strokeStyle = pale ? 'rgba(255,244,213,.92)' : 'rgba(11,23,34,.92)';
        ctx.fillStyle = pale ? (sea ? '#163f50' : '#332d22') : sea ? '#bde7ee' : '#fff6e4';
        ctx.lineWidth = 3;
        ctx.strokeText(text, x, y);
        ctx.fillText(text, x, y);
        if (point) {
            ctx.beginPath();
            if (kind === 'peak') {
                ctx.moveTo(x, p.y - 4);
                ctx.lineTo(x + 4, p.y + 3);
                ctx.lineTo(x - 4, p.y + 3);
                ctx.closePath();
            } else {
                if (kind === 'visited') {
                    ctx.strokeStyle = '#22202a';
                    ctx.fillStyle = '#ffdf9a';
                }
                ctx.arc(x, p.y, kind === 'visited' ? 2.4 : 2, 0, Math.PI * 2);
            }
            ctx.stroke();
            ctx.fill();
        }
    }

    for (const area of areas) {
        if (boxes.length >= max) break;
        place(...area);
    }
    for (const city of visited ?? []) {
        if (boxes.length >= max) break;
        if (city.name) place('visited', city.name, city.lat, city.lon, 0);
    }
    if (zoom < 9) {
        for (const label of labels ?? []) {
            if (boxes.length >= max || label[4] > zoom + 2) break;
            place(...label);
        }
    }
    for (const town of towns) {
        if (boxes.length >= max) break;
        place('city', town.name, town.lat, town.lon, 6.5);
    }
    ctx.restore();
}
