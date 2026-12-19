import { cellToBoundary, cellToChildren, cellToLatLng, cellToParent, latLngToCell } from 'h3-js';
import type { FlatPoint, MapProjection } from '@/lib/mapProjections';
import { projectToGlobe, type GlobeView } from './globeProjection';
import { PATCH_RES, loadDetailLookup, patchResFor, type DetailRes, type HexDetailLookup } from './hexDetail';
import type { HexGlDraw, HexGlRenderer } from './hexGlRenderer';
import { degToUnit, hexSpacingRad, tierPatchData, type HexTierData, type UnitVector } from './hexMapData';
import type { LevelPrepare, LevelReady, PatchBuilt, PatchFailed, PatchForget, PatchWant } from './hexPatchWorker';

/**
 * Which hex level each part of the map shows as it zooms, and the patches
 * behind it.
 *
 * The map is cut into patches, one per resolution-1 cell (~700 km). A finer
 * level comes in when its cells would be at least `SHOW_PX` across, and goes
 * when they shrink under `HIDE_PX`, so a zoom that stops on the line does not
 * flicker between the two. The whole view changes level at once, cross-fading
 * as soon as the patches on screen are built. They are fetched and built ahead
 * of the zoom, in and out; where a fast one still outruns the worker, the view
 * steps through the nearest level that is ready (see `levelToShow`).
 *
 * At the whole-world view, with every patch on the base level, the base level
 * is drawn as one piece, as it always was: two draw calls, not hundreds.
 */

export type ShownRes = 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

/** A hex size held whatever the zoom, or null to follow the zoom. */
export type HexSizeLock = ShownRes | null;

/** About how far apart each level's cell centres are, for the size control. */
export const HEX_KM: Record<ShownRes, number> = { 3: 120, 4: 45, 5: 17, 6: 6, 7: 2, 8: 1, 9: 0.35, 10: 0.13 };

/** Human-readable hex size label (`120 km` .. `1 km`, `350 m`, `130 m`). */
export function formatHexSize(res: ShownRes): string {
    const km = HEX_KM[res];
    return km >= 1 ? `${km} km` : `${Math.round(km * 1000)} m`;
}

/**
 * Held at a fine size, the finer levels still wait until their cells are this
 * many pixels across: over the whole world level 4 is ~82,000 cells, level 5
 * is ~570,000, level 6 is ~3.9 million, level 7 is ~27 million and level 8 is
 * ~190 million, so the coarser level stands in when zoomed out.
 */
export const LOCKED_LEVEL4_MIN_PX = 4.5;
const LOCKED_LEVEL4_HIDE_PX = 3.8;
export const LOCKED_LEVEL5_MIN_PX = 5;
const LOCKED_LEVEL5_HIDE_PX = 4;
export const LOCKED_LEVEL6_MIN_PX = 4.5;
const LOCKED_LEVEL6_HIDE_PX = 3.6;
export const LOCKED_LEVEL7_MIN_PX = 4.5;
const LOCKED_LEVEL7_HIDE_PX = 3.6;
export const LOCKED_LEVEL8_MIN_PX = 4.5;
const LOCKED_LEVEL8_HIDE_PX = 3.6;
export const LOCKED_LEVEL9_MIN_PX = 4.5;
const LOCKED_LEVEL9_HIDE_PX = 3.6;
export const LOCKED_LEVEL10_MIN_PX = 4.5;
const LOCKED_LEVEL10_HIDE_PX = 3.6;

/** A finer level comes in once its cells are this many pixels across... */
const SHOW_PX = 8;
/** ...and goes once they are under this. */
const HIDE_PX = 6.5;
/** Its file is fetched once its cells reach this, a little before it is needed... */
const PREFETCH_PX = 4;
/** ...or this while zooming in, nearly two levels ahead: level 6's file is 6.5 MB. */
const PREFETCH_ZOOMING_PX = 1.5;
/** While zooming in, its patches start building once its cells reach this. */
const AHEAD_PX = 4;
/** At most this many patches of a level not yet due are asked for, nearest the middle first. */
const AHEAD_MAX = 48;
/** Zooming out, a finer level is kept on screen down to this size while the coarser one builds. */
const HOLD_PX = 2.5;
/** Duration of the synchronized fluid resolution transition, in milliseconds. */
const TRANSITION_MS = 220;
/** At most this many built patches of a level are kept, GPU and all; the longest off screen go first. */
const CAP: Record<DetailRes, number> = { 4: 480, 5: 120, 6: 140, 7: 160, 8: 180, 9: 180, 10: 180 };

