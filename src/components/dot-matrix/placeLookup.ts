import type { PlaceRequest, PlaceResult } from './hexRegionWorker';

/** A worker that failed is replaced after this long: one bad load must not cost the rest of the visit. */
export const WORKER_RETRY_MS = 3000;

interface Asked {
    request: PlaceRequest;
    /** Called with the name found, or null for none. */
    onLabel: (label: string | null) => void;
    /** Called when there is no worker to ask. */
    onNoWorker: () => void;
}

/** Asks `hexRegionWorker` for the name of one hex at a time, the last one asked for. */
export class PlaceLookup {
    /** Undefined until needed, null while there is none to use. */
    private worker: Worker | null | undefined;
    private asked: Asked | null = null;
    /** Whether the hex asked for may still be asked for again by itself, which happens once. */
    private mayRepeat = false;
    private retry?: ReturnType<typeof setTimeout>;

    ask(request: PlaceRequest, onLabel: Asked['onLabel'], onNoWorker: Asked['onNoWorker']) {
        this.asked = { request, onLabel, onNoWorker };
        this.mayRepeat = true;
        this.send(this.asked);
    }

    cancel() {
        this.asked = null;
        this.worker?.postMessage(null);
    }

    dispose() {
        clearTimeout(this.retry);
        this.worker?.terminate();
        this.worker = undefined;
        this.asked = null;
    }

    private send(asked: Asked) {
        if (this.worker === undefined) this.worker = this.start();
        if (this.worker) this.worker.postMessage(asked.request);
        else asked.onNoWorker();
    }

    private start(): Worker | null {
        let worker: Worker;
        try {
            worker = new Worker(new URL('./hexRegionWorker.ts', import.meta.url), { type: 'module' });
        } catch {
            return null;
        }
        worker.onmessage = ({ data }: MessageEvent<PlaceResult>) => {
            const { asked } = this;
            if (data.cell === asked?.request.cell && data.country === asked.request.country) asked.onLabel(data.label);
        };
        worker.onerror = () => {
            worker.terminate();
            this.worker = null;
            this.asked?.onLabel(null);
            this.asked?.onNoWorker();
            clearTimeout(this.retry);
            this.retry = setTimeout(() => {
                this.worker = undefined;
                if (!this.asked || !this.mayRepeat) return;
                this.mayRepeat = false;
                this.send(this.asked);
            }, WORKER_RETRY_MS);
        };
        return worker;
    }
}
