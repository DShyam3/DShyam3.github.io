import { latLngToCell } from 'h3-js';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PlaceRequest } from './hexRegionWorker';

const found = vi.hoisted(() => ({ street: undefined as string | undefined, area: undefined as string | undefined, doors: [] as { name?: string; number?: string }[] }));
vi.mock('@mapbox/vector-tile', () => ({ VectorTile: class { layers = {}; } }));
vi.mock('./hexStreets', () => ({
    STREET_ZOOM: 14,
    tileKeys: (corners: [number, number][], zoom: number) => [`${zoom}/${corners[0]}/0`, `${zoom}/${corners[0]}/1`],
    streetsIn: (_: unknown, key: string) => [key],
    // Only named once both tiles are in.
    streetIn: (lines: string[]) => (lines.length === 2 ? found.street : undefined),
}));
vi.mock('./hexDoors', () => ({
    REACH_M: 60,
    doorsIn: () => found.doors,
    doorAt: (doors: { name?: string; number?: string }[], _lines: unknown, _cell: string, at: number[]) => doors[at[1] < -0.45 ? 0 : doors.length - 1]?.name ?? doors[0]?.number,
}));
vi.mock('./placeNames', () => ({ STREET_RES: 9, TOWN_KM: 2.5, placesIn: (_: unknown, key: string) => [key], placeAt: (around: string[]) => (around.length ? found.area : undefined) }));
const region = vi.hoisted(() => ({ label: 'Surrey, United Kingdom' as string | null, load: vi.fn() }));
vi.mock('./hexRegions', () => ({
    loadRegionLevel: region.load,
    regionOf: () => 'Surrey',
    hexPlaceLabel: () => region.label,
}));

const scope = { postMessage: vi.fn(), onmessage: undefined as unknown as (event: { data: PlaceRequest | null }) => Promise<void> };
const load = vi.fn();
const ask = (res: number, area?: string, lat = 51.2, more?: Partial<PlaceRequest>) =>
    scope.onmessage({ data: { cell: latLngToCell(lat, -0.45, res), country: 'United Kingdom', area, ...more } });
const labels = () => scope.postMessage.mock.calls.map(([result]) => result.label);

beforeEach(async () => {
    vi.resetModules();
    vi.useFakeTimers();
    vi.stubGlobal('self', scope);
    vi.stubGlobal('fetch', load);
    scope.postMessage.mockClear();
    load.mockReset().mockImplementation(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) }));
    region.label = 'Surrey, United Kingdom';
    region.load.mockReset().mockResolvedValue({});
    Object.assign(found, { street: 'Pond Lane', area: undefined, doors: [] });
    await import('./hexRegionWorker');
});
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

async function label(res: number, area?: string) {
    const done = ask(res, area);
    await vi.advanceTimersByTimeAsync(400);
    await done;
    return labels().at(-1);
}

it('puts the street before the area, and a region only where there is no area', async () => {
    expect(await label(10, 'Peaslake')).toBe('Pond Lane, Peaslake');
    expect(await label(10, 'Pond Lane')).toBe('Pond Lane, United Kingdom');
    expect(await label(10)).toBe('Pond Lane, Surrey');
    expect(await label(8)).toBe('Surrey, United Kingdom');
    found.street = undefined;
    expect(await label(10, 'Peaslake')).toBe('Peaslake, United Kingdom');
});

it('looks up the area itself where the page has none loaded', async () => {
    found.area = 'Peaslake';
    expect(await label(8)).toBe('Peaslake, United Kingdom');
    expect(await label(10)).toBe('Pond Lane, Peaslake');
    expect(await label(6)).toBe('Surrey, United Kingdom');
});

it('keeps the area when tiles fail, and leaves them alone for a while', async () => {
    load.mockRejectedValue(new Error('offline'));
    expect(await label(10, 'Peaslake')).toBe('Peaslake, United Kingdom');
    await label(10, 'Peaslake');
    expect(load).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(10_000);
    await label(10, 'Peaslake');
    expect(load).toHaveBeenCalledTimes(4);
});

it('fetches nothing for hexes the pointer only passes over', async () => {
    const passes = [51.2, 51.3, 51.4].map(lat => ask(10, 'Peaslake', lat));
    await vi.advanceTimersByTimeAsync(400);
    await Promise.all(passes);
    expect(load).toHaveBeenCalledTimes(2);
    expect(labels()).toEqual(['Pond Lane, Peaslake']);
});

it('names the door nearest the pointer, and follows it within the hex without another download', async () => {
    found.doors = [{ name: 'Village Hall' }, { name: 'Peaslake Stores' }];
    const door = async (lon: number, more?: Partial<PlaceRequest>) => {
        const done = ask(11, 'Peaslake', 51.2, { at: [51.2, lon], ...more });
        await vi.advanceTimersByTimeAsync(400);
        await done;
        return labels().at(-1);
    };
    expect(await door(-0.4501)).toBe('Village Hall, Peaslake');
    const fetched = load.mock.calls.length;
    expect(await door(-0.4499)).toBe('Peaslake Stores, Peaslake');
    expect(load).toHaveBeenCalledTimes(fetched);
});

it('answers with no name where it has none, so one from elsewhere in the hex does not stay', async () => {
    found.doors = [{ name: 'Village Hall' }, {}];
    const at = async (lon: number) => {
        const done = ask(11, undefined, 51.2, { at: [51.2, lon] });
        await vi.advanceTimersByTimeAsync(400);
        await done;
        return labels();
    };
    expect(await at(-0.4501)).toEqual(['Village Hall, Surrey']);
    region.label = null;
    expect((await at(-0.4499)).slice(1)).toEqual([null]);
    region.load.mockRejectedValue(new Error('offline'));
    expect((await at(-0.4499)).slice(2)).toEqual([null]);
});

it('leaves house numbers out in Japan, where they go by block', async () => {
    found.doors = [{ number: '12' }];
    for (const [country, name] of [['Japan', 'Shibuya, Japan'], ['France', '12, Shibuya']]) {
        const done = ask(11, 'Shibuya', 51.2, { at: [51.2, -0.45], country });
        await vi.advanceTimersByTimeAsync(400);
        await done;
        expect(labels().at(-1)).toBe(name);
    }
});

it('drops a lookup once the pointer is on something that needs none', async () => {
    const done = ask(10, 'Peaslake');
    await scope.onmessage({ data: null });
    await vi.advanceTimersByTimeAsync(400);
    await done;
    expect(load).not.toHaveBeenCalled();
    expect(labels()).toEqual([]);
});