interface PatchAnchor {
    key: string;
    unit: UnitVector;
    flat: FlatPoint;
    flatPad?: { x: number; y: number };
}

/** Whether a level could be put on screen this frame, and if not, why not. */
export type LevelState = 'ready' | 'building' | 'too small';

/**
 * The level to show when the zoom calls for `want` and `shown` is on screen.
 *
 * The one wanted, once built. Until then, the nearest to it that is ready, so a
 * zoom that outruns the worker steps through the sizes between rather than
 * stretching one hex across the screen. With none ready, what is showing stays:
 * on the way out its cells only shrink, where dropping it would leave giant hexes
 * across the view rather than only behind its newly exposed edges. Once they are
 * too small to draw, it gives way.
 */
export function levelToShow(want: ShownRes, shown: ShownRes, stateOf: (level: ShownRes) => LevelState): ShownRes {
    const out = shown > want;
    for (let level = want; level !== shown; level = (level + (out ? 1 : -1)) as ShownRes) {
        const state = stateOf(level);
        if (state === 'ready') return level;
        if (state === 'too small') return want;
    }
    return out && stateOf(shown) === 'too small' ? want : shown;
}

export interface LevelStyles {
    /** Changes whenever any style input does. */
    version: number;
    /** The base level's style bytes, by `HexCell.index`. */
    base: Uint8Array;
    /** Only cells with a non-default style, by H3 index. */
    detail(res: DetailRes, patch: string): ReadonlyMap<string, number> | undefined;
}

/** A built patch. Its geometry lives on the GPU only; this keeps what restyling needs. */
interface StoredPatch {
    res: DetailRes;
    h3: string[];
    marked: boolean;
    lastSeen: number;
}

interface PatchState {
    shown: ShownRes;
}

interface VisiblePatch {
    key: string;
    /** Truly on screen, rather than in the margin kept ready around it. */
    inView: boolean;
    /** From the middle of the view, squared. */
    distance: number;
}

export class HexLevels {
    private onChange: () => void = () => {};
    private gl: HexGlRenderer | null = null;
    private tier: HexTierData | null = null;
    private projection: MapProjection | null = null;
    /** The base level's cells and border segments per patch, by index. */
    private baseCells = new Map<string, number[]>();
    private rootKeys = new Set<string>();
    private baseBorders = new Map<string, number[]>();
    private detail: Partial<Record<DetailRes, HexDetailLookup>> = {};
    /** The patches each level has land in, from the worker. */
    private patchKeys: Partial<Record<DetailRes, Set<string>>> = {};
    private loading = new Set<DetailRes>();
    /** Levels the current worker has been asked to prepare. */
    private prepared = new Set<DetailRes>();
    private retryTimers = new Map<DetailRes, ReturnType<typeof setTimeout>>();
    private worker: Worker | null | undefined;
    private workerRetry?: ReturnType<typeof setTimeout>;
    private store = new Map<string, StoredPatch>();
    private states = new Map<string, PatchState>();
    private styled = new Map<string, number>();
    private anchors1 = new Map<string, PatchAnchor>();
    private anchors2 = new Map<string, PatchAnchor>();
    private anchors3 = new Map<string, PatchAnchor>();
    private anchors4 = new Map<string, PatchAnchor>();
    /** The land patches in `visibleView`, by patch resolution. */
    private visible = new Map<number, VisiblePatch[]>();
    private visibleView = '';
    /** Patches this frame is waiting on or has ahead, which must not be evicted. */
    private needed = new Set<string>();
    private lastPxPerRad = 0;
    /** The list the worker was last sent, or null if it has to be sent again. */
    private wantSent: string | null = null;
    private current: ShownRes = 3;
    private displayed: ShownRes = 3;
    private prevDisplayed: ShownRes | null = null;
    private transition = 1;
    private lock: HexSizeLock = null;

    setOnChange(onChange: () => void) {
        this.onChange = onChange;
    }

