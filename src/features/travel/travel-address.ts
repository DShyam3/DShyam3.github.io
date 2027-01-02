import type { NavigateFunction } from 'react-router-dom';
import { putInAddress } from '@/hooks/useChoice';
import { cityIdentity, type CityIdentity, type TravelItinerary, type TravelJournal } from './journal-types';

/** What a press changes in the address. Null takes a part out. */
export type Changes = Record<string, string | null>;
const CLOSED: Changes = { city: null, item: null };
const open = (params: URLSearchParams) => params.has('city') || params.has('item');

interface Entry { key?: string; usr?: { travelOver?: boolean } & Record<string, unknown> }
const entry = () => (window.history.state ?? {}) as Entry;
/** The history entry on screen. The first has no key of its own. */
export const entryKey = () => entry().key ?? 'default';

/**
 * Travel's history: a city or booking opened over a page is one Back step, whatever is opened after it, and
 * closing it goes back that step. One reached by a link has no page beneath, so it is closed in place.
 */
export function travelHistory(navigate: NavigateFunction) {
  // The entry being left: going back takes a moment, and a second close would leave the page beneath too.
  let leaving: string | null = null;

  /** `step` gives the change a Back step, unless a city or booking is open: its own step is used again. */
  function go(changes: Changes, step: boolean) {
    const params = new URLSearchParams(window.location.search);
    const wasOpen = open(params);
    for (const key of Object.keys(CLOSED)) params.delete(key);
    const beneath = params.toString();
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) params.delete(key);
      else params.set(key, value);
    }
    const next = params.toString();
    const { travelOver, ...kept } = entry().usr ?? {};
    if (wasOpen && travelOver && next === beneath) {
      if (leaving === entryKey()) return;
      leaving = entryKey();
      navigate(-1);
      return;
    }
    if (`?${next}` === (window.location.search || '?')) return;
    const replace = wasOpen || !step;
    navigate({ search: next }, { replace, state: open(params) && (travelOver || !replace) ? { ...kept, travelOver: true } : kept });
  }

  return {
    go,
    /** After what closed it has run: a search result closes the city first and then goes to its own address. */
    close() {
      const at = entryKey();
      queueMicrotask(() => { if (entryKey() === at && open(new URLSearchParams(window.location.search))) go(CLOSED, false); });
    },
    /** The address moved, so what was being left has been. */
    arrived() { leaving = null; },
  };
}

interface Loaded {
  journal: TravelJournal;
  /** Read since the page opened, for a reader who is known. Rows kept from before may lack what a new link names. */
  journalRead: boolean;
  cities: CityIdentity[];
  citiesRead: boolean;
  /** Every town of the address's country, which only the owner can open unvisited; null until they are in. */
  towns: { country_code: string; city_name: string; lat: number; lon: number }[] | null;
}

/**
 * The city or booking an address names, out of the rows this reader was given. `missing` while it
 * is not among them, and `gone` once those are freshly read: deleted, misspelt or someone else's, all alike.
 */
export function namedInAddress(search: string, { journal, journalRead, cities, citiesRead, towns }: Loaded):
{ city: CityIdentity | null; item: TravelItinerary | null; missing: boolean; gone: boolean } {
  const params = new URLSearchParams(search);
  const cityKey = params.get('city'), itemId = params.get('item');
  if (cityKey !== null) {
    const city = cities.find(row => row.city_key === cityKey) ?? towns?.map(cityIdentity).find(row => row.city_key === cityKey) ?? null;
    return { city, item: null, missing: !city, gone: !city && journalRead && citiesRead && towns !== null };
  }
  const item = itemId === null ? null : journal.itinerary.find(row => row.id === itemId) ?? null;
  const missing = itemId !== null && !item;
  return { city: null, item, missing, gone: missing && journalRead };
}

/** Signing out leaves nothing of the owner's in the address. */
export const forgetOwner = (navigate: NavigateFunction) => putInAddress(navigate, { ...CLOSED, trip: null, plan: null });
