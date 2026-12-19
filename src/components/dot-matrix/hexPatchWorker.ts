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
import { getMapProjection, type MapProjectionId } from '@/lib/mapProjections';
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

/** Coverage keys for patch requests. Levels 7 and 8 report level 6’s resolution-2 source patches. */
export interface LevelReady {
    type: 'level';
    res: DetailRes;
    keys: string[];
}

const scope = self as unknown as DedicatedWorkerGlobalScope;
let wanted: PatchWant | null = null;
let running = false;
/**
 * Patches already sent. The page asks again for everything it has not had
 * back, which includes the one being built as the list arrives; without this
 * that one would be built twice.
 */
const built = new Set<string>();
const idOf = (res: DetailRes, projection: string, key: string) => `${res}|${projection}|${key}`;

async function run() {
    if (running) return;
    running = true;
    try {
        let sliceStart = performance.now();
        while (wanted && wanted.patches.length > 0) {
            const { projection } = wanted;
            const [res, key] = wanted.patches.shift()!;
            if (built.has(idOf(res, projection, key))) continue;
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
            built.add(idOf(res, projection, key));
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
            // Yield only periodically so a visible batch finishes together without timer lag.
            if (performance.now() - sliceStart >= 24) {
                await new Promise((resolve) => setTimeout(resolve, 0));
                sliceStart = performance.now();
            }
        }
    } finally {
        running = false;
    }
}

scope.onmessage = (event: MessageEvent<PatchWant | LevelPrepare | PatchForget>) => {
    const message = event.data;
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