    /**
     * A new renderer, tier or projection: the GPU holds nothing yet, and
     * patches built in another projection are thrown away.
     */
    reset(gl: HexGlRenderer | null, tier: HexTierData, projection: MapProjection) {
        // The GPU is new, so every built patch has to be built again.
        this.store.clear();
        this.wantSent = null;
        this.worker?.postMessage({ type: 'forget' } satisfies PatchForget);
        this.gl = gl;
        this.tier = tier;
        this.projection = projection;
        this.states.clear();
        this.styled.clear();
        this.anchors1.clear();
        this.anchors2.clear();
        this.anchors3.clear();
        this.anchors4.clear();
        this.displayed = 3;
        this.prevDisplayed = null;
        this.transition = 1;
        this.visibleView = '';
        const grouped = groupBase(tier);
        this.baseCells = grouped.cells;
        for (const key of grouped.cells.keys()) this.rootKeys.add(key);
        this.baseBorders = grouped.borders;
        if (gl) gl.addPatch('base', tierPatchData(tier));
    }

    /** Stops the worker. A later frame that needs one starts it again (a remount, or StrictMode's double mount). */
    dispose() {
        this.worker?.terminate();
        clearTimeout(this.workerRetry);
        this.worker = undefined;
        this.wantSent = null;
        // A new worker has to be asked to prepare its levels again.
        this.prepared.clear();
        this.patchKeys = {};
        this.rootKeys = new Set(this.baseCells.keys());
        this.visibleView = '';
        for (const timer of this.retryTimers.values()) clearTimeout(timer);
        this.retryTimers.clear();
    }

    /** Holds one hex size whatever the zoom (see `LOCKED_LEVEL5_MIN_PX`), or follows the zoom again with null. */
    setLock(lock: HexSizeLock) {
        this.lock = lock;
    }

    /** The level the last frame showed. */
    get shownRes(): ShownRes {
        return this.displayed;
    }

    /** Resolution selected by the camera scale, including while its patches are building. */
    get requestedRes(): ShownRes {
        return this.current;
    }

    level(res: DetailRes): HexDetailLookup | undefined {
        return this.detail[res];
    }

    /** The level shown at a place, in radians: where a pointer there picks from. */
    shownAt(lat: number, lon: number): ShownRes {
        if (this.displayed === 3 || this.states.size === 0) return 3;
        const pRes = patchResFor(this.displayed as DetailRes);
        const cell = latLngToCell((lat * 180) / Math.PI, (lon * 180) / Math.PI, this.displayed);
        const key = cellToParent(cell, pRes);
        return this.states.get(key)?.shown ?? this.displayed;
    }

    private retryLevel(res: DetailRes) {
        if (this.retryTimers.has(res)) return;
        this.retryTimers.set(res, setTimeout(() => {
            this.retryTimers.delete(res);
            this.onChange();
        }, 3000));
    }

    private ensureLevel(res: DetailRes) {
        if (this.retryTimers.has(res)) return;
        const worker = this.ensureWorker();
        if (!worker) return;
        // The worker cuts the level into patches; the page keeps only the lookup.
        if (!this.prepared.has(res)) {
            this.prepared.add(res);
            worker.postMessage({ type: 'prepare', res } satisfies LevelPrepare);
        }
        if (this.detail[res] || this.loading.has(res)) return;
        this.loading.add(res);
        loadDetailLookup(res)
            .then((level) => {
                this.detail[res] = level;
                // A patch styled before the lookup came had no cities or selection to light.
                this.styled.clear();
                this.onChange();
            })
            .catch(() => {
                if (this.worker === worker) this.retryLevel(res);
            })
            .finally(() => this.loading.delete(res));
    }

    private ensureWorker(): Worker | null {
        if (this.worker !== undefined) return this.worker;
        try {
            const worker = new Worker(new URL('./hexPatchWorker.ts', import.meta.url), { type: 'module' });
            worker.onmessage = (event: MessageEvent<PatchBuilt | PatchFailed | LevelReady>) => {
                const message = event.data;
                if (message.type === 'failed') {
                    this.prepared.delete(message.res);
                    this.wantSent = null;
                    this.retryLevel(message.res);
                    this.onChange();
                    return;
                }
                if (message.type === 'level') {
                    this.patchKeys[message.res] = new Set(message.keys);
                    for (const key of message.keys) {
                        this.rootKeys.add(message.res < 6 ? key : cellToParent(key, PATCH_RES));
                    }
                    this.visibleView = '';
                    this.onChange();
                    return;
                }
                if (message.projection !== this.projection?.id) return;
                const key = `${message.res}:${message.key}`;
                if (!this.gl) return;
                this.gl.addPatch(key, message.data, message.res);
                this.store.set(key, {
                    res: message.res,
                    h3: message.h3,
                    marked: false,
                    lastSeen: performance.now(),
                });
                this.styled.delete(key);
                this.evict(performance.now());
                this.onChange();
            };
            worker.onerror = () => {
                this.worker?.terminate();
                this.worker = null;
                this.wantSent = null;
                this.prepared.clear();
                this.workerRetry = setTimeout(() => {
                    this.worker = undefined;
                    this.onChange();
                }, 3000);
                this.onChange();
            };
            this.worker = worker;
        } catch {
            this.worker = null;
        }
        return this.worker;
    }

