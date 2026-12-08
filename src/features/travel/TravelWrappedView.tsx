import { useMemo, useState } from 'react';
import { Clock, Compass, Eye, EyeOff, Globe2, Plane, Play, Route, Sparkles, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import type { TravelItinerary, TravelTransportKind } from './journal-types';
import { countryName } from './journal-flights';
import {
  availableModes,
  availablePeriods,
  periodLabel,
  TRANSPORT_LABELS,
  type AirportCoordsMap,
  type TravelPeriod,
} from './travel-routes';
import { buildTravelWrapped } from './travel-wrapped';
import { TravelWrappedDeck } from './TravelWrappedDeck';

interface TravelWrappedViewProps {
  itinerary: TravelItinerary[];
  airports: AirportCoordsMap | null;
  isAdmin: boolean;
  busy?: boolean;
  onOpenImport?: () => void;
  onSetCompletedFlightsPublic?: (isPublic: boolean) => Promise<void>;
}

function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return m > 0 ? `${h.toLocaleString('en-GB')}h ${m}m` : `${h.toLocaleString('en-GB')}h`;
}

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
  airports,
  isAdmin,
  busy,
  onOpenImport,
  onSetCompletedFlightsPublic,
}: TravelWrappedViewProps) {
  const periods = useMemo(() => availablePeriods(itinerary), [itinerary]);
  const modes = useMemo(() => availableModes(itinerary), [itinerary]);

  const [periodValue, setPeriodValue] = useState<string>(() =>
    periods.years.length > 0 ? `year:${periods.years[0]}` : 'all',
  );
  const [mode, setMode] = useState<TravelTransportKind | 'all'>('all');
  const [deckOpen, setDeckOpen] = useState(false);

  const period = useMemo(() => decodePeriod(periodValue), [periodValue]);
  const summary = useMemo(
    () => buildTravelWrapped(itinerary, airports, { period, mode }),
    [itinerary, airports, period, mode],
  );

  const completedFlights = useMemo(
    () => itinerary.filter(i => i.kind === 'flight' && i.status === 'completed'),
    [itinerary],
  );
  const allCompletedPublic = completedFlights.length > 0 && completedFlights.every(f => f.is_public);
  const maxRhythmCount = useMemo(
    () => Math.max(1, ...summary.rhythm.map(b => b.count)),
    [summary.rhythm],
  );

  if (completedFlights.length === 0 && summary.totalLegs === 0) {
    return (
      <div className="rounded-2xl border border-border bg-card/60 p-8 text-center space-y-3">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/10 text-sky-500">
          <Plane className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="text-base font-semibold">No completed journeys yet</h2>
        <p className="mx-auto max-w-md text-sm text-muted-foreground">
          {isAdmin
            ? 'Import your Flighty CSV (and mark past flights completed) to unlock your interactive route map and Travel Wrapped.'
            : 'Completed flights and journeys will appear here once published.'}
        </p>
        {isAdmin && onOpenImport && (
          <Button type="button" variant="outline" size="sm" onClick={onOpenImport} className="[@media(pointer:coarse)]:min-h-11">
            <Upload className="mr-2 h-4 w-4" aria-hidden="true" />
            Import Flighty CSV
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-6">
      {/* Toolbar: Period switcher, optional Mode filter, Play Wrapped, and owner publish toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border/70 bg-card/50 p-3">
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
          {isAdmin && completedFlights.length > 0 && onSetCompletedFlightsPublic && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => { void onSetCompletedFlightsPublic(!allCompletedPublic); }}
              className="[@media(pointer:coarse)]:min-h-11"
              title={allCompletedPublic ? 'Completed flights are visible to visitors (planned flights stay private)' : 'Publish completed flights so visitors can see the route map and Wrapped'}
            >
              {allCompletedPublic ? <Eye className="mr-1.5 h-3.5 w-3.5 text-emerald-500" aria-hidden="true" /> : <EyeOff className="mr-1.5 h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />}
              {allCompletedPublic ? 'Completed flights public' : 'Publish completed flights'}
            </Button>
          )}

          {summary.totalLegs > 0 && (
            <Button
              type="button"
              size="sm"
              onClick={() => setDeckOpen(true)}
              className="[@media(pointer:coarse)]:min-h-11"
            >
              <Play className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Play Wrapped
            </Button>
          )}
        </div>
      </div>

      {summary.totalLegs === 0 ? (
        <div className="rounded-2xl border border-border bg-card/50 p-8 text-center">
          <p className="text-sm text-muted-foreground">No completed journeys recorded for {periodLabel(period)}.</p>
          <Button type="button" variant="link" size="sm" onClick={() => setPeriodValue(encodePeriod({ kind: 'all' }))}>
            Show all time
          </Button>
        </div>
      ) : (
        <>
          {/* Hero Bento Row */}
          <div className="grid gap-3 md:grid-cols-12">
            <div className="md:col-span-6 rounded-2xl border border-border/70 bg-gradient-to-br from-sky-500/10 via-card to-card p-5 flex flex-col justify-between gap-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {periodLabel(period)} · Distance flown
                </span>
                <Globe2 className="h-4 w-4 text-sky-500 shrink-0" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <DotMatrixText text={`${summary.totalDistanceKm.toLocaleString('en-GB')} KM`} size="lg" />
                <p className="text-xs text-muted-foreground">
                  {summary.earthLaps.toLocaleString('en-GB')}× around Earth · {summary.moonPercent.toLocaleString('en-GB')}% to the Moon
                </p>
              </div>
            </div>

            <div className="md:col-span-6 grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-border/70 bg-card/60 p-4 flex flex-col justify-between">
                <span className="text-xs uppercase tracking-wider text-muted-foreground">Journeys</span>
                <div className="mt-2">
                  <p className="text-2xl font-bold tabular-nums">{summary.totalLegs.toLocaleString('en-GB')}</p>
                  <p className="text-xs text-muted-foreground">{summary.routes.length} unique {summary.routes.length === 1 ? 'route' : 'routes'}</p>
                </div>
              </div>

              <div className="rounded-2xl border border-border/70 bg-card/60 p-4 flex flex-col justify-between">
                <span className="text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  Time aloft
                </span>
                <div className="mt-2">
                  <p className="text-2xl font-bold tabular-nums">{formatDuration(summary.totalDurationMinutes)}</p>
                  <p className="text-xs text-muted-foreground">
                    {Math.round((summary.totalDurationMinutes / 1440) * 10) / 10} days{summary.hasEstimatedDuration ? ' · est.' : ''}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-border/70 bg-card/60 p-4 flex flex-col justify-between">
                <span className="text-xs uppercase tracking-wider text-muted-foreground">Airports / stops</span>
                <div className="mt-2">
                  <p className="text-2xl font-bold tabular-nums">{summary.uniqueStops}</p>
                  <p className="text-xs text-muted-foreground">
                    {summary.newStopsUnlocked.length > 0 ? `${summary.newStopsUnlocked.length} new in ${periodLabel(period)}` : `${summary.uniqueCountries} ${summary.uniqueCountries === 1 ? 'country' : 'countries'}`}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-border/70 bg-card/60 p-4 flex flex-col justify-between">
                <span className="text-xs uppercase tracking-wider text-muted-foreground">Countries touched</span>
                <div className="mt-2">
                  <p className="text-2xl font-bold tabular-nums">{summary.uniqueCountries}</p>
                  <p className="text-xs text-muted-foreground">
                    {summary.newCountriesUnlocked.length > 0 ? `+${summary.newCountriesUnlocked.length} unlocked` : 'Via airports'}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Rhythm Chart (12 months for a Year, or chronological years for Decade / All time) */}
          {summary.rhythm.length > 0 && (
            <div className="rounded-2xl border border-border/70 bg-card/60 p-4 space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {period.kind === 'year' ? 'Monthly rhythm' : 'Year-by-year pace'}
                </h3>
                {summary.peakBucket && (
                  <span className="text-xs text-muted-foreground">
                    Peak: <strong className="text-foreground">{summary.peakBucket.label}</strong> ({summary.peakBucket.count} {summary.peakBucket.count === 1 ? 'leg' : 'legs'} · {summary.peakBucket.distanceKm.toLocaleString('en-GB')} km)
                  </span>
                )}
              </div>
              <div className="grid items-end gap-1.5 h-28" style={{ gridTemplateColumns: `repeat(${summary.rhythm.length}, minmax(0, 1fr))` }}>
                {summary.rhythm.map(bucket => {
                  const pct = bucket.count > 0 ? Math.max(10, Math.round((bucket.count / maxRhythmCount) * 100)) : 4;
                  const isPeak = summary.peakBucket?.key === bucket.key;
                  return (
                    <div key={bucket.key} className="flex h-full flex-col items-center justify-end gap-1 min-w-0" title={`${bucket.label}: ${bucket.count} legs · ${bucket.distanceKm.toLocaleString('en-GB')} km`}>
                      <span className="text-[10px] tabular-nums text-muted-foreground">{bucket.count > 0 ? bucket.count : ''}</span>
                      <div className="flex w-full flex-1 items-end">
                        <div
                          className={`w-full rounded-t-md transition-colors ${bucket.count === 0 ? 'bg-muted/40' : isPeak ? 'bg-sky-500' : 'bg-sky-500/45'}`}
                          style={{ height: `${pct}%` }}
                        />
                      </div>
                      <span className="text-[10px] text-muted-foreground truncate max-w-full">{bucket.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Records: Longest, Shortest, Delays */}
          <div className="grid gap-3 md:grid-cols-3">
            {summary.longestLeg && (
              <div className="rounded-2xl border border-border/70 bg-card/60 p-4 space-y-1">
                <span className="text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                  Longest leg
                </span>
                <p className="text-lg font-bold tabular-nums">{summary.longestLeg.origin.code} → {summary.longestLeg.destination.code}</p>
                <p className="text-xs text-muted-foreground truncate">
                  {Math.round(summary.longestLeg.distanceKm).toLocaleString('en-GB')} km · {summary.longestLeg.origin.label} to {summary.longestLeg.destination.label}
                </p>
              </div>
            )}

            {summary.shortestLeg && summary.shortestLeg.item.id !== summary.longestLeg?.item.id && (
              <div className="rounded-2xl border border-border/70 bg-card/60 p-4 space-y-1">
                <span className="text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Route className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                  Shortest hop
                </span>
                <p className="text-lg font-bold tabular-nums">{summary.shortestLeg.origin.code} → {summary.shortestLeg.destination.code}</p>
                <p className="text-xs text-muted-foreground truncate">
                  {Math.round(summary.shortestLeg.distanceKm).toLocaleString('en-GB')} km · {summary.shortestLeg.origin.label} to {summary.shortestLeg.destination.label}
                </p>
              </div>
            )}

            {summary.delays ? (
              <div className="rounded-2xl border border-border/70 bg-card/60 p-4 space-y-1">
                <span className="text-xs uppercase tracking-wider text-muted-foreground">On-time record</span>
                <p className="text-lg font-bold tabular-nums">
                  {Math.round((summary.delays.onTimeCount / summary.delays.measuredCount) * 100)}% on time
                </p>
                <p className="text-xs text-muted-foreground truncate">
                  {summary.delays.delayedCount > 0
                    ? `${summary.delays.delayedCount} delayed · ${formatDuration(summary.delays.totalDelayMinutes)} lost`
                    : `${summary.delays.measuredCount} tracked flights, zero delays`}
                </p>
              </div>
            ) : summary.extremes.northernmost && summary.extremes.southernmost ? (
              <div className="rounded-2xl border border-border/70 bg-card/60 p-4 space-y-1">
                <span className="text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Compass className="h-3.5 w-3.5 text-sky-500" aria-hidden="true" />
                  Latitude span
                </span>
                <p className="text-sm font-semibold truncate">N: {summary.extremes.northernmost.label}</p>
                <p className="text-xs text-muted-foreground truncate">S: {summary.extremes.southernmost.label}</p>
              </div>
            ) : null}
          </div>

          {/* Leaderboards: Top Routes, Top Airports, Airlines, Aircraft */}
          <div className="grid gap-3 md:grid-cols-2">
            {summary.topRoutes.length > 0 && (
              <div className="rounded-2xl border border-border/70 bg-card/60 p-4 space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Top routes</h3>
                <ul className="space-y-2">
                  {summary.topRoutes.slice(0, 6).map(route => (
                    <li key={route.key} className="flex items-center justify-between gap-3 text-sm min-w-0">
                      <div className="min-w-0">
                        <p className="font-medium truncate">{route.a.code} — {route.b.code}</p>
                        <p className="text-xs text-muted-foreground truncate">{Math.round(route.distanceKm).toLocaleString('en-GB')} km</p>
                      </div>
                      <span className="shrink-0 rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold tabular-nums">
                        {route.count}×
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {summary.topStops.length > 0 && (
              <div className="rounded-2xl border border-border/70 bg-card/60 p-4 space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Top airports &amp; hubs</h3>
                <ul className="space-y-2">
                  {summary.topStops.slice(0, 6).map(entry => (
                    <li key={entry.stop.key} className="flex items-center justify-between gap-3 text-sm min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        {entry.stop.country && (
                          <img
                            src={`https://flagcdn.com/w40/${entry.stop.country.toLowerCase()}.png`}
                            alt={countryName(entry.stop.country)}
                            className="h-3.5 w-5 rounded-[2px] object-cover shrink-0"
                            loading="lazy"
                          />
                        )}
                        <span className="font-medium truncate">{entry.stop.label}</span>
                      </div>
                      <span className="shrink-0 rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold tabular-nums">
                        {entry.count}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {summary.topCarriers.length > 0 && (
              <div className="rounded-2xl border border-border/70 bg-card/60 p-4 space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Top airlines &amp; operators</h3>
                <ul className="space-y-2">
                  {summary.topCarriers.slice(0, 6).map(entry => (
                    <li key={entry.label} className="flex items-center justify-between gap-3 text-sm min-w-0">
                      <span className="font-medium truncate">{entry.label}</span>
                      <span className="shrink-0 rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold tabular-nums">{entry.count}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {summary.topVehicles.length > 0 && (
              <div className="rounded-2xl border border-border/70 bg-card/60 p-4 space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Top aircraft &amp; fleet</h3>
                <ul className="space-y-2">
                  {summary.topVehicles.slice(0, 6).map(entry => (
                    <li key={entry.label} className="flex items-center justify-between gap-3 text-sm min-w-0">
                      <span className="font-medium truncate">{entry.label}</span>
                      <span className="shrink-0 rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold tabular-nums">{entry.count}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </>
      )}

      <TravelWrappedDeck open={deckOpen} onOpenChange={setDeckOpen} summary={summary} />
    </div>
  );
}
