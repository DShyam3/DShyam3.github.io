import type { TravelItinerary, TravelTransportKind, TravelTrip } from './journal-types';
import { filterTransportItems, isTransportKind, resolveLeg, type AirportCoordsMap } from './travel-routes';

/** A page's own units, the size of a page on a phone. */
export const PAGE = { width: 360, height: 540 } as const;
export const PER_PAGE = 6;

export const SHAPES = ['block', 'oval', 'badge', 'cut'] as const;
export const TONES = ['chart-1', 'blue-ink', 'brass-ink', 'chart-5', 'positive'] as const;

export interface Sticker {
  item: TravelItinerary;
  kind: TravelTransportKind;
  shape: (typeof SHAPES)[number];
  tone: (typeof TONES)[number];
  /** Where its middle sits on the page, and its lean in degrees. */
  x: number;
  y: number;
  tilt: number;
  /** An airport's code, or the name of a place in one line or two. */
  place: string[];
  from: string | null;
  date: string | null;
  service: string | null;
  /** The two or three letters an airline's flight numbers start with. */
  airline: string | null;
  country: string | null;
}

export interface PassportPage {
  year: string | null;
  stickers: Sticker[];
}

const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** FNV-1a. The same journey always gives the same number, so its sticker never changes its looks. */
export function seedOf(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return hash >>> 0;
}

/** A part of the seed as a number from -1 to 1. */
const spread = (seed: number, part: number) => (Math.imul(seed ^ (part * 0x9e3779b1), 0x85ebca6b) >>> 0) / 0xffffffff * 2 - 1;

const clip = (text: string, most: number) => (text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text);

/** A long name breaks at the space nearest its middle. */
export function inLines(name: string): string[] {
  if (name.length <= 9) return [name];
  const spaces = [...name].flatMap((letter, i) => (letter === ' ' ? [i] : []));
  if (!spaces.length) return [clip(name, 14)];
  const cut = spaces.reduce((best, i) => (Math.abs(i - name.length / 2) < Math.abs(best - name.length / 2) ? i : best));
  return [name.slice(0, cut), name.slice(cut + 1)].map(line => clip(line, 14));
}

function stickerOf(item: TravelItinerary, kind: TravelTransportKind, slot: number, airports: AirportCoordsMap | null): Sticker {
  const seed = seedOf([kind, item.start_date, item.origin, item.destination, item.service_number].join('|'));
  const leg = resolveLeg(item, airports);
  const place = item.destination?.trim() || item.origin?.trim() || item.title.trim();
  const service = item.service_number?.trim() || null;
  return {
    item,
    kind,
    shape: SHAPES[seed % SHAPES.length]!,
    tone: TONES[(seed >>> 8) % TONES.length]!,
    x: PAGE.width * (slot % 2 ? 0.74 : 0.27) + spread(seed, 1) * 10,
    y: 120 + Math.floor(slot / 2) * 152 + (slot % 2 ? 18 : 0) + spread(seed, 2) * 14,
    tilt: spread(seed, 3) * 11,
    place: inLines(place),
    from: item.origin?.trim() ? clip(item.origin.trim(), 14) : null,
    date: item.start_date && !Number.isNaN(Date.parse(item.start_date)) ? DAY.format(new Date(item.start_date)) : null,
    service: service && clip(service, 10),
    airline: kind === 'flight' ? /^([A-Z]{2,3}|[A-Z]\d|\d[A-Z])\s?\d/i.exec(service ?? '')?.[1]?.toUpperCase() ?? null : null,
    country: leg?.destination.country ?? null,
  };
}

/** The journeys a visitor does not see: their own switch is off, or they sit in a trip that is private. */
export function privateIds(items: TravelItinerary[], trips: TravelTrip[]): string[] {
  const publicTrips = new Set(trips.filter(trip => trip.is_public).map(trip => trip.id));
  return items.filter(item => !item.is_public || (item.trip_id !== null && !publicTrips.has(item.trip_id))).map(item => item.id);
}

/** Every journey taken, oldest first, six to a page, each year on a page of its own. Undated ones come first. */
export function passportPages(itinerary: TravelItinerary[], airports: AirportCoordsMap | null): PassportPage[] {
  const taken = filterTransportItems(itinerary).sort((a, b) =>
    (a.start_date ?? '').localeCompare(b.start_date ?? '') || (a.start_time ?? '').localeCompare(b.start_time ?? '') || a.id.localeCompare(b.id));
  const pages: PassportPage[] = [];
  for (const item of taken) {
    if (!isTransportKind(item.kind)) continue;
    const year = item.start_date?.slice(0, 4) ?? null;
    let page = pages[pages.length - 1];
    if (!page || page.year !== year || page.stickers.length === PER_PAGE) pages.push(page = { year, stickers: [] });
    page.stickers.push(stickerOf(item, item.kind, page.stickers.length, airports));
  }
  return pages;
}