    /** The level to show at this scale, given pixels per radian on the map. */
    private chooseRes(pxPerRad: number, zoomingIn: boolean): ShownRes {
        const px = (res: ShownRes) => hexSpacingRad(res) * pxPerRad;
        let res: ShownRes = 3;
        if (this.lock !== null) {
            const showFour = px(4) >= (this.current >= 4 ? LOCKED_LEVEL4_HIDE_PX : LOCKED_LEVEL4_MIN_PX);
            const showFive = px(5) >= (this.current >= 5 ? LOCKED_LEVEL5_HIDE_PX : LOCKED_LEVEL5_MIN_PX);
            const showSix = px(6) >= (this.current >= 6 ? LOCKED_LEVEL6_HIDE_PX : LOCKED_LEVEL6_MIN_PX);
            const showSeven = px(7) >= (this.current >= 7 ? LOCKED_LEVEL7_HIDE_PX : LOCKED_LEVEL7_MIN_PX);
            const showEight = px(8) >= (this.current >= 8 ? LOCKED_LEVEL8_HIDE_PX : LOCKED_LEVEL8_MIN_PX);
            const showNine = px(9) >= (this.current >= 9 ? LOCKED_LEVEL9_HIDE_PX : LOCKED_LEVEL9_MIN_PX);
            const showTen = px(10) >= (this.current >= 10 ? LOCKED_LEVEL10_HIDE_PX : LOCKED_LEVEL10_MIN_PX);
            if (this.lock === 10) res = showTen ? 10 : showNine ? 9 : showEight ? 8 : showSeven ? 7 : showSix ? 6 : showFive ? 5 : showFour ? 4 : 3;
            else if (this.lock === 9) res = showNine ? 9 : showEight ? 8 : showSeven ? 7 : showSix ? 6 : showFive ? 5 : showFour ? 4 : 3;
            else if (this.lock === 8) res = showEight ? 8 : showSeven ? 7 : showSix ? 6 : showFive ? 5 : showFour ? 4 : 3;
            else if (this.lock === 7) res = showSeven ? 7 : showSix ? 6 : showFive ? 5 : showFour ? 4 : 3;
            else if (this.lock === 6) res = showSix ? 6 : showFive ? 5 : showFour ? 4 : 3;
            else if (this.lock === 5) res = showFive ? 5 : showFour ? 4 : 3;
            else if (this.lock === 4) res = showFour ? 4 : 3;
            else res = 3;
        } else {
            if (px(4) >= (this.current >= 4 ? HIDE_PX : SHOW_PX)) res = 4;
            if (px(5) >= (this.current >= 5 ? HIDE_PX : SHOW_PX)) res = 5;
            if (px(6) >= (this.current >= 6 ? HIDE_PX : SHOW_PX)) res = 6;
            if (px(7) >= (this.current >= 7 ? HIDE_PX : SHOW_PX)) res = 7;
            if (px(8) >= (this.current >= 8 ? HIDE_PX : SHOW_PX)) res = 8;
            if (px(9) >= (this.current >= 9 ? HIDE_PX : SHOW_PX)) res = 9;
            if (px(10) >= (this.current >= 10 ? HIDE_PX : SHOW_PX)) res = 10;
        }
        // Never fetched past a held size: holding 45 km never loads level 5+.
        const ceiling = this.lock ?? 10;
        const lead = zoomingIn ? PREFETCH_ZOOMING_PX : PREFETCH_PX;
        for (const level of [4, 5, 6, 7, 8, 9, 10] as DetailRes[]) {
            if (level <= ceiling && (res >= level || px(level) >= lead)) this.ensureLevel(level);
        }
        // Without a worker, or with a level that would not load, stay coarser.
        if (res > 3 && !this.ensureWorker()) res = 3;
        while (res > 3 && this.retryTimers.has(res as DetailRes) && !this.patchKeys[res as DetailRes]) {
            res = (res - 1) as ShownRes;
        }
        this.current = res;
        return res;
    }

    /** The two finest tiers synthesize children inside the same resolution-2 coverage as 6 km. */
    private covers(res: DetailRes, key: string): boolean | undefined {
        return this.patchKeys[res]?.has(res >= 7 ? cellToParent(key, 2) : key);
    }

