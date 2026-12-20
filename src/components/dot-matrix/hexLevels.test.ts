import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cellToParent, getResolution } from 'h3-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getMapProjection } from '@/lib/mapProjections';
import type { GlobeView } from './globeProjection';
import { decodeDetailLevelBin, FINEST_RES, type DetailRes } from './hexDetail';
import type { HexGlRenderer } from './hexGlRenderer';
import { HexLevels, levelToShow, type LevelState, type ShownRes } from './hexLevels';
import { decodeHexTierBin, hexSpacingRad } from './hexMapData';

const states = (map: Partial<Record<ShownRes, LevelState>>) => (level: ShownRes) => map[level] ?? 'building';

describe('levelToShow', () => {
    it('changes to the level the zoom calls for once it is built', () => {
        expect(levelToShow(6, 5, states({ 6: 'ready' }))).toBe(6);
        expect(levelToShow(5, 6, states({ 5: 'ready' }))).toBe(5);
        expect(levelToShow(6, 6, states({}))).toBe(6);
    });

    it('steps through the finest level ready when a zoom in outruns the worker', () => {
        expect(levelToShow(10, 4, states({ 5: 'ready', 7: 'ready' }))).toBe(7);
        expect(levelToShow(10, 4, states({}))).toBe(4);
    });

    it('keeps the finer level on the way out until a coarser one is built', () => {
        expect(levelToShow(8, 10, states({}))).toBe(10);
        expect(levelToShow(8, 10, states({ 9: 'ready' }))).toBe(9);
    });

    it('gives way on the way out once the finer cells are too small to draw', () => {
        expect(levelToShow(8, 10, states({ 10: 'too small' }))).toBe(8);
        expect(levelToShow(6, 10, states({ 8: 'too small' }))).toBe(6);
    });

    it('never treats a coarse level on screen as too small while zooming in', () => {
        expect(levelToShow(6, 4, states({ 4: 'too small' }))).toBe(4);
    });
});

describe('HexLevels over a zoom in and out', () => {
    const file = (path: string) => {
        const bytes = readFileSync(resolve(__dirname, '../../../public', path.slice(1)));
        return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    };
    /** Builds one patch each time it is asked to, so a level change has patches still to come. */
    class SlowWorker {
        static last: SlowWorker;
        onmessage: (event: { data: unknown }) => void = () => {};
        queue: [DetailRes, string][] = [];
        constructor() {
            SlowWorker.last = this;
        }
        terminate() {}
        postMessage(message: { type: string; res: DetailRes; patches: [DetailRes, string][] }) {
            if (message.type === 'want') this.queue = message.patches;
            if (message.type !== 'prepare') return;
            const keys = [...decodeDetailLevelBin(file(`/data/hex-map-v2-r${Math.min(message.res, 6)}.bin`)).patches.keys()];
            queueMicrotask(() => this.onmessage({ data: { type: 'level', res: message.res, keys } }));
        }
        build() {
            for (const [res, key] of this.queue.splice(0, 1)) {
                this.onmessage({ data: { type: 'built', res, projection: 'equal-earth', key, h3: [], data: {} } });
            }
        }
    }

    beforeEach(() => {
        vi.stubGlobal('Worker', SlowWorker);
        vi.stubGlobal('fetch', async (path: string) => ({ ok: true, arrayBuffer: async () => file(path) }));
    });
    afterEach(() => vi.unstubAllGlobals());

    it('never covers a finer patch going in, fills the edges exposed going out, and settles on the level due', async () => {
        const held = new Set<string>();
        const gl = {
            addPatch: (key: string) => held.add(key),
            hasPatch: (key: string) => held.has(key),
            removePatch: (key: string) => held.delete(key),
            setPatchStyles: () => {},
        } as unknown as HexGlRenderer;
        const tier = decodeHexTierBin(file('/data/hex-map-v2-r3.bin'));
        const levels = new HexLevels();
        levels.reset(gl, tier, getMapProjection('equal-earth'));
        const styles = { version: 1, base: new Uint8Array(tier.cells.length), detail: () => undefined };
        const lat = (50 * Math.PI) / 180;
        const lon = (10 * Math.PI) / 180;
        let radius = 4 / hexSpacingRad(4);
        let frame = 0;

        /** Zooms to `target` at `rate` a frame, then rests there. */
        const zoom = async (target: number, rate: number, frames: number) => {
            const seen = new Set<ShownRes>();
            /** Frames that drew a coarser patch under a finer one it covers. */
            let overlaps = 0;
            /** Whether the last frame did. */
            let overlapping = false;
            let settled = false;
            for (let i = 0; i < frames; i++, frame++) {
                await new Promise((done) => setImmediate(done));
                // Slow enough that the margin is still unbuilt once a level has faded in.
                if (frame % 3 === 0) SlowWorker.last?.build();
                radius = rate > 1 ? Math.min(radius * rate, target) : Math.max(radius * rate, target);
                const view: GlobeView = {
                    width: 1440, height: 800, dpr: 1, radius, progress: 1, flatW: 0, flatH: 0, flatX: 0, flatY: 0,
                    cosRot: Math.cos(lon), sinRot: Math.sin(lon), cosLat: Math.cos(lat), sinLat: -Math.sin(lat),
                };
                const { draws, fading } = levels.frame(view, 16, radius, styles);
                seen.add(levels.shownRes);
                settled = !fading && levels.shownRes === levels.requestedRes;
                if (fading) continue;
                const drawn = draws.filter((d) => d.key !== 'base').map((d) => d.key.split(':'));
                const finest = drawn.filter(([res]) => Number(res) === levels.shownRes).map(([, key]) => key);
                overlapping = drawn.some(([res, key]) => Number(res) < levels.shownRes
                    && finest.some((f) => cellToParent(f, getResolution(key)) === key));
                if (overlapping) overlaps++;
            }
            return { seen: [...seen], overlaps, overlapping, settled, queue: SlowWorker.last.queue.length };
        };

        const into = await zoom(10 / hexSpacingRad(7), 1.03, 1000);
        expect(into).toEqual({ seen: [3, 4, 5, 6, 7], overlaps: 0, overlapping: false, settled: true, queue: 0 });

        // On the way out a coarser patch stands in at the edges until the finer one is built, rather than a gap.
        const out = await zoom(10 / hexSpacingRad(5), 0.94, 1000);
        expect(out).toMatchObject({ seen: [7, 6, 5], overlapping: false, settled: true, queue: 0 });
        expect(out.overlaps).toBeGreaterThan(0);

        // Turned round mid-zoom, it still ends where it should.
        await zoom(10 / hexSpacingRad(7), 1.08, 12);
        const back = await zoom(4 / hexSpacingRad(4), 0.94, 1000);
        expect(back.settled).toBe(true);
        expect(levels.shownRes).toBe(3);

        // All the way in, it ends on the finest level there is; held at a size, it stops there.
        const finest = await zoom(10 / hexSpacingRad(FINEST_RES), 1.2, 1500);
        expect(finest).toMatchObject({ overlapping: false, settled: true, queue: 0 });
        expect(levels.shownRes).toBe(FINEST_RES);
        levels.setLock(9);
        expect((await zoom(10 / hexSpacingRad(FINEST_RES), 1.2, 300)).settled).toBe(true);
        expect(levels.shownRes).toBe(9);
        levels.dispose();
    }, 20_000);
});
