/// <reference lib="webworker" />
/**
 * Builds detail-level patches off the main thread. A level-5 patch takes tens
 * of milliseconds, and a view needs dozens, which on the main thread would
 * stall every frame while the map fills in.
 *
 * The page sends the whole list it wants, most needed first, every time the
 * view moves: the level it is due to show, then the one it is heading for. The
 * worker builds one patch at a time from the newest list, so patches that
 * scrolled off before their turn are never built.
 */
import { cellToBoundary } from 'h3-js';
import { getMapProjection, type MapProjectionId } from '@/lib/mapProjections';
import { addCoastTile, COAST_RES, coastTileMeets, type CoastTile } from './hexCoast';
import { buildPatch, loadDetailLevel, type DetailRes } from './hexDetail';

export interface PatchWant {
    type: 'want';
    projection: MapProjectionId;
    patches: [res: DetailRes, key: string][];
}

export interface PatchBuilt {
    type: 'built';
    res: DetailRes;
    projection: MapProjectionId;
    key: string;
    h3: string[];
    data: import('./hexMapData').HexPatchData;
}

export interface PatchFailed {
    type: 'failed';
    res: DetailRes;
}

/** Asks for a level to be loaded and cut into patches ahead of any `want`. */
export interface LevelPrepare {
    type: 'prepare';
    res: DetailRes;
}

/** Patches the page has dropped, which may be asked for again; or, with no keys, all of them. */
export interface PatchForget {
    type: 'forget';
    res?: DetailRes;
    projection?: MapProjectionId;
    keys?: string[];
}

/** Coverage keys for patch requests. Levels 7 and finer report level 6’s resolution-2 source patches. */
export interface LevelReady {
    type: 'level';
    res: DetailRes;
    keys: string[];
}

/** A map tile's water. Patches already built under it are built again, and sent if it changed them. */
export interface PatchCoast {
    type: 'coast';
    key: string;
    tile: CoastTile;
}

const scope = self as unknown as DedicatedWorkerGlobalScope;
let wanted: PatchWant | null = null;
let running = false;
/**
 * Patches already sent, with how many cells and borders each had. The page
 * asks again for everything it has not had back, which includes the one being
 * built as the list arrives; without this that one would be built twice.
 */
const built = new Map<string, string>();
/** Sent patches to build again now their coast is known, once nothing new is wanted. The newest are last, and go first. */
let stale: string[] = [];
const idOf = (res: DetailRes, projection: string, key: string) => `${res}|${projection}|${key}`;

async function run() {
    if (running) return;
    running = true;
    try {
        let sliceStart = performance.now();
        while (wanted?.patches.length || stale.length > 0) {
            // Yield only periodically so a visible batch finishes together without timer lag.
            if (performance.now() - sliceStart >= 24) {
                await new Promise((resolve) => setTimeout(resolve, 0));
                sliceStart = performance.now();
                // The list may have emptied meanwhile.
                continue;
            }
            const next = wanted?.patches.shift();
            const id = next ? idOf(next[0], wanted!.projection, next[1]) : stale.pop()!;
            // Either new, or to be built again and not dropped since.
            if (built.has(id) === !!next) continue;
            const [resText, projection, key] = id.split('|') as [string, MapProjectionId, string];
            const res = Number(resText) as DetailRes;
            let level;
            try {
                level = await loadDetailLevel(res);
            } catch {
                scope.postMessage({ type: 'failed', res } satisfies PatchFailed);
                wanted = null;
                break;
            }
            const patch = buildPatch(level, key, getMapProjection(projection));
            const { data } = patch;
            const size = `${data.count}|${data.borderCount}`;
            if (built.get(id) === size) continue;
            built.set(id, size);
            const message: PatchBuilt = { type: 'built', res, projection, key, h3: patch.h3, data };
            scope.postMessage(message, [
                data.centre3.buffer,
                data.centre2.buffer,
                data.cornerStart.buffer,
                data.corner3.buffer,
                data.corner2.buffer,
                data.hide.buffer,
                data.border3.buffer,
                data.border2.buffer,
                data.borderHide.buffer,
                data.borderCountries.buffer,
            ]);
        }
    } finally {
        running = false;
    }
}

scope.onmessage = (event: MessageEvent<PatchWant | LevelPrepare | PatchForget | PatchCoast>) => {
    const message = event.data;
    if (message?.type === 'coast') {
        addCoastTile(message.key, message.tile);
        stale = [...new Set([...stale, ...[...built.keys()].filter((id) => {
            const [res, , key] = id.split('|');
            return Number(res) >= COAST_RES && coastTileMeets(message.key, cellToBoundary(key));
        })])];
        void run();
        return;
    }
    if (message?.type === 'forget') {
        if (!message.keys) built.clear();
        else for (const key of message.keys) built.delete(idOf(message.res!, message.projection!, key));
        return;
    }
    if (message?.type === 'prepare') {
        loadDetailLevel(message.res)
            .then((level) => scope.postMessage({ type: 'level', res: message.res, keys: [...level.patches.keys()] } satisfies LevelReady))
            .catch(() => scope.postMessage({ type: 'failed', res: message.res } satisfies PatchFailed));
        return;
    }
    if (message?.type !== 'want') return;
    wanted = { ...message, patches: message.patches.filter(([res, key]) => !built.has(idOf(res, message.projection, key))) };
    void run();
};