    private hasLand(key: string, patchRes: number): boolean {
        if (patchRes >= 2) {
            const parent = patchRes === 2 ? key : cellToParent(key, 2);
            return this.patchKeys[6]?.has(parent) ?? this.baseCells.has(cellToParent(parent, PATCH_RES));
        }
        return this.rootKeys.has(key);
    }

    private getAnchor(key: string, patchRes: number): PatchAnchor {
        const cache = patchRes === 4
            ? this.anchors4
            : patchRes === 3
                ? this.anchors3
                : patchRes === 2
                    ? this.anchors2
                    : this.anchors1;
        let anchor = cache.get(key);
        if (!anchor) {
            const [lat, lon] = cellToLatLng(key);
            const c = degToUnit(lat, lon);
            anchor = { key, unit: c.unit, flat: this.projection!.project(c.lon, c.lat) };
            cache.set(key, anchor);
        }
        return anchor;
    }

    /**
     * The land patches of a resolution in `view`, nearest the middle first,
     * tested by projecting each patch's centre with a margin of more than its
     * own radius, so spinning the globe never clips one at the limb. Kept
     * until the view moves; a finer resolution is cut from the coarser one.
     */
    private visibleAt(view: GlobeView, pRes: number): VisiblePatch[] {
        const kept = this.visible.get(pRes);
        if (kept) return kept;
        const candidates = pRes === PATCH_RES
            ? [...this.rootKeys]
            : this.visibleAt(view, pRes - 1).flatMap((patch) => cellToChildren(patch.key, pRes));
        const cx = view.width / 2;
        const cy = view.height / 2;
        // A patch's cells reach 0.66 of the spacing from its centre on the
        // globe, and up to 1.21x its outline on a flat map (Mercator).
        const spacing = hexSpacingRad(pRes);
        const out: VisiblePatch[] = [];
        for (const key of candidates) {
            if (!this.hasLand(key, pRes)) continue;
            const a = this.getAnchor(key, pRes);
            let x: number;
            let y: number;
            let reachX: number;
            let reachY: number;
            let margin: number;
            let facing = true;
            if (view.progress >= 0.5) {
                const g = projectToGlobe(view, a.unit);
                if (g.z < -spacing * 1.5) continue;
                facing = g.z >= -spacing * 0.7;
                reachX = reachY = view.radius * spacing * 0.7;
                margin = 1.5 / 0.7;
                x = g.x;
                y = g.y;
            } else {
                if (!a.flatPad) {
                    let dx = 0;
                    let dy = 0;
                    for (const [lat, lon] of cellToBoundary(key)) {
                        const v = this.projection!.project(lon * Math.PI / 180, lat * Math.PI / 180);
                        dx = Math.max(dx, Math.abs(v.nx - a.flat.nx));
                        dy = Math.max(dy, Math.abs(v.ny - a.flat.ny));
                    }
                    a.flatPad = { x: dx * 1.25, y: dy * 1.25 };
                }
                reachX = view.flatW * a.flatPad.x;
                reachY = view.flatH * a.flatPad.y;
                margin = 1.65 / 1.25;
                x = view.flatX + a.flat.nx * view.flatW;
                y = view.flatY + a.flat.ny * view.flatH;
            }
            // How far the centre lies outside the view, on each axis.
            const outX = Math.max(-x, x - view.width);
            const outY = Math.max(-y, y - view.height);
            if (outX > reachX * margin + 12 || outY > reachY * margin + 12) continue;
            out.push({
                key,
                // The view may have moved up to 8 px since (see `viewKey`).
                inView: facing && outX <= reachX + 12 && outY <= reachY + 12,
                distance: (x - cx) ** 2 + (y - cy) ** 2,
            });
        }
        out.sort((a, b) => a.distance - b.distance);
        this.visible.set(pRes, out);
        return out;
    }

    /** Whether every patch of a level on screen is built, so the view can change to it. */
    private ready(view: GlobeView, res: ShownRes): boolean {
        if (res === 3) return true;
        const level = res as DetailRes;
        if (!this.patchKeys[level]) return false;
        return this.visibleAt(view, patchResFor(level)).every(
            ({ key, inView }) => !inView || this.store.has(`${res}:${key}`) || !this.covers(level, key),
        );
    }

