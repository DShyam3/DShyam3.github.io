import { cellToBoundary, cellToChildren, cellToLatLng, cellToParent, getResolution, latLngToCell } from 'h3-js';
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
 * flicker between the two. Each patch on screen shows the finest level it has
 * built, up to the one asked for, and cross-fades when a finer one arrives --
 * so nothing goes blank while the worker catches up, and a patch never shows
 * two levels on top of each other for longer than the fade.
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
/** Its file is fetched once its cells reach this, a little before it is needed. */
const PREFETCH_PX = 4;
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
    private visible: string[] = [];
    private visiblePatchRes = PATCH_RES;
    private visibleView = '';
    private wantSent = '';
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
        this.wantSent = '';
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
        this.wantSent = '';
        // A new worker has to be asked to prepare its levels again.
        this.prepared.clear();
        this.patchKeys = {};
        this.rootKeys = new Set(this.baseCells.keys());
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
                    this.wantSent = '';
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
                this.wantSent = '';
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
    private chooseRes(pxPerRad: number): ShownRes {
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
        if (ceiling >= 4 && (res >= 4 || px(4) >= PREFETCH_PX)) this.ensureLevel(4);
        if (ceiling >= 5 && (res >= 5 || px(5) >= PREFETCH_PX)) this.ensureLevel(5);
        if (ceiling >= 6 && (res >= 6 || px(6) >= PREFETCH_PX)) this.ensureLevel(6);
        if (ceiling >= 7 && (res >= 7 || px(7) >= PREFETCH_PX)) this.ensureLevel(7);
        if (ceiling >= 8 && (res >= 8 || px(8) >= PREFETCH_PX)) this.ensureLevel(8);
        if (ceiling >= 9 && (res >= 9 || px(9) >= PREFETCH_PX)) this.ensureLevel(9);
        if (ceiling >= 10 && (res >= 10 || px(10) >= PREFETCH_PX)) this.ensureLevel(10);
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
     * All land patches visible in `view`, nearest the middle first, tested by
     * projecting each patch's 3D/2D centre with a full patch-radius horizon
     * and viewport margin so spinning the globe never clips patches at the limb.
     */
    private patchesOnScreen(view: GlobeView, _pxPerRad: number, patchRes: number): string[] | null {
        if (view.progress > 0 && view.progress < 1) return null;

        const cx = view.width / 2;
        const cy = view.height / 2;
        const isGlobe = view.progress >= 0.5;
        const filterLevel = (candidates: string[], pRes: number): [string, number][] => {
            // Includes the children that extend beyond their H3 parent's outline.
            const angularPad = hexSpacingRad(pRes) * 1.5;
            const out: [string, number][] = [];
            for (const key of candidates) {
                if (!this.hasLand(key, pRes)) continue;
                const a = this.getAnchor(key, pRes);
                let x: number;
                let y: number;
                let padX: number;
                let padY: number;
                if (isGlobe) {
                    const g = projectToGlobe(view, a.unit);
                    if (g.z < -angularPad) continue;
                    padX = padY = view.radius * angularPad + 4;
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
                        a.flatPad = { x: dx * 1.65, y: dy * 1.65 };
                    }
                    padX = view.flatW * a.flatPad.x + 4;
                    padY = view.flatH * a.flatPad.y + 4;
                    x = view.flatX + a.flat.nx * view.flatW;
                    y = view.flatY + a.flat.ny * view.flatH;
                }
                if (x < -padX || x > view.width + padX || y < -padY || y > view.height + padY) continue;
                out.push([key, (x - cx) ** 2 + (y - cy) ** 2]);
            }
            out.sort((a, b) => a[1] - b[1]);
            return out;
        };

        const visible1 = filterLevel([...this.rootKeys], 1);
        if (patchRes === 1) return visible1.map(([k]) => k);

        const visible2 = filterLevel(
            visible1.flatMap(([k]) => cellToChildren(k, 2)),
            2,
        );
        if (patchRes === 2) return visible2.map(([k]) => k);

        const visible3 = filterLevel(
            visible2.flatMap(([k]) => cellToChildren(k, 3)),
            3,
        );
        if (patchRes === 3) return visible3.map(([k]) => k);

        const visible4 = filterLevel(
            visible3.flatMap(([k]) => cellToChildren(k, 4)),
            4,
        );
        return visible4.map(([k]) => k);
    }

    private evict(now: number) {
        const active = new Set([...this.visible, ...this.states.keys()]);
        for (const res of [4, 5, 6, 7, 8] as DetailRes[]) {
            const mine = [...this.store.entries()].filter(([, p]) => p.res === res);
            let excess = mine.length - CAP[res];
            if (excess <= 0) continue;
            mine.sort((a, b) => a[1].lastSeen - b[1].lastSeen);
            const dropped: string[] = [];
            for (const [key, patch] of mine) {
                const patchKey = key.slice(key.indexOf(':') + 1);
                // Never evict an on-screen patch or one seen in the last second.
                if (excess <= 0) break;
                if (active.has(patchKey) || now - patch.lastSeen < 1000) continue;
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
        this.wantSent = '';
    }

    /** Clears the worker's queue once no finer level is wanted, so it stops building for nothing. */
    private stopWanting() {
        if (!this.wantSent || !this.worker || !this.projection) return;
        this.worker.postMessage({ type: 'want', res: 4, projection: this.projection.id, keys: [] } satisfies PatchWant);
        this.wantSent = '';
    }

    /**
     * This frame's draws. Zooming in waits until the visible patches of the
     * finer resolution are built on the GPU, then runs one synchronized
     * viewport-wide fluid transition (`transition`: 0 -> 1 over 220 ms) where
     * only the active resolution's borders and `u_base` land footprint are
     * drawn while the hex cells smoothly cross-fade and bloom into place.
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
        const want = this.chooseRes(pxPerRad);
        const now = performance.now();
        if (want === 3) this.stopWanting();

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

        if (want === 3) {
            startTransition(3);
            if (this.displayed === 3 && (this.transition >= 1 || this.prevDisplayed === null)) {
                this.states.clear();
                this.prevDisplayed = null;
                this.transition = 1;
                this.restyle('base', styles);
                return { draws: [{ key: 'base', alpha: 1 }], fading: false };
            }
        }

        const activeDetailRes = (want > 3 ? want : (this.prevDisplayed && this.prevDisplayed > 3 ? this.prevDisplayed : this.displayed)) as DetailRes;
        const targetPatchRes = patchResFor(activeDetailRes);
        const viewKey = `${targetPatchRes}|${!!this.patchKeys[4]}${!!this.patchKeys[5]}${!!this.patchKeys[6]}${!!this.patchKeys[7]}${!!this.patchKeys[8]}|${view.width}|${view.height}|${view.radius.toFixed(1)}|${view.cosRot.toFixed(4)}|${view.sinRot.toFixed(4)}|${view.sinLat.toFixed(4)}|${view.flatX.toFixed(0)}|${view.flatY.toFixed(0)}|${view.flatW.toFixed(0)}|${view.progress}`;
        if (viewKey !== this.visibleView) {
            const onScreen = this.patchesOnScreen(view, pxPerRad, targetPatchRes);
            if (onScreen) {
                this.visible = onScreen;
                this.visiblePatchRes = targetPatchRes;
                this.visibleView = viewKey;
            }
        }

        const missing: string[] = [];
        if (want > 3) {
            for (const key of this.visible) {
                const gpuKey = `${want}:${key}`;
                const stored = this.store.get(gpuKey);
                if (stored && !gl.hasPatch(gpuKey)) {
                    this.drop(gpuKey);
                    this.forget(want as DetailRes, [key]);
                }
                if (this.covers(want as DetailRes, key) && !this.store.has(gpuKey)) {
                    missing.push(key);
                }
            }
        }

        if (missing.length > 0) {
            const worker = this.ensureWorker();
            const sent = `${want}|${this.projection!.id}|${missing.join(',')}`;
            if (worker && sent !== this.wantSent) {
                this.wantSent = sent;
                worker.postMessage({ type: 'want', res: want as DetailRes, projection: this.projection!.id, keys: missing } satisfies PatchWant);
            }
        } else {
            this.stopWanting();
        }

        const wantReady = want === 3 || (!!this.patchKeys[want as DetailRes] && missing.length === 0);
        if (want < this.displayed || wantReady) {
            startTransition(want);
        }

        if (this.transition < 1) {
            this.transition = Math.min(1, this.transition + dt / TRANSITION_MS);
            if (this.transition >= 1) this.prevDisplayed = null;
        }

        const ceiling = this.displayed;
        const eased = 1 - Math.pow(1 - this.transition, 3);
        const transitioning = this.transition < 1 && this.prevDisplayed !== null && this.prevDisplayed !== ceiling;

        if (ceiling === 3 && !transitioning) {
            this.states.clear();
            this.restyle('base', styles);
            return { draws: [{ key: 'base', alpha: 1 }], fading: wantReady && ceiling !== want };
        }

        const draws: HexGlDraw[] = [];
        const onScreen = new Set(this.visible);
        for (const key of this.states.keys()) {
            if (!onScreen.has(key)) this.states.delete(key);
        }

        const appendLevelDraws = (res: ShownRes, cellAlpha: number, backdropAlpha: number, morph: number, recordState: boolean) => {
            if (res === 3) {
                this.restyle('base', styles);
                draws.push({ key: 'base', alpha: cellAlpha, backdropAlpha, morph });
                return;
            }
            const resPatchRes = patchResFor(res as DetailRes);
            const keysForRes = this.visiblePatchRes > resPatchRes
                ? [...new Set(this.visible.map((k) => cellToParent(k, resPatchRes)))]
                : this.visiblePatchRes < resPatchRes
                    ? this.visible.flatMap((k) => cellToChildren(k, resPatchRes))
                    : this.visible;
            for (const key of keysForRes) {
                let avail: ShownRes = 3;
                for (let r = res; r > 3; r--) {
                    const pRes = patchResFor(r as DetailRes);
                    const checkKey = getResolution(key) > pRes ? cellToParent(key, pRes) : key;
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
                const availPatchRes = avail === 3 ? PATCH_RES : patchResFor(avail as DetailRes);
                const drawKey = getResolution(key) > availPatchRes ? cellToParent(key, availPatchRes) : key;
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

        return { draws: dedupedDraws, fading: transitioning || (wantReady && ceiling !== want) || viewKey !== this.visibleView };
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
