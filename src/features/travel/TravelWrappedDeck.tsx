import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from '@/components/ui/icons';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { loadHexTier, type HexTierData } from '@/features/travel/globe/hexMapData';
import { circularMeanLon, unitToLatLonDeg, wrapDeltaLon } from './flight-route-projection';
import { countryName } from './journal-flights';
import { greatCirclePoints, isRecordedTrack, periodLabel, TRANSPORT_KINDS, TRANSPORT_LABELS, type GeoPoint } from './travel-routes';
import type { TravelWrappedSummary } from './travel-wrapped';
import type { TravelItinerary } from './journal-types';
import { OpenName } from './OpenName';

interface TravelWrappedDeckProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  summary: TravelWrappedSummary;
  onOpenCountry: (code: string) => void;
  onOpenItem: (item: TravelItinerary) => void;
}

function formatHours(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return m > 0 ? `${h.toLocaleString('en-GB')}h ${m}m` : `${h.toLocaleString('en-GB')}h`;
}

function PassportMap({ summary }: { summary: TravelWrappedSummary }) {
  const [tier, setTier] = useState<HexTierData | null>(null);
  useEffect(() => {
    let live = true;
    loadHexTier(3).then(data => { if (live) setTier(data); }).catch(() => {});
    return () => { live = false; };
  }, []);

  const { borders, routes, stops } = useMemo(() => {
    const meridian = circularMeanLon(summary.stops.map(({ stop }) => stop.lon));
    const longitude = (point: GeoPoint) => wrapDeltaLon(point.lon - meridian);
    let north = -90, south = 90, west = 180, east = -180;
    const paths = summary.routes.map(({ a, b, trackPoints }) => isRecordedTrack(trackPoints)
      ? trackPoints.map(([lat, lon]) => ({ lat, lon }))
      : greatCirclePoints(a, b));
    for (const path of paths) {
      for (const point of path) {
        north = Math.max(north, point.lat);
        south = Math.min(south, point.lat);
        west = Math.min(west, longitude(point));
        east = Math.max(east, longitude(point));
      }
    }
    const aspect = Math.max(0.35, Math.cos((north + south) * Math.PI / 360));
    const scale = Math.min(360 / Math.max(12, (east - west) * aspect), 164 / Math.max(7, north - south));
    const project = (point: GeoPoint) => ({
      x: Math.round(200 + (longitude(point) - (west + east) / 2) * scale * aspect),
      y: Math.round(102 + ((north + south) / 2 - point.lat) * scale),
    });
    const borders: string[] = [];
    for (const edge of tier?.borderSegments ?? []) {
      const a = project(unitToLatLonDeg(edge.p1));
      const b = project(unitToLatLonDeg(edge.p2));
      if (Math.abs(a.x - b.x) > 180 * scale * aspect || Math.max(a.x, b.x) < 0 || Math.min(a.x, b.x) > 400 ||
        Math.max(a.y, b.y) < 0 || Math.min(a.y, b.y) > 204) continue;
      borders.push(`M${a.x} ${a.y}L${b.x} ${b.y}`);
    }
    const routes = paths.map(path => path.map((point, i) => {
      const p = project(point);
      const cut = !i || Math.abs(longitude(point) - longitude(path[i - 1])) > 180;
      return `${cut ? 'M' : 'L'}${p.x} ${p.y}`;
    }).join('')).join('');
    return { borders: borders.join(''), routes, stops: summary.stops.map(({ stop }) => project(stop)) };
  }, [summary, tier]);

  return <svg viewBox="0 0 400 204" className="w-full bg-chart-1/5 text-chart-1" role="img"
    aria-label={`Route overview for ${summary.mappedLegs} mapped journeys across ${summary.uniqueStops} stops`}>
    <path d={borders} stroke="currentColor" strokeOpacity=".32" fill="none" />
    <path d={routes} stroke="currentColor" strokeWidth="1.5" fill="none" />
    {stops.map((p, i) => <circle key={summary.stops[i].stop.key} cx={p.x} cy={p.y} r="4" className="fill-background stroke-primary" strokeWidth="2" />)}
  </svg>;
}

function comparisonText(delta: number | null, year: number, unit = '') {
  if (delta === null) return null;
  if (delta === 0) return `Same as ${year}`;
  return `${Math.abs(delta).toLocaleString('en-GB')}${unit} ${delta > 0 ? 'more' : unit ? 'less' : 'fewer'} than in ${year}`;
}