    /**
     * Asks the worker for what this view lacks: the level due first, then
     * whatever the camera needs soonest. Mid-zoom that is the next level that
     * way; at rest or panning it is the margin around the view.
     */
    private request(view: GlobeView, pxPerRad: number, want: ShownRes, zooming: number) {
        if (!this.worker) return;
        const gl = this.gl!;
        const ceiling = this.lock ?? 10;
        const patches: [DetailRes, string][] = [];
        this.needed.clear();
        const add = (res: number, inView: boolean | null, limit = Infinity) => {
            const level = res as DetailRes;
            // A level the worker failed to load is not `prepared` until its retry is due.
            if (res < 4 || res > ceiling || !this.patchKeys[level] || !this.prepared.has(level)) return;
            let taken = 0;
            for (const patch of this.visibleAt(view, patchResFor(level))) {
                if (inView !== null && patch.inView !== inView) continue;
                if (taken++ >= limit) return;
                const gpuKey = `${res}:${patch.key}`;
                this.needed.add(gpuKey);
                if (this.store.has(gpuKey) && !gl.hasPatch(gpuKey)) {
                    this.drop(gpuKey);
                    this.forget(level, [patch.key]);
                }
                if (!this.store.has(gpuKey) && this.covers(level, patch.key)) patches.push([level, patch.key]);
            }
        };
        const margin = () => add(want, false);
        const coarser = () => add(want - 1, true, AHEAD_MAX);
        const finer = () => {
            if (hexSpacingRad(want + 1) * pxPerRad >= AHEAD_PX) add(want + 1, true, AHEAD_MAX);
        };
        add(want, true);
        for (const next of zooming > 0 ? [finer, margin, coarser] : zooming < 0 ? [coarser, margin] : [margin, coarser, finer]) next();

        const sent = patches.map(([res, key]) => `${res}:${key}`).join(',');
        if (sent === this.wantSent) return;
        // Sent empty too, so the worker stops building for a view that has gone.
        this.wantSent = sent;
        this.worker.postMessage({ type: 'want', projection: this.projection!.id, patches } satisfies PatchWant);
    }

    private evict(now: number) {
        for (const res of [4, 5, 6, 7, 8, 9, 10] as DetailRes[]) {
            const mine = [...this.store.entries()].filter(([, p]) => p.res === res);
            let excess = mine.length - CAP[res];
            if (excess <= 0) continue;
            mine.sort((a, b) => a[1].lastSeen - b[1].lastSeen);
            const dropped: string[] = [];
            for (const [key, patch] of mine) {
                const patchKey = key.slice(key.indexOf(':') + 1);
                // Never evict an on-screen patch, one built ahead or one seen in the last second.
                if (excess <= 0) break;
                if (this.needed.has(key) || this.states.has(patchKey) || now - patch.lastSeen < 1000) continue;
                this.drop(key);
                dropped.push(patchKey);
                excess--;
            }
            this.forget(res, dropped);
        }
    }

    private drop(key: string) {
        this.store.delete(key);
        this.styled.delete(key);
        this.gl?.removePatch(key);
    }

    /** Tells the worker these may be asked for again. */
    private forget(res: DetailRes, keys: string[]) {
        if (keys.length === 0 || !this.worker || !this.projection) return;
        this.worker.postMessage({ type: 'forget', res, projection: this.projection.id, keys } satisfies PatchForget);
        this.wantSent = null;
    }

