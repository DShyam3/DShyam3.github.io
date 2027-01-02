import { useMemo, useState } from 'react';
import { Eye, EyeOff, Plane, Play, Upload } from '@/components/ui/icons';
import { vehicleMarker } from '@/features/travel/globe/vehicleMarker';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useChoice } from '@/hooks/useChoice';
import type { TravelItinerary, TravelTransportKind, TravelTrip } from './journal-types';
import { toast } from '@/hooks/use-toast';
import { countryName, flightsToPublish } from './journal-flights';
import {
  availableModes,
  availablePeriods,
  filterTransportItems,
  isTransportKind,
  periodLabel,
  TRANSPORT_LABELS,
  type AirportCoordsMap,
  type TravelPeriod,
} from './travel-routes';
import { buildTravelWrapped, type TravelWrappedSummary } from './travel-wrapped';
import { OpenName, PlacesDialog } from './OpenName';
import { PassportCover } from './TravelPassport';
import { TravelWrappedDeck } from './TravelWrappedDeck';

interface TravelWrappedViewProps {
  itinerary: TravelItinerary[];
  trips: TravelTrip[];
  airports: AirportCoordsMap | null;
  isAdmin: boolean;
  busy?: boolean;
  onOpenImport?: () => void;
  onOpenPassport: () => void;
  onOpenCountry: (code: string) => void;
  onOpenItem: (item: TravelItinerary) => void;
  onPublishFlights: (flights: TravelItinerary[]) => Promise<{ published: string[]; complete: boolean }>;
  onUnpublishFlights: (ids?: string[]) => Promise<void>;
}

function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return m > 0 ? `${h.toLocaleString('en-GB')}h ${m}m` : `${h.toLocaleString('en-GB')}h`;
}

const count = (flights: number) => `${flights.toLocaleString('en-GB')} ${flights === 1 ? 'flight' : 'flights'}`;

function encodePeriod(period: TravelPeriod): string {
  if (period.kind === 'all') return 'all';
  if (period.kind === 'decade') return `decade:${period.decade}`;
  return `year:${period.year}`;
}

function decodePeriod(value: string): TravelPeriod {
  if (value.startsWith('year:')) return { kind: 'year', year: Number(value.slice(5)) };
  if (value.startsWith('decade:')) return { kind: 'decade', decade: Number(value.slice(7)) };
  return { kind: 'all' };
}

