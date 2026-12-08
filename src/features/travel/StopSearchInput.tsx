import { useEffect, useRef, useState } from 'react';
import { MapPin, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { TravelItineraryKind } from './journal-types';
import { isTransportKind, useAirportCoords } from './travel-routes';
import {
  searchLocalAirports,
  searchLocalPorts,
  searchNominatimStops,
  useWorldPorts,
  type StopSearchResult,
} from './world-hubs';

interface Props {
  id: string;
  name: string;
  label: string;
  kind: TravelItineraryKind;
  value: string;
  lat: number | null;
  lon: number | null;
  onChange: (next: { value: string; lat: number | null; lon: number | null }) => void;
}

const PLACEHOLDERS: Partial<Record<TravelItineraryKind, string>> = {
  flight: 'IATA or city (e.g. LHR, Belgrade)',
  train: 'Station (e.g. St Pancras, Gare du Nord)',
  ferry: 'Port or terminal (e.g. Dover, Calais)',
  bus: 'Bus station or stop',
  drive: 'City or place',
};

/**
 * Transport stop input with instant local airport/port search and debounced
 * OpenStreetMap Nominatim search so any station, port, or bus stop pins onto
 * the map with exact coordinates.
 */
export function StopSearchInput({ id, name, label, kind, value, lat, lon, onChange }: Props) {
  const isTransport = isTransportKind(kind);
  const [open, setOpen] = useState(false);
  const [remoteResults, setRemoteResults] = useState<StopSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const airports = useAirportCoords(isTransport && kind === 'flight');
  const ports = useWorldPorts(isTransport && kind === 'ferry');

  const localResults = !isTransport || !value.trim()
    ? []
    : kind === 'flight'
      ? searchLocalAirports(value, airports, 8)
      : kind === 'ferry'
        ? searchLocalPorts(value, ports, 5)
        : [];

  // Debounced Nominatim lookup for non-flight transport legs (and ferries when searching specific piers).
  useEffect(() => {
    if (!open || !isTransport || kind === 'flight') {
      setRemoteResults([]);
      setLoading(false);
      return;
    }
    const trimmed = value.trim();
    if (trimmed.length < 2) {
      setRemoteResults([]);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      searchNominatimStops(trimmed, kind, controller.signal)
        .then(items => {
          if (!controller.signal.aborted) setRemoteResults(items);
        })
        .catch(() => {
          if (!controller.signal.aborted) setRemoteResults([]);
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 350);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, isTransport, kind, value]);

  // Merge local + remote results, deduplicating by lowercased label + rounded coord.
  const combined: StopSearchResult[] = [];
  const seen = new Set<string>();
  for (const item of [...localResults, ...remoteResults]) {
    const key = `${item.label.toLowerCase()}:${item.lat.toFixed(2)},${item.lon.toFixed(2)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    combined.push(item);
    if (combined.length >= 8) break;
  }

  const pinned = typeof lat === 'number' && typeof lon === 'number';
  const showDropdown = open && isTransport && (combined.length > 0 || loading);

  return (
    <div
      ref={containerRef}
      className="relative space-y-2"
      onBlur={event => {
        if (!containerRef.current?.contains(event.relatedTarget as Node | null)) {
          setOpen(false);
        }
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id}>{label}</Label>
        {pinned && (
          <span
            className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0 text-[10px] font-mono text-emerald-700 dark:text-emerald-300"
            title={`${lat.toFixed(4)}, ${lon.toFixed(4)}`}
          >
            <MapPin className="h-3 w-3" aria-hidden="true" />
            <span>Pinned</span>
            <button
              type="button"
              aria-label={`Clear pinned coordinates for ${label}`}
              onClick={() => onChange({ value, lat: null, lon: null })}
              className="ml-1 inline-flex items-center justify-center rounded-full hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        )}
      </div>
      <Input
        id={id}
        name={name}
        maxLength={200}
        autoComplete="off"
        placeholder={PLACEHOLDERS[kind] ?? ''}
        value={value}
        onFocus={() => { if (isTransport) setOpen(true); }}
        onChange={event => {
          const next = event.target.value;
          onChange({ value: next, lat: null, lon: null });
          if (isTransport) setOpen(true);
        }}
        onKeyDown={event => {
          if (event.key === 'Escape') setOpen(false);
        }}
      />
      {showDropdown && (
        <div
          role="listbox"
          aria-label={`${label} suggestions`}
          className="absolute left-0 right-0 top-full z-50 mt-1 max-h-56 overflow-y-auto rounded-xl border border-border bg-popover p-1 shadow-lg"
        >
          {combined.map(item => (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={false}
              onMouseDown={event => event.preventDefault()}
              onClick={() => {
                onChange({ value: item.value, lat: item.lat, lon: item.lon });
                setOpen(false);
              }}
              className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2 text-left text-xs transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none [@media(pointer:coarse)]:min-h-11"
            >
              <span className="min-w-0 truncate font-medium text-foreground">{item.label}</span>
              {item.subtitle && (
                <span className="shrink-0 truncate max-w-[45%] text-[11px] text-muted-foreground">
                  {item.subtitle}
                </span>
              )}
            </button>
          ))}
          {loading && (
            <p className="px-2 py-2 text-[11px] text-muted-foreground">
              Searching OpenStreetMap…
            </p>
          )}
        </div>
      )}
    </div>
  );
}
