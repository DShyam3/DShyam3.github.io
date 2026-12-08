import type { MapProjection } from '@/lib/mapProjections';
import { mapPointAt, type GlobeView } from './globeProjection';

/**
 * Streams Web Mercator (`z/x/y`) raster tiles into a 4x4 (1024x1024) canvas
 * atlas for the active viewport when zoomed into neighborhood/city scale
 * (`res >= 6`) or when `Street map` is active.
 *
 * Uses `new Image()` with `crossOrigin = 'anonymous'` (allowed by `img-src https:`
 * in the site's CSP without opening `connect-src`) and caches up to 256 decoded
 * tiles across zoom levels so panning and zooming reuse already-fetched tiles
 * as parent fallbacks while finer child tiles arrive.
 */

export type TileLook =
    | 'classic'
    | 'bathymetry'
    | 'satellite'
    | 'topographic'
    | 'street'
    | 'night'
    | 'recon'
    | 'military'
    | 'tabletop';

const GRID_TILES = 6;
const TILE_PX = 256;
const ATLAS_PX = GRID_TILES * TILE_PX;
const MAX_CACHE = 512;
const MAX_CONCURRENT = 12;

function maxZoomForLook(look: TileLook): number {
    if (look === 'satellite') return 19; // Esri World Imagery 30 cm HD in metro/airport areas
    if (look === 'street' || look === 'classic') return 18;
    if (look === 'night') return 17;
    if (look === 'military' || look === 'recon') return 16;
    if (look === 'bathymetry') return 15; // AWS Terrarium DEM (full seabed bathymetry + land elevation)
    return 15; // AWS Terrarium DEM / Tabletop
}

const MERCATOR_MAX_LAT = (85.05112878 * Math.PI) / 180;

export function lonToMercatorX(lonRad: number, z: number): number {
    const n = 1 << z;
    return ((lonRad / (2 * Math.PI) + 0.5) * n);
}

export function latToMercatorY(latRad: number, z: number): number {
    const clamped = Math.max(-MERCATOR_MAX_LAT, Math.min(MERCATOR_MAX_LAT, latRad));
    const n = 1 << z;
    const sin = Math.sin(clamped);
    const y = 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI);
    return Math.max(0, Math.min(n - 1e-6, y * n));
}

function tileUrl(look: TileLook, z: number, x: number, y: number): string {
    const n = 1 << z;
    const wx = ((x % n) + n) % n;
    const sub = ['a', 'b', 'c'][(wx + y) % 3];
    if (look === 'night') {
        if (z <= 8) {
            return `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_CityLights_2012/default/GoogleMapsCompatible_Level8/${z}/${y}/${wx}.jpg`;
        }
        return `https://tile.openstreetmap.org/${z}/${wx}/${y}.png`;
    }
    if (look === 'satellite' || look === 'tabletop') {
        return `https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${wx}`;
    }
    if (look === 'topographic' || look === 'bathymetry') {
        return `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${wx}/${y}.png`;
    }
    if (look === 'military' || look === 'recon') {
        return `https://${sub}.tile.opentopomap.org/${z}/${wx}/${y}.png`;
    }
    return `https://tile.openstreetmap.org/${z}/${wx}/${y}.png`;
}

export interface TileAtlasState {
    canvas: HTMLCanvasElement;
    /** `[z, x0, y0, gridTiles]` where `gridTiles = 4`, or `[0, 0, 0, 0]` when inactive. */
    bounds: readonly [number, number, number, number];
    /** Increments whenever a tile finishes loading and is painted into `canvas`. */
    version: number;
    /** Whether at least one tile (or parent fallback) has been painted into the current window. */
    ready: boolean;
}

export class SlippyTileAtlas {
    private canvas: HTMLCanvasElement | null = null;
    private ctx: CanvasRenderingContext2D | null = null;
    private cache = new Map<string, HTMLImageElement>();
    private loading = new Set<string>();
    private failed = new Set<string>();
    private activeCount = 0;
    private queue: { key: string; url: string }[] = [];
    private currentWindowKey = '';
    private needsCompose = false;
    private version = 0;
    private ready = false;
    private bounds: readonly [number, number, number, number] = [0, 0, 0, 0];
    private onTileLoad: () => void;