export function TravelWrappedView({
  itinerary,
  trips,
  airports,
  isAdmin,
  busy,
  onOpenImport,
  onOpenPassport,
  onOpenCountry,
  onOpenItem,
  onPublishFlights,
  onUnpublishFlights,
}: TravelWrappedViewProps) {
  const periods = useMemo(() => availablePeriods(itinerary), [itinerary]);
  const modes = useMemo(() => availableModes(itinerary.filter(item => item.status === 'completed')), [itinerary]);

  const [periodValue, setPeriodValue] = useChoice<string>(
    'period',
    ['all', ...periods.decades.map(d => `decade:${d}`), ...periods.years.map(y => `year:${y}`)],
    periods.years.length > 0 ? `year:${periods.years[0]}` : 'all',
  );
  const [mode, setMode] = useChoice<TravelTransportKind | 'all'>('mode', modes, 'all');
  const [deckOpen, setDeckOpen] = useState(false);
  const [countriesOpen, setCountriesOpen] = useState(false);

  const period = useMemo(() => decodePeriod(periodValue), [periodValue]);
  const summary = useMemo(
    () => buildTravelWrapped(itinerary, airports, { period, mode }),
    [itinerary, airports, period, mode],
  );

  const { ready, held } = useMemo(() => flightsToPublish(itinerary, trips), [itinerary, trips]);
  const publicFlights = useMemo(() => itinerary.filter(item => item.kind === 'flight' && item.is_public).length, [itinerary]);
  const heldNote = held.length === 0 ? '' : `${count(held.length)} with your own title or notes, or on a private trip, ${held.length === 1 ? 'stays' : 'stay'} private. Publish ${held.length === 1 ? 'it' : 'them'} from ${held.length === 1 ? 'its' : 'their'} own details.`;
  const sayFailed = (failure: unknown) => { toast({ title: failure instanceof Error ? failure.message : 'Could not change who sees your flights.', variant: 'destructive' }); };
  const unpublish = async (ids?: string[]) => {
    try {
      await onUnpublishFlights(ids);
      toast({ title: ids ? `${count(ids.length)} private again.` : 'All flights are private.' });
    } catch (failure) { sayFailed(failure); }
  };
  const publish = async () => {
    try {
      const { published, complete } = await onPublishFlights(ready);
      toast({
        title: complete ? `${count(published.length)} published.` : `Could not publish every flight. ${published.length} went public.`,
        description: heldNote || undefined,
        variant: complete ? undefined : 'destructive',
        action: published.length ? { label: 'Undo', onClick: () => { void unpublish(published); } } : undefined,
      });
    } catch (failure) { sayFailed(failure); }
  };
  const taken = useMemo(() => filterTransportItems(itinerary).length, [itinerary]);
  const { longestLeg, shortestLeg, delays, extremes } = summary;
  const flightsOnly = summary.modeCounts.flight === summary.totalLegs;

  if (!summary.totalLegs && !itinerary.some(item => item.status === 'completed' && isTransportKind(item.kind))) {
    return (
      <div className="mx-auto max-w-lg space-y-4 py-12 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center text-chart-1">
          <Plane className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="text-base font-semibold">No completed journeys yet</h2>
        <p className="mx-auto max-w-md text-sm text-muted-foreground">
          {isAdmin
            ? 'Import a Flighty CSV and mark past journeys as completed to see your routes and travel totals.'
            : 'Completed flights and journeys will appear here once published.'}
        </p>
        {isAdmin && onOpenImport && (
          <Button type="button" variant="outline" size="sm" onClick={onOpenImport} className="[@media(pointer:coarse)]:min-h-11">
            <Upload className="h-4 w-4" aria-hidden="true" />
            Import Flighty CSV
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-4 lg:space-y-6 pb-6 tabular-nums [container-type:inline-size] [overflow-wrap:anywhere]">
      <PassportCover stickers={taken} onOpen={onOpenPassport} />

      {/* Toolbar: Period switcher, optional Mode filter, Play Wrapped, and owner publish toggle */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Select value={periodValue} onValueChange={setPeriodValue}>
            <SelectTrigger aria-label="Wrapped period" className="h-9 w-auto min-w-[8.5rem] [@media(pointer:coarse)]:min-h-11">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All time</SelectItem>
              {periods.decades.map(d => (
                <SelectItem key={`decade:${d}`} value={`decade:${d}`}>{d}s (Decade)</SelectItem>
              ))}
              {periods.years.map(y => (
                <SelectItem key={`year:${y}`} value={`year:${y}`}>{y}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          {modes.length > 1 && (
            <Select value={mode} onValueChange={v => setMode(v as TravelTransportKind | 'all')}>
              <SelectTrigger aria-label="Transport mode" className="h-9 w-auto min-w-[7.5rem] [@media(pointer:coarse)]:min-h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All modes</SelectItem>
                {modes.map(m => (
                  <SelectItem key={m} value={m}>{TRANSPORT_LABELS[m]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (mode === 'all' || mode === 'flight') && <>
            {ready.length > 0 && (
              <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => { void publish(); }} className="[@media(pointer:coarse)]:min-h-11">
                <Eye className="text-muted-foreground" aria-hidden="true" />
                Publish {count(ready.length)}
              </Button>
            )}
            {publicFlights > 0 && (
              <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => { void unpublish(); }} className="[@media(pointer:coarse)]:min-h-11">
                <EyeOff className="text-muted-foreground" aria-hidden="true" />
                Unpublish all flights
              </Button>
            )}
            {!ready.length && !publicFlights && heldNote && <p className="text-xs text-muted-foreground">{heldNote}</p>}
          </>}

          {summary.totalLegs > 0 && (
            <Button
              type="button"
              size="sm"
              onClick={() => setDeckOpen(true)}
              className="[@media(pointer:coarse)]:min-h-11"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              Play Wrapped
            </Button>
          )}
        </div>
      </div>

      {summary.totalLegs === 0 ? (
        <div className="space-y-4 py-12 text-center">
          <p className="text-sm text-muted-foreground">No completed journeys recorded for {periodLabel(period)}.</p>
          <Button type="button" variant="link" size="sm" onClick={() => setPeriodValue(encodePeriod({ kind: 'all' }))}>
            Show all time
          </Button>
        </div>
      ) : (
        <>
          <section className="border-y border-border">
            <div className="grid grid-cols-1 items-center gap-4 lg:gap-6 py-6 [@container(min-width:42rem)]:grid-cols-2">
              <div className="min-w-0">
                <h2 className="text-sm font-bold">{periodLabel(period)} · Distance {flightsOnly ? 'flown' : 'travelled'}</h2>
                <p className="my-2 text-[clamp(2rem,7cqi,4.75rem)] font-bold leading-tight tracking-tight">
                  {summary.totalDistanceKm.toLocaleString('en-GB')} <span className="text-[0.5em] text-chart-1">km</span>
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {summary.earthLaps.toLocaleString('en-GB')}× around Earth · {summary.moonPercent.toLocaleString('en-GB')}% to the Moon
                </p>
              </div>

              {longestLeg && (
                <figure className="space-y-4">
                  <figcaption className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <OpenName className="font-bold" onOpen={() => onOpenItem(longestLeg.item)}>Longest journey</OpenName>
                    <span>{Math.round(longestLeg.distanceKm).toLocaleString('en-GB')} km</span>
                  </figcaption>
                  <div aria-hidden="true" className="flex items-center gap-3 text-2xl font-bold text-chart-1">
                    <span>{longestLeg.origin.code}</span>
                    <div className="relative min-w-12 flex-1">
                      <svg viewBox="0 0 240 44" preserveAspectRatio="none" className="h-11 w-full" fill="none" stroke="currentColor">
                        <path d="M5 37 Q120 -15 235 37" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
                        <path d="M5 37H235" strokeOpacity=".3" vectorEffect="non-scaling-stroke" />
                      </svg>
                      <svg viewBox="0 0 24 24" fill="currentColor" className="absolute left-1/2 top-0 h-6 w-6 -translate-x-1/2 bg-background">
                        <path d={vehicleMarker(longestLeg.kind, longestLeg.item.vehicle_type).path} transform="rotate(90 12 12)" />
                      </svg>
                    </div>
                    <span className="text-right">{longestLeg.destination.code}</span>
                  </div>
                  <p className="flex justify-between gap-2 text-xs text-muted-foreground">
                    <span>{longestLeg.origin.label}</span>
                    <span className="sr-only">to</span>
                    <span className="text-right">{longestLeg.destination.label}</span>
                  </p>
                </figure>
              )}
            </div>

            <dl className="grid grid-cols-2 gap-x-3 gap-y-4 border-t border-border/70 py-4 text-xs text-muted-foreground [@container(min-width:40rem)]:grid-cols-4">
              {[
                ['Journeys', summary.totalLegs.toLocaleString('en-GB'), `${summary.routes.length} unique ${summary.routes.length === 1 ? 'route' : 'routes'}`],
                [flightsOnly ? 'Time aloft' : 'Travel time', formatDuration(summary.totalDurationMinutes), `${Math.round((summary.totalDurationMinutes / 1440) * 10) / 10} days${summary.hasEstimatedDuration ? ' · estimated' : ''}`],
                [flightsOnly ? 'Airports' : 'Stops', summary.uniqueStops, period.kind === 'all' ? '' : `${summary.newStopsUnlocked.length} new in ${periodLabel(period)}`],
                ['Countries', summary.countries.length > 0
                  ? <OpenName key="countries" className="min-w-11" onOpen={() => setCountriesOpen(true)}>{summary.countries.length}<span className="sr-only"> countries, show them</span></OpenName> : 0, period.kind === 'all' ? '' : `${summary.newCountriesUnlocked.length} new in ${periodLabel(period)}`],
              ].map(([label, value, detail]) => (
                <div key={label as string}>
                  <dt>{label}</dt>
                  <dd className="my-1 text-xl font-bold text-foreground">{value}</dd>
                  {detail && <dd>{detail}</dd>}
                </div>
              ))}
            </dl>
          </section>

          {summary.rhythm.length > 0 && <JourneyChart key={`${periodValue}-${mode}`} summary={summary} />}

          <div className="flex flex-wrap gap-x-8 gap-y-4 text-xs text-muted-foreground empty:hidden">
            {shortestLeg && shortestLeg.item.id !== longestLeg?.item.id && (
              <div className="min-w-0 flex-[1_1_16rem] space-y-1">
                <h3><OpenName onOpen={() => onOpenItem(shortestLeg.item)}>Shortest journey</OpenName></h3>
                <p className="text-base font-bold text-foreground">
                  {shortestLeg.origin.code} → {shortestLeg.destination.code} · {Math.round(shortestLeg.distanceKm).toLocaleString('en-GB')} km
                </p>
                <p>{shortestLeg.origin.label} to {shortestLeg.destination.label}</p>
              </div>
            )}
            {delays ? (
              <div className="min-w-0 flex-[1_1_16rem] space-y-1">
                <h3>Punctuality</h3>
                <p className="text-base font-bold text-foreground">
                  {Math.round((delays.onTimeCount / delays.measuredCount) * 100)}% on time
                </p>
                <p>{delays.delayedCount > 0
                  ? `${delays.delayedCount} delayed · ${formatDuration(delays.totalDelayMinutes)} lost`
                  : `${delays.measuredCount} tracked journeys, zero delays`}</p>
              </div>
            ) : extremes.northernmost && extremes.southernmost && (
              <div className="min-w-0 flex-[1_1_16rem] space-y-1">
                <h3>Latitude span</h3>
                <p className="text-sm font-bold text-foreground">North · {extremes.northernmost.label}</p>
                <p>South · {extremes.southernmost.label}</p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-x-8 gap-y-4 lg:gap-y-6 [@container(min-width:36rem)]:grid-cols-2">
            {summary.topRoutes.length > 0 && (
              <section>
                <h3 className="border-b border-border pb-4 text-sm font-bold">Top routes</h3>
                <ol className="divide-y divide-border/50 text-sm">
                  {summary.topRoutes.slice(0, 6).map(route => (
                    <li key={route.key} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-3">
                      <span>{route.a.code} — {route.b.code}</span>
                      <span className="text-xs text-muted-foreground">{Math.round(route.distanceKm).toLocaleString('en-GB')} km</span>
                      <span className="ml-auto font-bold">{route.count}×</span>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {summary.topStops.length > 0 && (
              <section>
                <h3 className="border-b border-border pb-4 text-sm font-bold">Top airports &amp; stops</h3>
                <ol className="divide-y divide-border/50 text-sm">
                  {summary.topStops.slice(0, 6).map(entry => (
                    <li key={entry.stop.key} className="flex items-center gap-3 py-3">
                      {entry.stop.country && (
                        <img
                          src={`https://flagcdn.com/w40/${entry.stop.country.toLowerCase()}.png`}
                          alt=""
                          className="h-3.5 w-5 shrink-0 rounded-sm object-cover"
                          loading="lazy"
                        />
                      )}
                      <span>{entry.stop.label}{entry.stop.country && <>{' · '}<OpenName className="text-xs text-muted-foreground [@media(pointer:coarse)]:-my-3" onOpen={() => onOpenCountry(entry.stop.country!)}>{countryName(entry.stop.country)}</OpenName></>}</span>
                      <span className="ml-auto font-bold">{entry.count}</span>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {[
              { title: 'Top airlines & operators', entries: summary.topCarriers },
              { title: 'Top aircraft & vehicles', entries: summary.topVehicles },
            ].map(({ title, entries }) => entries.length > 0 && (
              <section key={title}>
                <h3 className="border-b border-border pb-4 text-sm font-bold">{title}</h3>
                <ol className="divide-y divide-border/50 text-sm">
                  {entries.slice(0, 6).map(entry => (
                    <li key={entry.label} className="flex items-center justify-between gap-3 py-3">
                      <span>{entry.label}</span>
                      <span className="font-bold">{entry.count}</span>
                    </li>
                  ))}
                </ol>
              </section>
            ))}
          </div>
        </>
      )}

      {deckOpen && <TravelWrappedDeck open onOpenChange={setDeckOpen} summary={summary} onOpenCountry={onOpenCountry} onOpenItem={item => { setDeckOpen(false); onOpenItem(item); }} />}
      {countriesOpen && <PlacesDialog title={`${summary.countries.length} ${summary.countries.length === 1 ? 'country' : 'countries'}`} onClose={() => setCountriesOpen(false)}
        places={summary.countries.map(code => ({ key: code, country: code, name: countryName(code), onOpen: () => onOpenCountry(code) })).sort((a, b) => a.name.localeCompare(b.name))} />}
    </div>
  );
}

function JourneyChart({ summary }: { summary: TravelWrappedSummary }) {
  const { rhythm, peakBucket } = summary;
  const [selected, setSelected] = useState<string | null>(null);
  const active = rhythm.find(bucket => bucket.key === selected);
  const readout = active ?? peakBucket;
  const maxCount = peakBucket?.count ?? 1;

  return (
    <section className="space-y-4 border-b border-border pb-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-bold">{summary.period.kind === 'year' ? 'Journeys by month' : 'Journeys by year'}</h3>
        <p aria-live="polite" className="text-xs text-muted-foreground">
          {readout && (
            <>
              {readout === peakBucket && 'Busiest · '}<strong className="text-foreground">{readout.label}</strong>
              {' · '}{readout.count} {readout.count === 1 ? 'journey' : 'journeys'} · {readout.distanceKm.toLocaleString('en-GB')} km
            </>
          )}
        </p>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(2.75rem,1fr))] gap-y-4 [@container(min-width:17rem)]:grid-cols-[repeat(auto-fit,minmax(16.66%,1fr))] [@container(min-width:34rem)]:grid-cols-[repeat(auto-fit,minmax(8.33%,1fr))]">
        {rhythm.map(bucket => {
          const pressed = bucket === active;
          const highlighted = bucket === readout;
          return (
            <button
              key={bucket.key}
              type="button"
              aria-label={`${bucket.label}, ${bucket.count} ${bucket.count === 1 ? 'journey' : 'journeys'}, ${bucket.distanceKm.toLocaleString('en-GB')} km`}
              aria-pressed={pressed}
              onClick={() => setSelected(pressed ? null : bucket.key)}
              className="flex min-h-11 flex-col items-center rounded-sm text-xs aria-pressed:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted/50"
            >
              <span className="flex h-24 w-full flex-col items-center justify-end gap-1 border-b border-border">
                <span className={highlighted ? 'font-bold text-primary' : 'text-muted-foreground'}>{bucket.count || ''}</span>
                <span
                  className={`w-2/5 max-w-8 rounded-t-sm ${highlighted ? 'bg-primary' : 'bg-chart-1/75'}`}
                  style={{ height: bucket.count ? `max(2px, ${(bucket.count / maxCount) * 75}%)` : 0 }}
                />
              </span>
              <span className={`py-2 ${highlighted ? 'font-bold text-primary' : 'text-muted-foreground'}`}>{bucket.label}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
