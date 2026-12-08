import { useEffect, useState } from 'react';
import type { TravelItineraryKind } from './journal-types';
import type { AirportCoordsMap } from './travel-routes';

export interface WorldPort {
  id: string;
  name: string;
  lat: number;
  lon: number;
  rank: number;
}

export interface WorldHubPoint {
  id: string;
  kind: 'airport' | 'port';
  name: string;
  code?: string;
  lat: number;
  lon: number;
}

export interface StopSearchResult {
  id: string;
  /** Value saved into `origin` / `destination` (IATA code for flights, clean place name otherwise). */
  value: string;
  label: string;
  subtitle?: string;
  lat: number;
  lon: number;
  source: 'airport' | 'port' | 'osm';
}

/** Unpacks Natural Earth 10m ports: `name|lat|lon|scalerank` per line. */
export function parseWorldPorts(packed: string): WorldPort[] {
  if (!packed) return [];
  const ports: WorldPort[] = [];
  for (const line of packed.split('\n')) {
    if (!line) continue;
    const parts = line.split('|');
    if (parts.length < 3) continue;
    const name = parts[0].trim();
    const lat = Number(parts[1]);
    const lon = Number(parts[2]);
    const rank = parts[3] ? Number(parts[3]) : 8;
    if (name && Number.isFinite(lat) && Number.isFinite(lon)) {
      ports.push({
        id: `port:${name.toLowerCase()}:${lat.toFixed(2)},${lon.toFixed(2)}`,
        name,
        lat,
        lon,
        rank: Number.isFinite(rank) ? rank : 8,
      });
    }
  }
  return ports;
}

let cachedPorts: WorldPort[] | null = null;
let pendingPorts: Promise<WorldPort[]> | null = null;

/** Lazy-loaded ~15 KB gzipped chunk; fetched only when Ports layer or ferry search is used. */
export function loadWorldPorts(): Promise<WorldPort[]> {
  if (cachedPorts) return Promise.resolve(cachedPorts);
  pendingPorts ??= import('./world-ports.data')
    .then(mod => (cachedPorts = parseWorldPorts(mod.WORLD_PORTS_PACKED)))
    .catch(err => {
      pendingPorts = null;
      throw err;
    });
  return pendingPorts;
}

export function useWorldPorts(enabled: boolean): WorldPort[] | null {
  const [ports, setPorts] = useState<WorldPort[] | null>(cachedPorts);
  useEffect(() => {
    if (!enabled || ports) return;
    let live = true;
    loadWorldPorts()
      .then(list => { if (live) setPorts(list); })
      .catch(() => undefined);
    return () => { live = false; };
  }, [enabled, ports]);
  return ports;
}

/** Instant local search over the 9,875-airport table (exact IATA, code prefix, then city). */
export function searchLocalAirports(query: string, airports: AirportCoordsMap | null, limit = 8): StopSearchResult[] {
  const q = query.trim();
  if (!airports || !q) return [];
  const upper = q.toUpperCase();
  const lower = q.toLowerCase();
  const scored: { score: number; result: StopSearchResult }[] = [];

  for (const ap of airports.values()) {
    let score = 0;
    if (ap.code === upper) score = 100;
    else if (ap.code.startsWith(upper)) score = 70;
    else if (ap.city.toLowerCase().startsWith(lower)) score = 50;
    else if (ap.city.toLowerCase().includes(lower)) score = 30;
    else continue;

    scored.push({
      score,
      result: {
        id: `ap:${ap.code}`,
        value: ap.code,
        label: ap.city ? `${ap.code} · ${ap.city}` : ap.code,
        subtitle: ap.country,
        lat: ap.lat,
        lon: ap.lon,
        source: 'airport',
      },
    });
  }

  scored.sort((a, b) => b.score - a.score || a.result.value.localeCompare(b.result.value));
  return scored.slice(0, limit).map(s => s.result);
}

/** Instant local search over the 1,073 Natural Earth world ports. */
export function searchLocalPorts(query: string, ports: WorldPort[] | null, limit = 6): StopSearchResult[] {
  const q = query.trim().toLowerCase();
  if (!ports || !q) return [];
  const scored: { score: number; result: StopSearchResult }[] = [];

  for (const p of ports) {
    const lower = p.name.toLowerCase();
    let score = 0;
    if (lower === q) score = 100;
    else if (lower.startsWith(q)) score = 70 - p.rank;
    else if (lower.includes(q)) score = 40 - p.rank;
    else continue;

    scored.push({
      score,
      result: {
        id: p.id,
        value: p.name,
        label: p.name,
        subtitle: 'Port / Ferry hub',
        lat: p.lat,
        lon: p.lon,
        source: 'port',
      },
    });
  }

  scored.sort((a, b) => b.score - a.score || a.result.label.localeCompare(b.result.label));
  return scored.slice(0, limit).map(s => s.result);
}

interface NominatimItem {
  place_id: number;
  lat: string;
  lon: string;
  name?: string;
  display_name?: string;
  type?: string;
  address?: {
    city?: string;
    town?: string;
    village?: string;
    country?: string;
  };
}

/** Live OpenStreetMap Nominatim search for stations, ports, bus stops and places. */
export async function searchNominatimStops(
  query: string,
  kind: TravelItineraryKind,
  signal?: AbortSignal,
): Promise<StopSearchResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  // Bias short queries toward the selected transport mode unless the user already typed a qualifier.
  const lower = trimmed.toLowerCase();
  let q = trimmed;
  if (kind === 'train' && !/\b(station|rail|train|gare|bahnhof|stazione|estaci[oó]n)\b/.test(lower)) {
    q = `${trimmed} station`;
  } else if (kind === 'ferry' && !/\b(port|ferry|pier|harbour|harbor|terminal|cruise)\b/.test(lower)) {
    q = `${trimmed} port`;
  }

  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('q', q);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('addressdetails', '1');
  url.searchParams.set('limit', '6');

  const res = await fetch(url.toString(), {
    signal,
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) return [];
  const data = (await res.json()) as NominatimItem[];
  if (!Array.isArray(data)) return [];

  const results: StopSearchResult[] = [];
  for (const item of data) {
    const lat = Number(item.lat);
    const lon = Number(item.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const primary = (item.name || item.display_name?.split(',')[0] || '').trim();
    if (!primary) continue;
    const locality = item.address?.city || item.address?.town || item.address?.village || '';
    const country = item.address?.country || '';
    const subtitleParts = [locality && locality !== primary ? locality : '', country].filter(Boolean);
    const subtitle = subtitleParts.join(', ') || item.display_name?.split(',').slice(1, 3).join(',').trim();

    results.push({
      id: `osm:${item.place_id}`,
      value: primary,
      label: primary,
      subtitle: subtitle || undefined,
      lat: Math.round(lat * 10000) / 10000,
      lon: Math.round(lon * 10000) / 10000,
      source: 'osm',
    });
  }
  return results;
}