    /**
     * This frame's draws. A change of level waits until its patches on screen
     * are built on the GPU, then runs one synchronized viewport-wide fluid
     * transition (`transition`: 0 -> 1 over 220 ms, or 110 ms once another
     * level is waiting) where only the active resolution's borders and `u_base`
     * land footprint are drawn while the hex cells smoothly cross-fade and
     * bloom into place.
     */
    frame(
        view: GlobeView,
        dt: number,
        pxPerRad: number,
        styles: LevelStyles,
        reducedMotion = false,
    ): { draws: HexGlDraw[]; fading: boolean } {
        const gl = this.gl;
        if (!gl || !this.tier) return { draws: [], fading: false };
        const zooming = this.lastPxPerRad > 0 ? pxPerRad - this.lastPxPerRad : 0;
        this.lastPxPerRad = pxPerRad;
        const want = this.chooseRes(pxPerRad, zooming > 0);
        const now = performance.now();

        const startTransition = (next: ShownRes) => {
            if (next === this.displayed) return;
            if (reducedMotion) {
                this.displayed = next;
                this.prevDisplayed = null;
                this.transition = 1;
            } else if (next === this.prevDisplayed) {
                // Reverse the cubic fade from the opacity already on screen.
                const incomingAlpha = (1 - this.transition) ** 3;
                this.prevDisplayed = this.displayed;
                this.displayed = next;
                this.transition = 1 - Math.cbrt(1 - incomingAlpha);
            } else if (this.prevDisplayed === null) {
                this.prevDisplayed = this.displayed;
                this.displayed = next;
                this.transition = 0;
            }
        };

        // Mid-morph no point on screen stands for a place, so the patches on
        // screen cannot be worked out: the base in one piece until it lands.
        const morphing = view.progress > 0 && view.progress < 1;
        if (morphing) {
            this.states.clear();
            this.displayed = 3;
            this.prevDisplayed = null;
            this.transition = 1;
            this.restyle('base', styles);
            return { draws: [{ key: 'base', alpha: 1 }], fading: false };
        }

        // To 8 px, so a drag at street scale counts as a move.
        const turn = view.radius / 8;
        const viewKey = [
            view.width, view.height, view.progress, pxPerRad,
            view.cosRot * turn, view.sinRot * turn, view.cosLat * turn, view.sinLat * turn, view.flatX / 8, view.flatY / 8,
        ].map(Math.round).join('|');
        if (viewKey !== this.visibleView) {
            this.visible.clear();
            this.visibleView = viewKey;
        }
        this.request(view, pxPerRad, want, zooming);

        const target = levelToShow(want, this.displayed, (res) => {
            // Asked first: a level this small would be thousands of patches to look through.
            if (hexSpacingRad(res) * pxPerRad < HOLD_PX) return 'too small';
            return this.ready(view, res) ? 'ready' : 'building';
        });
        startTransition(target);

        if (this.transition < 1) {
            // Twice as fast when the zoom has already called up another level, so fades do not queue.
            const pace = target === this.displayed ? 1 : 2;
            this.transition = Math.min(1, this.transition + (pace * dt) / TRANSITION_MS);
            // A fast zoom out can shrink the outgoing cells to nothing before their fade ends.
            if (this.prevDisplayed && hexSpacingRad(this.prevDisplayed) * pxPerRad < HOLD_PX) this.transition = 1;
            if (this.transition >= 1) this.prevDisplayed = null;
        }

        const ceiling = this.displayed;
        const eased = 1 - Math.pow(1 - this.transition, 3);
        const transitioning = this.transition < 1 && this.prevDisplayed !== null && this.prevDisplayed !== ceiling;

        if (ceiling === 3 && !transitioning) {
            this.states.clear();
            this.restyle('base', styles);
            return { draws: [{ key: 'base', alpha: 1 }], fading: ceiling !== target };
        }

        const draws: HexGlDraw[] = [];
        this.states.clear();

        const appendLevelDraws = (res: ShownRes, cellAlpha: number, backdropAlpha: number, morph: number, recordState: boolean) => {
            if (res === 3) {
                this.restyle('base', styles);
                draws.push({ key: 'base', alpha: cellAlpha, backdropAlpha, morph });
                return;
            }
            const keyRes = patchResFor(res as DetailRes);
            for (const { key, inView } of this.visibleAt(view, keyRes)) {
                let avail: ShownRes = 3;
                for (let r = res; r > 3; r--) {
                    const pRes = patchResFor(r as DetailRes);
                    const checkKey = keyRes > pRes ? cellToParent(key, pRes) : key;
                    // If level `r`'s patch index is loaded and `checkKey` has no land at `r`,
                    // this sub-patch is pure sea at `r` — never fall back to a coarser parent
                    // patch whose borders and cells overlap sibling sub-patches of `r`.
                    if (this.covers(r as DetailRes, checkKey) === false) {
                        avail = r as ShownRes;
                        break;
                    }
                    const stored = this.store.get(`${r}:${checkKey}`);
                    if (!stored) continue;
                    if (!gl.hasPatch(`${r}:${checkKey}`)) {
                        this.drop(`${r}:${checkKey}`);
                        this.forget(r as DetailRes, [checkKey]);
                        continue;
                    }
                    stored.lastSeen = now;
                    avail = r as ShownRes;
                    break;
                }
                // A coarser patch reaches back over finer ones on screen, so an unbuilt
                // one in the margin is left out: nobody can see that it is missing.
                if (avail !== res && !inView) continue;
                const availPatchRes = avail === 3 ? PATCH_RES : patchResFor(avail as DetailRes);
                const drawKey = keyRes > availPatchRes ? cellToParent(key, availPatchRes) : key;
                if (avail > 3 && this.covers(avail as DetailRes, drawKey) === false) {
                    continue;
                }
                if (recordState) this.states.set(key, { shown: avail });
                const effectiveBackdrop = avail === res ? backdropAlpha : 0;
                this.drawPatch(draws, drawKey, avail, cellAlpha, styles, effectiveBackdrop, morph);
            }
        };

        const dedupedDraws: HexGlDraw[] = [];
        const pushDeduped = () => {
            const seen = new Set<string>();
            for (const d of draws) {
                const id = `${d.key}|${d.backdropAlpha ?? d.alpha}`;
                if (seen.has(id)) continue;
                seen.add(id);
                dedupedDraws.push(d);
            }
            draws.length = 0;
        };

        if (transitioning && this.prevDisplayed !== null) {
            const finer = ceiling > this.prevDisplayed;
            const prevMorph = finer ? 1 + 0.04 * eased : 1 - 0.06 * eased;
            const nextMorph = finer ? 0.86 + 0.14 * eased : 1.06 - 0.06 * eased;
            // Incoming resolution owns the border and u_base land footprint (backdropAlpha = 1)
            // so coastlines never double up, while outgoing and incoming hex cells cross-fade and morph.
            appendLevelDraws(this.prevDisplayed, 1 - eased, 0, prevMorph, false);
            pushDeduped();
            appendLevelDraws(ceiling, eased, 1, nextMorph, true);
            pushDeduped();
        } else {
            appendLevelDraws(ceiling, 1, 1, 1, true);
            pushDeduped();
        }

        return { draws: dedupedDraws, fading: transitioning || ceiling !== target };
    }

