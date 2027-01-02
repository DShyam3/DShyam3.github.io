import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NavigateFunction } from 'react-router-dom';
import { EMPTY_JOURNAL, type CityIdentity, type TravelItinerary, type TravelJournal } from './journal-types';
import { forgetOwner, namedInAddress, travelHistory } from './travel-address';

/** As much of a browser's history as React Router uses, with Back a moment late, as it is in one. */
function browser(search: string, before?: { search: string; state: unknown }[]) {
  let made = 0;
  let entries: { search: string; state: unknown }[] = before ?? [{ search, state: null }];
  let at = entries.length - 1;
  vi.stubGlobal('window', {
    location: { get search() { return entries[at].search; } },
    history: { get state() { return entries[at].state; } },
  });
  const travel: ReturnType<typeof travelHistory> = travelHistory(((to: number | { search: string }, options?: { replace?: boolean; state?: unknown }) => {
    if (typeof to === 'number') { setTimeout(() => move(to)); return; }
    const entry = { search: to.search && `?${to.search}`, state: { key: `k${++made}`, usr: options?.state } };
    if (options?.replace) entries[at] = entry;
    else { entries = [...entries.slice(0, at + 1), entry]; at++; }
    travel.arrived();
  }) as NavigateFunction);
  const move = (by: number) => { at = Math.max(0, Math.min(entries.length - 1, at + by)); travel.arrived(); };
  return { ...travel, move, get search() { return entries[at].search; }, get steps() { return at; }, get total() { return entries.length; }, get entries() { return entries; } };
}
const settled = async () => { await vi.runAllTimersAsync(); };

beforeEach(() => vi.useFakeTimers());
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('Back, Forward and closing', () => {
  it('opens a city as one step, which closing goes back', async () => {
    const page = browser('?country=XA');
    page.go({ city: 'XA:1,2' }, true);
    expect(page.search).toBe('?country=XA&city=XA%3A1%2C2');
    page.close();
    await settled();
    expect([page.search, page.steps]).toEqual(['?country=XA', 0]);
    page.move(1);
    expect(page.search).toBe('?country=XA&city=XA%3A1%2C2');
    page.close();
    await settled();
    expect([page.search, page.steps]).toEqual(['?country=XA', 0]);
  });

  it('uses that one step again for whatever is opened from it', async () => {
    const page = browser('?view=wrapped');
    page.go({ item: 'i1' }, true);
    page.go({ city: 'XA:1,2' }, true);
    expect([page.search, page.total]).toEqual(['?view=wrapped&city=XA%3A1%2C2', 2]);
    page.go({ view: 'trips', trip: 't1' }, true);
    expect([page.search, page.total]).toEqual(['?view=trips&trip=t1', 2]);
    page.go({ item: 'i1' }, true);
    expect(page.total).toBe(3);
    // The trip it is over is beneath it: going there is closing it.
    page.go({ view: 'trips', trip: 't1' }, true);
    await settled();
    expect([page.search, page.steps]).toEqual(['?view=trips&trip=t1', 1]);
    page.move(-1);
    expect(page.search).toBe('?view=wrapped');
  });

  it('goes back once however often it is closed', async () => {
    const page = browser('?view=passport');
    page.go({ view: 'trips', trip: 't1' }, true);
    page.go({ item: 'i1' }, true);
    page.close();
    page.close();
    await Promise.resolve();
    page.close();
    await settled();
    expect(page.search).toBe('?view=trips&trip=t1');
  });

  it('goes back from one kept by a reload, as the page is still beneath it', async () => {
    const before = browser('?country=XA');
    before.go({ city: 'XA:1,2' }, true);
    const page = browser('', before.entries);
    page.close();
    await settled();
    expect([page.search, page.steps]).toEqual(['?country=XA', 0]);
  });

  it('closes one reached by a link without leaving the page', async () => {
    const page = browser('?view=trips&trip=t1&item=i1');
    page.close();
    await settled();
    expect([page.search, page.total]).toEqual(['?view=trips&trip=t1', 1]);
  });

  it('leaves the page a search result went to alone', async () => {
    const page = browser('');
    page.go({ city: 'XA:1,2' }, true);
    page.close();
    page.go({ city: 'XB:3,4' }, true);
    await settled();
    expect(page.search).toBe('?city=XB%3A3%2C4');
  });

  it('gives no step to a country picked on the map, nor to one already open', () => {
    const page = browser('');
    page.go({ country: 'XA' }, false);
    page.go({ country: 'XA' }, true);
    expect([page.search, page.total]).toEqual(['?country=XA', 1]);
  });
});

const row = { owner_id: 'o', created_at: '', updated_at: '', is_public: true };
const city: CityIdentity = { country_code: 'XA', city_key: 'XA:1.0000,2.0000', city_name: 'Sampleton' };
const item = { ...row, id: 'i1', title: 'AAA to BBB' } as TravelItinerary;
const mine: TravelJournal = { ...EMPTY_JOURNAL, itinerary: [item] };
const loaded = { journal: mine, journalRead: true, cities: [city], citiesRead: true, towns: [] };
const at = (params: Record<string, string>) => `?${new URLSearchParams(params)}`;

describe('what an address names', () => {
  it('finds a city and a booking', () => {
    expect(namedInAddress(at({ city: city.city_key }), loaded)).toEqual({ city, item: null, missing: false, gone: false });
    expect(namedInAddress(at({ view: 'trips', item: 'i1' }), loaded)).toEqual({ city: null, item, missing: false, gone: false });
    expect(namedInAddress(at({ country: 'XA' }), loaded)).toEqual({ city: null, item: null, missing: false, gone: false });
  });

  it('waits for rows read since the page opened, as older ones may lack what a new link names', () => {
    const search = at({ item: 'i9' });
    expect(namedInAddress(search, { ...loaded, journalRead: false })).toEqual({ city: null, item: null, missing: true, gone: false });
    const town = at({ city: 'XA:5.0000,6.0000' });
    expect(namedInAddress(town, { ...loaded, citiesRead: false }).gone).toBe(false);
    expect(namedInAddress(town, { ...loaded, towns: null }).gone).toBe(false);
  });

  it('opens a town not visited yet for the owner', () => {
    const towns = [{ country_code: 'XA', city_name: 'Newtown', lat: 5, lon: 6 }];
    expect(namedInAddress(at({ city: 'XA:5.0000,6.0000' }), { ...loaded, towns }).city?.city_name).toBe('Newtown');
  });

  it('tells a visitor the same of a private record as of one that never was', () => {
    const visitor = { ...loaded, journal: { ...EMPTY_JOURNAL }, cities: [] };
    const nothing = { city: null, item: null, missing: true, gone: true };
    expect(namedInAddress(at({ item: 'i1' }), visitor)).toEqual(nothing);
    expect(namedInAddress(at({ item: 'never' }), visitor)).toEqual(nothing);
    expect(namedInAddress(at({ city: city.city_key }), visitor)).toEqual(nothing);
    expect(namedInAddress(at({ city: '' }), visitor)).toEqual(nothing);
  });
});

it('forgets what the owner had open on signing out', () => {
  vi.stubGlobal('window', { location: { search: '?view=trips&trip=t1&item=i1&plan=t2&city=XA%3A1%2C2' }, history: { state: null } });
  const navigate = vi.fn();
  forgetOwner(navigate);
  expect(navigate).toHaveBeenCalledWith({ search: 'view=trips' }, { replace: true, state: undefined });
});
