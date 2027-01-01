import { safeHref } from '@/lib/safe-url';
import { compareItineraryStart } from './journal-summary';
import type { TravelItinerary } from './journal-types';

export const categories = { place: 'Place', food: 'Food & drink', sight: 'Sight', stay: 'Stay', guide: 'Guide' };
export type Location = { lat: number; lon: number };
export type SpotDraft = {
  name: string;
  city: string;
  category: string;
  link_url: string | null;
  lat: number | null;
  lon: number | null;
  trip_id: string | null;
  planned_date: string | null;
  visited: boolean;
};

export function coordinatePair(value: string): Location | null {
  const pair = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(value);
  if (!pair) return null;
  const lat = Number(pair[1]);
  const lon = Number(pair[2]);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

export function mapLink(value: string) {
  const href = safeHref(value);
  if (!href || !href.startsWith('https://') || href.length > 2048) return null;
  const url = new URL(href);
  if (url.username || url.password || url.port) return null;
  const host = url.hostname;
  const apple = host === 'maps.apple.com';
  const google = host === 'maps.app.goo.gl' || host === 'maps.google.com' ||
    (['google.com', 'www.google.com', 'google.co.uk', 'www.google.co.uk', 'goo.gl'].includes(host) && /^\/maps(?:\/|$)/.test(url.pathname));
  if (!apple && !google) return null;
  const guide = url.pathname.includes('/maps/d/') || url.searchParams.has('mid') || url.pathname.includes('/guide');
  const q = url.searchParams.get('query') || url.searchParams.get('q') || '';
  const pair = /!3d(-?[\d.]+)!4d(-?[\d.]+)/.exec(url.pathname);
  // A map viewport (@lat,lon or a guide's ll) does not locate a venue.
  const point = guide ? null : coordinatePair(pair ? pair[1] + ',' + pair[2] :
    apple ? url.searchParams.get('coordinate') || url.searchParams.get('ll') || q : q);
  let name = url.searchParams.get('name') || (coordinatePair(q) ? '' : q);
  const slug = /\/maps\/place\/([^/]+)/.exec(url.pathname);
  if (!name && slug) {
    try { name = decodeURIComponent(slug[1].replace(/\+/g, ' ')); } catch { return null; }
  }
  return { href, point, guide, name };
}

export function spotKey(spot: Pick<SpotDraft, 'city' | 'name' | 'link_url'>) {
  return [spot.city, spot.name, spot.link_url ?? ''].map(text => text.trim().toLowerCase()).join('\n');
}

export function parsePlaces(notes: string, saved: SpotDraft[], defaultCity = '', category = 'place') {
  const seen = new Set(saved.map(spotKey));
  const rows: SpotDraft[] = [];
  const sources: string[] = [];
  let duplicates = 0;
  let skipped = 0;
  for (const line of notes.split(/\r?\n/)) {
    const text = line.replace(/^\s*(?:[-*•·]|\d+[.)])\s+/, '').trim();
    if (!text) continue;
    const url = /https?:\/\/\S+$/i.exec(text);
    const map = url && mapLink(url[0]);
    const title = (url ? text.slice(0, url.index) : text).replace(/:\s*$/, '').trim();
    const parts = title.split(/\s+[–—-]\s+/);
    const city = parts.length > 1 ? parts.shift()!.trim() : defaultCity.trim();
    const name = parts.join(' – ').trim() || map?.name || (map ? 'Saved map' : '');
    if (!name || name.length > 200 || city.length > 200 || (url && !map) || (!url && !city)) {
      skipped++;
      continue;
    }
    const row = { name, city, category: map?.guide ? 'guide' : category, lat: map?.point?.lat ?? null,
      lon: map?.point?.lon ?? null, link_url: map?.href ?? null, trip_id: null, planned_date: null, visited: false };
    const key = spotKey(row);
    if (seen.has(key)) { duplicates++; continue; }
    seen.add(key);
    rows.push(row);
    sources.push(text);
  }
  return { rows, sources, duplicates, skipped };
}

export function cityGuides<T extends SpotDraft>(spots: T[], filters: {
  city: string; category: string; visit: string; search: string;
}) {
  const cities = new Map<string, string>();
  const groups = new Map<string, T[]>();
  const search = filters.search.trim().toLowerCase();
  for (const spot of spots) {
    const city = spot.city.trim();
    const key = 'city:' + city.toLowerCase();
    if (!cities.has(key)) cities.set(key, city || 'No city assigned');
    if (filters.city && filters.city !== key) continue;
    if (filters.category && spot.category !== filters.category) continue;
    if (filters.visit && spot.visited !== (filters.visit === 'visited')) continue;
    const label = categories[spot.category as keyof typeof categories];
    if (search && ![city, spot.name, label].join(' ').toLowerCase().includes(search)) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(spot);
  }
  const options = [...cities].sort(([a], [b]) => Number(a === 'city:') - Number(b === 'city:') || a.localeCompare(b));
  const guides = options.flatMap(([key, title]) => {
    const rows = groups.get(key);
    if (!rows) return [];
    rows.sort((a, b) => Number(a.visited) - Number(b.visited) || a.name.localeCompare(b.name));
    return [{ key, title, rows }];
  });
  return { options, guides };
}

/** The one line each step of "Save a place" folds to, in step order. */
export function stepAnswers(draft: SpotDraft, coords: string, trip?: string, day?: string): [string, string, string] {
  const point = coordinatePair(coords);
  return [
    [draft.name.trim() || 'No name yet', draft.city.trim(), categories[draft.category as keyof typeof categories], draft.link_url && 'Link'].filter(Boolean).join(' · '),
    point ? `Pinned ${point.lat}, ${point.lon}` : coords.trim() ? 'Check the coordinates' : 'No pin, list only',
    [trip ?? 'No trip yet', day, draft.visited && 'Visited'].filter(Boolean).join(' · '),
  ];
}

export function planDays<T extends Pick<SpotDraft, 'planned_date'>>(spots: T[], items: TravelItinerary[]) {
  const days = new Map<string, { spots: T[]; items: TravelItinerary[] }>();
  function day(date: string | null) {
    const key = date ?? '';
    if (!days.has(key)) days.set(key, { spots: [], items: [] });
    return days.get(key)!;
  }
  for (const spot of spots) day(spot.planned_date).spots.push(spot);
  for (const item of [...items].sort(compareItineraryStart)) day(item.start_date).items.push(item);
  return [...days].sort(([a], [b]) => (a || 'z').localeCompare(b || 'z'));
}