    constructor(onTileLoad: () => void) {
        this.onTileLoad = onTileLoad;
    }

    private ensureCanvas(): CanvasRenderingContext2D | null {
        if (this.ctx) return this.ctx;
        if (typeof document === 'undefined') return null;
        const canvas = document.createElement('canvas');
        canvas.width = ATLAS_PX;
        canvas.height = ATLAS_PX;
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        return this.ctx;
    }

    /**
     * Updates the 4x4 tile window around the viewport center for `look` and
     * `shownRes`, drawing any cached tiles (or parent-zoom fallback tiles) into
     * the 1024x1024 atlas canvas and queueing missing tiles.
     */
    update(
        view: GlobeView,
        projection: Pick<MapProjection, 'unproject'>,
        look: TileLook | null,
        shownRes: number,
    ): TileAtlasState | null {
        const isMosaicOnly = look === 'satellite' || look === 'topographic' || look === 'tabletop';
        if (!look || (isMosaicOnly && shownRes < 6)) {
            this.currentWindowKey = '';
            this.bounds = [0, 0, 0, 0];
            this.ready = false;
            return null;
        }
        // Mid-morph between 2D and 3D has no single center coordinate.
        if (view.progress > 0 && view.progress < 1) return null;

        const center = mapPointAt(view, view.width / 2, view.height / 2, projection);
        if (!center) return null;

        const pxPerRad = view.progress === 1 ? view.radius : view.flatW / (2 * Math.PI);
        // On the 3D globe, the front hemisphere spans up to pi radians at the horizon
        // (arcsin(halfViewport / R) * 2). In Web Mercator, 1 radian of horizontal distance
        // on the sphere at latitude `center.lat` spans `1 / cos(lat)` radians of longitude!
        // Dividing by `cos(lat)` guarantees that at mid/high latitudes (e.g. UK/Europe at 51°N)
        // the 6x6 tile window covers 100% of the viewport width without cutting off on the right.
        const latCos = Math.max(0.22, Math.cos(center.lat));
        let spanRad: number;
        if (view.progress === 1) {
            const halfDiag = Math.hypot(view.width, view.height) * 0.5;
            if (halfDiag >= view.radius * 0.92) {
                spanRad = 2 * Math.PI;
            } else {
                const arcSpan = 2.35 * Math.asin(Math.min(1, halfDiag / view.radius));
                spanRad = Math.min(2 * Math.PI, arcSpan / latCos);
            }
        } else {
            const spanPx = Math.hypot(view.width, view.height) * 1.18;
            const rawSpan = spanPx / Math.max(1, pxPerRad);
            spanRad = Math.min(2 * Math.PI, rawSpan / (rawSpan > Math.PI * 0.85 ? 1 : latCos));
        }
        const rawZ = Math.floor(Math.log2(Math.max(4, ((GRID_TILES - 0.8) * 2 * Math.PI) / Math.max(1e-4, spanRad))));
        const minZ = isMosaicOnly ? 5 : 2;
        const maxZ = maxZoomForLook(look);
        const z = Math.max(minZ, Math.min(maxZ, rawZ));
        const n = 1 << z;

        const cx = lonToMercatorX(center.lon, z);
        const cy = latToMercatorY(center.lat, z);
        const gridW = Math.min(n, GRID_TILES);
        const x0 = z === 2 ? 0 : Math.round(cx - gridW / 2);
        const y0 = z === 2 ? 0 : Math.max(0, Math.min(n - gridW, Math.round(cy - gridW / 2)));

        const windowKey = `${look}|${z}|${x0}|${y0}`;
        if (windowKey !== this.currentWindowKey || this.needsCompose) {
            this.currentWindowKey = windowKey;
            this.needsCompose = false;
            this.bounds = [z, x0, y0, gridW];
            this.compose(look, z, x0, y0, gridW);
        }

        if (!this.canvas || !this.ready) return null;
        return {
            canvas: this.canvas,
            bounds: this.bounds,
            version: this.version,
            ready: this.ready,
        };
    }

