import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Clock, Compass, Globe2, Plane, Route, Sparkles, Trophy, X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { countryName } from './journal-flights';
import { periodLabel } from './travel-routes';
import type { TravelWrappedSummary } from './travel-wrapped';

interface TravelWrappedDeckProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  summary: TravelWrappedSummary;
}

interface Slide {
  id: string;
  eyebrow: string;
  accent: string;
  render: () => React.ReactNode;
}

function formatHours(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return m > 0 ? `${h.toLocaleString('en-GB')}h ${m}m` : `${h.toLocaleString('en-GB')}h`;
}

export function TravelWrappedDeck({ open, onOpenChange, summary }: TravelWrappedDeckProps) {
  const [index, setIndex] = useState(0);
  const label = periodLabel(summary.period);

  const slides = useMemo<Slide[]>(() => {
    const list: Slide[] = [
      {
        id: 'intro',
        eyebrow: `${label} · Travel Wrapped`,
        accent: 'from-sky-500/20 via-background to-background',
        render: () => (
          <div className="space-y-4 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-500">
              <Plane className="h-7 w-7" aria-hidden="true" />
            </div>
            <p className="text-xs uppercase tracking-widest text-muted-foreground">{label}</p>
            <div className="flex justify-center">
              <DotMatrixText text={`${summary.totalLegs} ${summary.totalLegs === 1 ? 'FLIGHT' : 'FLIGHTS'}`} size="lg" />
            </div>
            <p className="mx-auto max-w-sm text-sm text-muted-foreground">
              Across {summary.uniqueStops} {summary.uniqueStops === 1 ? 'airport' : 'airports'} and {summary.uniqueCountries} {summary.uniqueCountries === 1 ? 'country' : 'countries'}.
            </p>
          </div>
        ),
      },
      {
        id: 'distance',
        eyebrow: 'Distance covered',
        accent: 'from-amber-500/20 via-background to-background',
        render: () => (
          <div className="space-y-4 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-500">
              <Globe2 className="h-7 w-7" aria-hidden="true" />
            </div>
            <div className="flex justify-center">
              <DotMatrixText text={`${summary.totalDistanceKm.toLocaleString('en-GB')} KM`} size="lg" />
            </div>
            <p className="text-sm text-muted-foreground">
              That&apos;s <strong className="text-foreground">{summary.earthLaps.toLocaleString('en-GB')}×</strong> around the Earth — or <strong className="text-foreground">{summary.moonPercent.toLocaleString('en-GB')}%</strong> of the way to the Moon.
            </p>
          </div>
        ),
      },
    ];

    if (summary.totalDurationMinutes > 0) {
      const days = Math.round((summary.totalDurationMinutes / 1440) * 10) / 10;
      list.push({
        id: 'time',
        eyebrow: summary.hasEstimatedDuration ? 'Time in the air (estimated)' : 'Time in the air',
        accent: 'from-violet-500/20 via-background to-background',
        render: () => (
          <div className="space-y-4 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-500/15 text-violet-500">
              <Clock className="h-7 w-7" aria-hidden="true" />
            </div>
            <div className="flex justify-center">
              <DotMatrixText text={formatHours(summary.totalDurationMinutes)} size="lg" />
            </div>
            <p className="text-sm text-muted-foreground">
              Equivalent to <strong className="text-foreground">{days} {days === 1 ? 'day' : 'days'}</strong> aloft{summary.peakBucket ? ` — peaking in ${summary.peakBucket.label} (${summary.peakBucket.count} ${summary.peakBucket.count === 1 ? 'leg' : 'legs'})` : ''}.
            </p>
          </div>
        ),
      });
    }

    if (summary.topRoutes[0] || summary.topStops[0]) {
      const topRoute = summary.topRoutes[0];
      const topStop = summary.topStops[0];
      list.push({
        id: 'hubs',
        eyebrow: 'Most visited & signature route',
        accent: 'from-emerald-500/20 via-background to-background',
        render: () => (
          <div className="space-y-5 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-500">
              <Route className="h-7 w-7" aria-hidden="true" />
            </div>
            {topRoute && (
              <div className="space-y-1">
                <p className="text-xs uppercase tracking-wider text-muted-foreground">Top route</p>
                <div className="flex justify-center">
                  <DotMatrixText text={`${topRoute.a.code} — ${topRoute.b.code}`} size="md" />
                </div>
                <p className="text-sm text-muted-foreground">
                  {topRoute.count} {topRoute.count === 1 ? 'flight' : 'flights'} · {Math.round(topRoute.distanceKm).toLocaleString('en-GB')} km each way
                </p>
              </div>
            )}
            {topStop && (
              <div className="rounded-xl border border-border/60 bg-card/60 px-4 py-3">
                <p className="text-xs uppercase tracking-wider text-muted-foreground">Home base / top airport</p>
                <p className="mt-1 text-base font-semibold truncate">{topStop.stop.label}</p>
                <p className="text-xs text-muted-foreground">{topStop.count} departures &amp; arrivals</p>
              </div>
            )}
          </div>
        ),
      });
    }

    if (summary.topCarriers.length > 0 || summary.topVehicles.length > 0) {
      list.push({
        id: 'fleet',
        eyebrow: 'Airlines & aircraft',
        accent: 'from-cyan-500/20 via-background to-background',
        render: () => (
          <div className="space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-cyan-500/15 text-cyan-500">
              <Trophy className="h-7 w-7" aria-hidden="true" />
            </div>
            {summary.topCarriers[0] && (
              <div className="text-center">
                <p className="text-xs uppercase tracking-wider text-muted-foreground">Most flown airline</p>
                <p className="mt-1 text-2xl font-bold truncate">{summary.topCarriers[0].label}</p>
                <p className="text-xs text-muted-foreground">{summary.topCarriers[0].count} {summary.topCarriers[0].count === 1 ? 'flight' : 'flights'}</p>
              </div>
            )}
            {summary.topVehicles[0] && (
              <div className="rounded-xl border border-border/60 bg-card/60 px-4 py-3 text-center">
                <p className="text-xs uppercase tracking-wider text-muted-foreground">Most flown aircraft</p>
                <p className="mt-1 text-base font-semibold truncate">{summary.topVehicles[0].label}</p>
                <p className="text-xs text-muted-foreground">{summary.topVehicles[0].count} {summary.topVehicles[0].count === 1 ? 'flight' : 'flights'}</p>
              </div>
            )}
          </div>
        ),
      });
    }

    if (summary.longestLeg) {
      list.push({
        id: 'records',
        eyebrow: 'Records & new ground',
        accent: 'from-rose-500/20 via-background to-background',
        render: () => (
          <div className="space-y-4 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-500">
              <Compass className="h-7 w-7" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <p className="text-xs uppercase tracking-wider text-muted-foreground">Longest flight</p>
              <div className="flex justify-center">
                <DotMatrixText text={`${summary.longestLeg!.origin.code} → ${summary.longestLeg!.destination.code}`} size="md" />
              </div>
              <p className="text-sm text-muted-foreground">
                {Math.round(summary.longestLeg!.distanceKm).toLocaleString('en-GB')} km
              </p>
            </div>
            {summary.newStopsUnlocked.length > 0 && (
              <div className="rounded-xl border border-border/60 bg-card/60 px-4 py-3">
                <p className="text-xs uppercase tracking-wider text-muted-foreground">Unlocked in {label}</p>
                <p className="mt-1 text-sm font-medium">
                  {summary.newStopsUnlocked.length} new {summary.newStopsUnlocked.length === 1 ? 'airport' : 'airports'}
                  {summary.newCountriesUnlocked.length > 0 ? ` · ${summary.newCountriesUnlocked.length} new ${summary.newCountriesUnlocked.length === 1 ? 'country' : 'countries'}` : ''}
                </p>
                {summary.newCountriesUnlocked.length > 0 && (
                  <p className="mt-1 text-xs text-muted-foreground truncate">
                    {summary.newCountriesUnlocked.slice(0, 5).map(countryName).join(', ')}
                    {summary.newCountriesUnlocked.length > 5 ? ` +${summary.newCountriesUnlocked.length - 5} more` : ''}
                  </p>
                )}
              </div>
            )}
          </div>
        ),
      });
    }

    list.push({
      id: 'summary',
      eyebrow: `${label} · Passport stamp`,
      accent: 'from-sky-500/20 via-amber-500/10 to-background',
      render: () => (
        <div className="space-y-4">
          <div className="flex items-center justify-center gap-2 text-sky-500">
            <Sparkles className="h-5 w-5" aria-hidden="true" />
            <span className="text-xs font-semibold uppercase tracking-widest">{label} Summary</span>
          </div>
          <div className="grid grid-cols-2 gap-3 text-left">
            <div className="rounded-xl border border-border/60 bg-card/70 p-3">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Flights</p>
              <p className="mt-1 text-xl font-bold tabular-nums">{summary.totalLegs.toLocaleString('en-GB')}</p>
            </div>
            <div className="rounded-xl border border-border/60 bg-card/70 p-3">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Distance</p>
              <p className="mt-1 text-xl font-bold tabular-nums">{summary.totalDistanceKm.toLocaleString('en-GB')} km</p>
            </div>
            <div className="rounded-xl border border-border/60 bg-card/70 p-3">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Airports</p>
              <p className="mt-1 text-xl font-bold tabular-nums">{summary.uniqueStops}</p>
            </div>
            <div className="rounded-xl border border-border/60 bg-card/70 p-3">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Time aloft</p>
              <p className="mt-1 text-xl font-bold tabular-nums">{formatHours(summary.totalDurationMinutes)}</p>
            </div>
          </div>
          {summary.topRoutes[0] && (
            <p className="text-center text-xs text-muted-foreground">
              Signature route: <strong className="text-foreground">{summary.topRoutes[0].a.code} — {summary.topRoutes[0].b.code}</strong> ({summary.topRoutes[0].count}×)
            </p>
          )}
        </div>
      ),
    });

    return list;
  }, [label, summary]);

  const safeIndex = Math.min(index, Math.max(0, slides.length - 1));
  const next = useCallback(() => setIndex(i => Math.min(slides.length - 1, i + 1)), [slides.length]);
  const prev = useCallback(() => setIndex(i => Math.max(0, i - 1)), []);

  useEffect(() => {
    if (!open) { setIndex(0); return; }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight' || event.key === ' ') { event.preventDefault(); next(); }
      else if (event.key === 'ArrowLeft') { event.preventDefault(); prev(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, next, prev]);

  const current = slides[safeIndex];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md p-0 overflow-hidden gap-0">
        <DialogTitle className="sr-only">{label} Travel Wrapped story</DialogTitle>
        <DialogDescription className="sr-only">Use arrow keys or the Previous and Next buttons to move through your travel highlights.</DialogDescription>

        <div className={`relative flex min-h-[26rem] flex-col justify-between bg-gradient-to-b ${current.accent} p-5`}>
          {/* Top progress bar + close */}
          <div className="space-y-3">
            <div className="flex gap-1.5" role="tablist" aria-label="Wrapped slides">
              {slides.map((slide, idx) => (
                <button
                  key={slide.id}
                  type="button"
                  role="tab"
                  aria-selected={idx === safeIndex}
                  aria-label={`Slide ${idx + 1} of ${slides.length}: ${slide.eyebrow}`}
                  onClick={() => setIndex(idx)}
                  className="group flex h-4 flex-1 items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-full"
                >
                  <span className={`block h-1 w-full rounded-full transition-colors duration-200 ${idx <= safeIndex ? 'bg-foreground' : 'bg-foreground/20'}`} />
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground truncate">
                {current.eyebrow}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 rounded-full [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11"
                onClick={() => onOpenChange(false)}
                aria-label="Close Travel Wrapped"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* Slide body */}
          <div className="my-auto py-6">
            {current.render()}
          </div>

          {/* Controls */}
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/40">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={safeIndex === 0}
              onClick={prev}
              className="[@media(pointer:coarse)]:min-h-11"
            >
              <ChevronLeft className="mr-1 h-4 w-4" aria-hidden="true" />
              Back
            </Button>
            <span className="text-xs tabular-nums text-muted-foreground">
              {safeIndex + 1} / {slides.length}
            </span>
            {safeIndex < slides.length - 1 ? (
              <Button
                type="button"
                size="sm"
                onClick={next}
                className="[@media(pointer:coarse)]:min-h-11"
              >
                Next
                <ChevronRight className="ml-1 h-4 w-4" aria-hidden="true" />
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                onClick={() => onOpenChange(false)}
                className="[@media(pointer:coarse)]:min-h-11"
              >
                Done
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
