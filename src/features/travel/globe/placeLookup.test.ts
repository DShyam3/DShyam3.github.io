import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlaceLookup, WORKER_RETRY_MS } from './placeLookup';

class FakeWorker {
    static all: FakeWorker[] = [];
    sent: unknown[] = [];
    terminated = false;
    onmessage?: (event: { data: unknown }) => void;
    onerror?: () => void;
    constructor() { FakeWorker.all.push(this); }
    postMessage(message: unknown) { this.sent.push(message); }
    terminate() { this.terminated = true; }
}

const request = { cell: 'a', country: 'Denmark', area: 'Indre By' };

describe('PlaceLookup', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        FakeWorker.all = [];
        vi.stubGlobal('Worker', FakeWorker);
    });
    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('asks again for the same hex when the worker failed to load', () => {
        const onLabel = vi.fn();
        const onNoWorker = vi.fn();
        new PlaceLookup().ask(request, onLabel, onNoWorker);
        FakeWorker.all[0].onerror?.();
        expect(FakeWorker.all[0].terminated).toBe(true);
        expect(onNoWorker).toHaveBeenCalledOnce();

        vi.advanceTimersByTime(WORKER_RETRY_MS);
        expect(FakeWorker.all[1].sent).toEqual([request]);
        FakeWorker.all[1].onmessage?.({ data: { ...request, label: 'Laksegade, Gammelholm' } });
        expect(onLabel).toHaveBeenLastCalledWith('Laksegade, Gammelholm');
    });

    it('repeats a hex once, then starts a worker only when another is asked for', () => {
        const lookup = new PlaceLookup();
        lookup.ask(request, () => {}, () => {});
        FakeWorker.all[0].onerror?.();
        vi.advanceTimersByTime(WORKER_RETRY_MS);
        FakeWorker.all[1].onerror?.();
        vi.advanceTimersByTime(WORKER_RETRY_MS * 10);
        expect(FakeWorker.all).toHaveLength(2);

        const next = { ...request, cell: 'b' };
        lookup.ask(next, () => {}, () => {});
        expect(FakeWorker.all[2].sent).toEqual([next]);
    });

    it('asks for the hex tapped while there was no worker, not the one that failed', () => {
        const lookup = new PlaceLookup();
        lookup.ask(request, () => {}, () => {});
        FakeWorker.all[0].onerror?.();
        const onNoWorker = vi.fn();
        const next = { ...request, cell: 'b' };
        lookup.ask(next, () => {}, onNoWorker);
        expect(onNoWorker).toHaveBeenCalledOnce();
        vi.advanceTimersByTime(WORKER_RETRY_MS);
        expect(FakeWorker.all[1].sent).toEqual([next]);
    });

    it('drops an answer for a hex no longer asked for, and stops retrying once cancelled or disposed', () => {
        const lookup = new PlaceLookup();
        const onLabel = vi.fn();
        lookup.ask(request, onLabel, () => {});
        lookup.cancel();
        FakeWorker.all[0].onmessage?.({ data: { ...request, label: 'Late' } });
        expect(onLabel).not.toHaveBeenCalled();
        FakeWorker.all[0].onerror?.();
        vi.advanceTimersByTime(WORKER_RETRY_MS);
        expect(FakeWorker.all).toHaveLength(1);

        lookup.ask(request, onLabel, () => {});
        FakeWorker.all[1].onerror?.();
        lookup.dispose();
        vi.advanceTimersByTime(WORKER_RETRY_MS);
        expect(FakeWorker.all).toHaveLength(2);
    });
});