    private drawPatch(draws: HexGlDraw[], key: string, res: ShownRes, alpha: number, styles: LevelStyles, backdropAlpha = alpha, morph = 1) {
        if (alpha <= 0 && backdropAlpha <= 0) return;
        const gpuKey = `${res}:${key}`;
        if (res === 3) {
            const cells = this.baseCells.get(key);
            if (!cells) return;
            if (!this.gl!.hasPatch(gpuKey)) {
                this.gl!.addPatch(gpuKey, tierPatchData(this.tier!, cells, this.baseBorders.get(key)));
            }
        } else if (!this.gl!.hasPatch(gpuKey)) {
            return;
        }
        this.restyle(gpuKey, styles);
        draws.push({ key: gpuKey, alpha, backdropAlpha, morph });
    }

    /** Rewrites a patch's style bytes if any style input changed since it last was. */
    private restyle(gpuKey: string, styles: LevelStyles) {
        if (this.styled.get(gpuKey) === styles.version) return;
        let bytes: Uint8Array | undefined;
        if (gpuKey === 'base') {
            bytes = styles.base;
        } else if (gpuKey.startsWith('3:')) {
            const cells = this.baseCells.get(gpuKey.slice(2)) ?? [];
            bytes = Uint8Array.from(cells, (i) => styles.base[i]);
        } else {
            const stored = this.store.get(gpuKey);
            if (!stored) return;
            const marks = styles.detail(stored.res, gpuKey.slice(2));
            if (marks || stored.marked) {
                bytes = new Uint8Array(stored.h3.length);
                for (const [cell, style] of marks ?? []) {
                    const index = stored.h3.indexOf(cell);
                    if (index !== -1) bytes[index] = style;
                }
            }
            stored.marked = !!marks;
        }
        if (bytes) this.gl!.setPatchStyles(gpuKey, bytes);
        this.styled.set(gpuKey, styles.version);
    }
}

const groupedBase = new WeakMap<Map<string, number>, { cells: Map<string, number[]>; borders: Map<string, number[]> }>();

/**
 * The base level's cells and border segments by patch. Every projection of a
 * tier shares its index map, so this is worked out once per tier, not per switch.
 */
function groupBase(tier: HexTierData) {
    const cached = groupedBase.get(tier.cellIndexByH3);
    if (cached) return cached;
    const push = (map: Map<string, number[]>, key: string, i: number) => {
        const list = map.get(key);
        if (list) list.push(i);
        else map.set(key, [i]);
    };
    const cells = new Map<string, number[]>();
    const borders = new Map<string, number[]>();
    tier.cells.forEach((cell, i) => push(cells, cellToParent(cell.h3Index, PATCH_RES), i));
    tier.borderSegments.forEach((seg, i) => push(borders, cellToParent(seg.from, PATCH_RES), i));
    const grouped = { cells, borders };
    groupedBase.set(tier.cellIndexByH3, grouped);
    return grouped;
}