    private compose(look: TileLook, z: number, x0: number, y0: number, gridW: number) {
        const ctx = this.ensureCanvas();
        if (!ctx) return;
        const n = 1 << z;
        ctx.clearRect(0, 0, ATLAS_PX, ATLAS_PX);

        let anyPainted = false;
        const wanted: { key: string; url: string; dist2: number }[] = [];
        const centerSlot = (gridW - 1) * 0.5;

        for (let dy = 0; dy < gridW; dy++) {
            const ty = y0 + dy;
            if (ty < 0 || ty >= n) continue;
            for (let dx = 0; dx < gridW; dx++) {
                const tx = x0 + dx;
                const wx = ((tx % n) + n) % n;
                const key = `${look}|${z}|${wx}|${ty}`;
                const exact = this.cache.get(key);
                if (exact) {
                    // Refresh LRU order.
                    this.cache.delete(key);
                    this.cache.set(key, exact);
                    ctx.drawImage(exact, dx * TILE_PX, dy * TILE_PX, TILE_PX, TILE_PX);
                    anyPainted = true;
                    continue;
                }

                // Prefer cached z+1 child quadrants when zooming out so sharp tiles never flash blurry.
                let paintedFallback = false;
                const cz = z + 1;
                if (cz <= maxZoomForLook(look)) {
                    const half = TILE_PX / 2;
                    for (let cy = 0; cy < 2; cy++) {
                        for (let cx = 0; cx < 2; cx++) {
                            const child = this.cache.get(`${look}|${cz}|${wx * 2 + cx}|${ty * 2 + cy}`);
                            if (child) {
                                ctx.drawImage(child, dx * TILE_PX + cx * half, dy * TILE_PX + cy * half, half, half);
                                paintedFallback = true;
                                anyPainted = true;
                            }
                        }
                    }
                }

                // Otherwise draw best available ancestor tile slice while the exact tile loads.
                if (!paintedFallback) {
                    for (let pz = z - 1; pz >= Math.max(2, z - 5); pz--) {
                        const shift = z - pz;
                        const pwx = wx >> shift;
                        const pty = ty >> shift;
                        const pKey = `${look}|${pz}|${pwx}|${pty}`;
                        const parent = this.cache.get(pKey);
                        if (parent) {
                            const sub = 1 << shift;
                            const subPx = TILE_PX / sub;
                            const sx = (wx & (sub - 1)) * subPx;
                            const sy = (ty & (sub - 1)) * subPx;
                            ctx.drawImage(parent, sx, sy, subPx, subPx, dx * TILE_PX, dy * TILE_PX, TILE_PX, TILE_PX);
                            anyPainted = true;
                            break;
                        }
                    }
                }

                if (!this.loading.has(key) && !this.failed.has(key)) {
                    const dist2 = (dx - centerSlot) ** 2 + (dy - centerSlot) ** 2;
                    wanted.push({ key, url: tileUrl(look, z, wx, ty), dist2 });
                }
            }
        }

        wanted.sort((a, b) => a.dist2 - b.dist2);
        this.queue = wanted;
        this.pump();

        this.ready = anyPainted;
        if (anyPainted) this.version++;
    }

    private pump() {
        while (this.activeCount < MAX_CONCURRENT && this.queue.length > 0) {
            const next = this.queue.shift()!;
            if (this.cache.has(next.key) || this.loading.has(next.key) || this.failed.has(next.key)) continue;
            this.loading.add(next.key);
            this.activeCount++;

            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.decoding = 'async';
            img.onload = () => {
                this.loading.delete(next.key);
                this.activeCount--;
                this.cache.set(next.key, img);
                while (this.cache.size > MAX_CACHE) {
                    const oldest = this.cache.keys().next().value;
                    if (oldest !== undefined) this.cache.delete(oldest);
                }
                // A group of arrivals needs only one atlas rebuild on the next draw.
                this.needsCompose = true;
                this.pump();
                this.onTileLoad();
            };
            img.onerror = () => {
                this.loading.delete(next.key);
                this.failed.add(next.key);
                this.activeCount--;
                this.pump();
            };
            img.src = next.url;
        }
    }
}