export function TravelWrappedDeck({ open, onOpenChange, summary, onOpenCountry, onOpenItem }: TravelWrappedDeckProps) {
  const [index, setIndex] = useState(0);
  const { comparison, longestLeg, topRoutes: [route], topStops: [hub], topCarriers: [carrier], topVehicles: [vehicle] } = summary;
  const label = periodLabel(summary.period);
  const flights = summary.modeCounts.flight === summary.totalLegs;
  const stops = flights ? 'airports' : 'stops';
  const slides = [
    {
      title: flights ? 'Flights' : 'Journeys',
      value: summary.totalLegs.toLocaleString('en-GB'),
      detail: <ul className="flex flex-wrap gap-x-4 gap-y-2">
        {TRANSPORT_KINDS.map(kind => summary.modeCounts[kind] && <li key={kind}>{TRANSPORT_LABELS[kind]} · {summary.modeCounts[kind]}</li>)}
      </ul>,
    },
    {
      title: flights ? 'Distance flown' : 'Distance travelled',
      value: `${summary.totalDistanceKm.toLocaleString('en-GB')} km`,
      comparison: comparison && comparisonText(comparison.distanceDeltaKm, comparison.year, ' km'),
      detail: <p>{summary.earthLaps}× around Earth · {summary.moonPercent}% of the way to the Moon</p>,
    },
  ];

  if (hub) slides.push({
    title: flights ? 'Airports' : 'Stops',
    value: summary.uniqueStops.toLocaleString('en-GB'),
    comparison: comparison && comparisonText(comparison.stopDelta, comparison.year),
    detail: <>
      <ul className="flex flex-wrap gap-x-3 gap-y-2">
        {summary.topStops.map(({ stop }) => <li className="flex items-center gap-1 text-xs font-bold" key={stop.key} title={stop.label}>
          {stop.country && <img width="20" height="14" alt={countryName(stop.country)} src={`https://flagcdn.com/w40/${stop.country.toLowerCase()}.png`} className="h-3.5 w-5 rounded-sm object-cover" />}
          {stop.code}
        </li>)}
        {summary.uniqueStops > summary.topStops.length && <li>+{summary.uniqueStops - summary.topStops.length}</li>}
      </ul>
      <p>Most frequent stop · {hub.stop.label} ({hub.count}×)</p>
      {summary.newStopsUnlocked.length > 0 && <p>New {stops} · {summary.newStopsUnlocked.length}</p>}
    </>,
  });

  if (summary.totalDurationMinutes) slides.push({
    title: flights ? 'Time aloft' : 'Travel time',
    value: formatHours(summary.totalDurationMinutes),
    detail: <>
      {summary.hasEstimatedDuration && <p>Includes estimated flight times.</p>}
      {summary.peakBucket && <p>Busiest period · {summary.peakBucket.label} ({summary.peakBucket.count} journeys)</p>}
    </>,
  });

  if (route) slides.push({
    title: 'Most frequent route',
    value: `${route.a.code} – ${route.b.code}`,
    detail: <>
      <p>{route.count}× · {route.a.label} and {route.b.label}</p>
      {carrier && <p>Top operator · {carrier.label} ({carrier.count}×)</p>}
      {vehicle && <p>Top vehicle · {vehicle.label} ({vehicle.count}×)</p>}
    </>,
  });

  if (longestLeg) slides.push({
    title: 'Longest journey',
    value: `${Math.round(longestLeg.distanceKm).toLocaleString('en-GB')} km`,
    detail: <p><OpenName onOpen={() => onOpenItem(longestLeg.item)}>{longestLeg.origin.label} → {longestLeg.destination.label}</OpenName></p>,
  });

  slides.push({
    title: 'Passport stamp',
    value: label,
    detail: <>
      <p>{summary.totalLegs} journeys · {summary.totalDistanceKm.toLocaleString('en-GB')} km · {summary.uniqueStops} {stops}</p>
      {summary.countries.length > 0 && <p>{summary.countries.length} {summary.countries.length === 1 ? 'country' : 'countries'} recorded</p>}
      {summary.newCountriesUnlocked.length > 0 && <div className="flex flex-wrap items-center gap-x-4">First appearances {summary.newCountriesUnlocked.map(code =>
        <OpenName key={code} onOpen={() => onOpenCountry(code)}>{countryName(code)}</OpenName>)}</div>}
    </>,
  });

  const active = Math.min(index, slides.length - 1);
  const current = slides[active];
  const last = active === slides.length - 1;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" onKeyDown={event => {
        if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
          event.preventDefault();
          setIndex(Math.max(0, Math.min(slides.length - 1, active + (event.key === 'ArrowRight' ? 1 : -1))));
        }
      }}>
        <DialogTitle className="text-base">{label} · Travel passport</DialogTitle>
        <DialogDescription className="sr-only">Use the arrow keys or the Back and Next buttons to explore your journeys.</DialogDescription>
        <div aria-hidden="true" className="flex gap-1">
          {slides.map((slide, i) => <span key={slide.title} className={`h-1 flex-1 rounded-full ${i <= active ? 'bg-chart-1' : 'bg-muted'}`} />)}
        </div>
        {summary.mappedLegs > 0 && <PassportMap summary={summary} />}
        <div aria-live="polite" aria-atomic="true" className="min-h-48 space-y-4 tabular-nums [overflow-wrap:anywhere]">
          <h3 className="text-sm font-bold text-positive">{current.title}</h3>
          <p className="text-4xl font-bold tracking-tight">{current.value}</p>
          {current.comparison && <p className="text-sm font-medium">{current.comparison}</p>}
          <div className="space-y-4 text-sm text-muted-foreground">{current.detail}</div>
          {summary.mappedLegs < summary.totalLegs && <p className="text-xs text-muted-foreground">{summary.mappedLegs} of {summary.totalLegs} journeys mapped</p>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
          <Button variant="ghost" size="sm" className="min-h-11" disabled={!active} onClick={() => setIndex(active - 1)}>
            <ChevronLeft aria-hidden="true" /> Back
          </Button>
          <span className="text-xs tabular-nums">{active + 1} / {slides.length}</span>
          <Button size="sm" className="min-h-11" onClick={() => last ? onOpenChange(false) : setIndex(active + 1)}>
            {last ? 'Done' : 'Next'} {!last && <ChevronRight aria-hidden="true" />}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
