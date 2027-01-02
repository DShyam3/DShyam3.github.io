import type { TravelItinerary, TravelTransportKind } from './journal-types';
import {
  aggregateRoutes,
  matchesPeriod,
  filterTransportItems,
  resolveLeg,
  type AggregatedRoute,
  type AggregatedStop,
  type AirportCoordsMap,
  type ResolvedLeg,
  type ResolvedStop,
  type TravelPeriod,
} from './travel-routes';

const EARTH_CIRCUMFERENCE_KM = 40_075;
const MOON_DISTANCE_KM = 384_400;
const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

export interface RankedEntry {
  label: string;
  count: number;
  detail?: string;
}

export interface RhythmBucket {
  key: string;
  label: string;
  count: number;
  distanceKm: number;
}

export interface DelaySummary {
  measuredCount: number;
  onTimeCount: number;
  delayedCount: number;
  totalDelayMinutes: number;
  worstDelay: { leg: ResolvedLeg; minutes: number } | null;
}

export interface TravelExtremes {
  northernmost: ResolvedStop | null;
  southernmost: ResolvedStop | null;
  easternmost: ResolvedStop | null;
  westernmost: ResolvedStop | null;
}

export interface TravelWrappedSummary {
  period: TravelPeriod;
  mode: TravelTransportKind | 'all';
  totalLegs: number;
  mappedLegs: number;
  comparison: { year: number; distanceDeltaKm: number | null; stopDelta: number | null } | null;
  modeCounts: Partial<Record<TravelTransportKind, number>>;
  totalDistanceKm: number;
  earthLaps: number;
  moonPercent: number;
  totalDurationMinutes: number;
  hasEstimatedDuration: boolean;
  uniqueStops: number;
  /** ISO codes of every country a journey began or ended in. */
  countries: string[];
  newStopsUnlocked: ResolvedStop[];
  newCountriesUnlocked: string[];
  routes: AggregatedRoute[];
  stops: AggregatedStop[];
  topRoutes: AggregatedRoute[];
  topStops: AggregatedStop[];
  topCarriers: RankedEntry[];
  topVehicles: RankedEntry[];
  cabinBreakdown: RankedEntry[];
  longestLeg: ResolvedLeg | null;
  shortestLeg: ResolvedLeg | null;
  extremes: TravelExtremes;
  rhythm: RhythmBucket[];
  peakBucket: RhythmBucket | null;
  delays: DelaySummary | null;
}

function periodStartDate(period: TravelPeriod): string | null {
  if (period.kind === 'year') return `${period.year}-01-01`;
  if (period.kind === 'decade') return `${period.decade}-01-01`;
  return null;
}

/** Computes a complete deterministic Travel Wrapped summary for a chosen period and transport mode. */
export function buildTravelWrapped(
  allItems: TravelItinerary[],
  airports: AirportCoordsMap | null,
  options: { period: TravelPeriod; mode?: TravelTransportKind | 'all' },
): TravelWrappedSummary {
  const { period } = options;
  const mode = options.mode ?? 'all';

  const completedAll = filterTransportItems(allItems, { period: { kind: 'all' }, mode, includePlanned: false });
  const inPeriod = filterTransportItems(allItems, { period, mode, includePlanned: false });

  const resolvedAll = completedAll
    .map(item => resolveLeg(item, airports))
    .filter((leg): leg is ResolvedLeg => leg !== null);
  const resolvedPeriod = resolvedAll.filter(leg => matchesPeriod(leg.item.start_date, period));

  const modeCounts: Partial<Record<TravelTransportKind, number>> = {};
  for (const item of inPeriod) {
    if (item.kind === 'flight' || item.kind === 'train' || item.kind === 'ferry' || item.kind === 'bus' || item.kind === 'drive') {
      modeCounts[item.kind] = (modeCounts[item.kind] ?? 0) + 1;
    }
  }

  let totalDistanceKm = 0;
  let totalDurationMinutes = 0;
  let hasEstimatedDuration = false;
  let longestLeg: ResolvedLeg | null = null;
  let shortestLeg: ResolvedLeg | null = null;

  const carrierCounts = new Map<string, number>();
  const vehicleCounts = new Map<string, number>();
  const cabinCounts = new Map<string, number>();

  let measuredDelays = 0;
  let onTimeCount = 0;
  let delayedCount = 0;
  let totalDelayMinutes = 0;
  let worstDelay: { leg: ResolvedLeg; minutes: number } | null = null;

  for (const leg of resolvedPeriod) {
    totalDistanceKm += leg.distanceKm;
    if (leg.durationMinutes !== null) {
      totalDurationMinutes += leg.durationMinutes;
      if (leg.durationEstimated) hasEstimatedDuration = true;
    }
    if (leg.distanceKm > 0) {
      if (!longestLeg || leg.distanceKm > longestLeg.distanceKm) longestLeg = leg;
      if (!shortestLeg || leg.distanceKm < shortestLeg.distanceKm) shortestLeg = leg;
    }
    const carrier = leg.item.carrier?.trim();
    if (carrier) carrierCounts.set(carrier, (carrierCounts.get(carrier) ?? 0) + 1);
    const vehicle = leg.item.vehicle_type?.trim();
    if (vehicle) vehicleCounts.set(vehicle, (vehicleCounts.get(vehicle) ?? 0) + 1);
    const cabin = leg.item.cabin?.trim();
    if (cabin) cabinCounts.set(cabin, (cabinCounts.get(cabin) ?? 0) + 1);

    if (typeof leg.item.delay_minutes === 'number') {
      measuredDelays++;
      const d = leg.item.delay_minutes;
      if (d <= 15) onTimeCount++;
      else {
        delayedCount++;
        totalDelayMinutes += d;
      }
      if (d > 0 && (!worstDelay || d > worstDelay.minutes)) {
        worstDelay = { leg, minutes: d };
      }
    }
  }

  // Also count carrier/vehicle/cabin from unmapped items in the period so nothing is dropped.
  const mappedIds = new Set(resolvedPeriod.map(l => l.item.id));
  for (const item of inPeriod) {
    if (mappedIds.has(item.id)) continue;
    if (typeof item.distance_km === 'number' && item.distance_km > 0) totalDistanceKm += item.distance_km;
    if (typeof item.duration_minutes === 'number' && item.duration_minutes > 0) totalDurationMinutes += item.duration_minutes;
    const carrier = item.carrier?.trim();
    if (carrier) carrierCounts.set(carrier, (carrierCounts.get(carrier) ?? 0) + 1);
    const vehicle = item.vehicle_type?.trim();
    if (vehicle) vehicleCounts.set(vehicle, (vehicleCounts.get(vehicle) ?? 0) + 1);
    const cabin = item.cabin?.trim();
    if (cabin) cabinCounts.set(cabin, (cabinCounts.get(cabin) ?? 0) + 1);
  }

  totalDistanceKm = Math.round(totalDistanceKm);

  const { routes, stops } = aggregateRoutes(resolvedPeriod);
  const countries = new Set<string>();
  const extremes: TravelExtremes = {
    northernmost: null,
    southernmost: null,
    easternmost: null,
    westernmost: null,
  };
  for (const entry of stops) {
    const s = entry.stop;
    if (s.country) countries.add(s.country);
    if (!extremes.northernmost || s.lat > extremes.northernmost.lat) extremes.northernmost = s;
    if (!extremes.southernmost || s.lat < extremes.southernmost.lat) extremes.southernmost = s;
    if (!extremes.easternmost || s.lon > extremes.easternmost.lon) extremes.easternmost = s;
    if (!extremes.westernmost || s.lon < extremes.westernmost.lon) extremes.westernmost = s;
  }

  // New stops & countries unlocked: stops visited in this period that never appeared before periodStart.
  const cutoff = periodStartDate(period);
  const priorStops = new Set<string>();
  const priorCountries = new Set<string>();
  if (cutoff) {
    for (const leg of resolvedAll) {
      if (!leg.item.start_date || leg.item.start_date >= cutoff) continue;
      priorStops.add(leg.origin.key);
      priorStops.add(leg.destination.key);
      if (leg.origin.country) priorCountries.add(leg.origin.country);
      if (leg.destination.country) priorCountries.add(leg.destination.country);
    }
  }
  const newStopsUnlocked = cutoff
    ? stops.map(s => s.stop).filter(s => !priorStops.has(s.key))
    : [];
  const newCountriesUnlocked = cutoff
    ? [...countries].filter(code => !priorCountries.has(code)).sort()
    : [];

  // Rhythm buckets: 12 months for a single year, or chronological years for decade / all-time.
  let rhythm: RhythmBucket[] = [];
  const distanceByItemId = new Map(resolvedPeriod.map(l => [l.item.id, l.distanceKm]));
  if (period.kind === 'year') {
    rhythm = MONTH_LABELS.map((label, idx) => ({
      key: String(idx + 1).padStart(2, '0'),
      label,
      count: 0,
      distanceKm: 0,
    }));
    for (const item of inPeriod) {
      if (!item.start_date || item.start_date.length < 7) continue;
      const monthIdx = Number(item.start_date.slice(5, 7)) - 1;
      if (monthIdx >= 0 && monthIdx < 12) {
        rhythm[monthIdx].count++;
        rhythm[monthIdx].distanceKm += Math.round(distanceByItemId.get(item.id) ?? item.distance_km ?? 0);
      }
    }
  } else {
    const byYear = new Map<number, RhythmBucket>();
    for (const item of inPeriod) {
      if (!item.start_date || item.start_date.length < 4) continue;
      const y = Number(item.start_date.slice(0, 4));
      if (!Number.isFinite(y)) continue;
      const bucket = byYear.get(y) ?? { key: String(y), label: String(y), count: 0, distanceKm: 0 };
      bucket.count++;
      bucket.distanceKm += Math.round(distanceByItemId.get(item.id) ?? item.distance_km ?? 0);
      byYear.set(y, bucket);
    }
    rhythm = [...byYear.entries()].sort(([a], [b]) => a - b).map(([, b]) => b);
  }

  const peakBucket = rhythm.reduce<RhythmBucket | null>(
    (best, bucket) => (bucket.count > 0 && (!best || bucket.count > best.count) ? bucket : best),
    null,
  );

  // Missing endpoints must not turn a partial history into a personal record.
  let comparison: TravelWrappedSummary['comparison'] = null;
  if (period.kind === 'year' && inPeriod.length) {
    const previous = { kind: 'year', year: period.year - 1 } as const;
    const prior = completedAll.filter(item => matchesPeriod(item.start_date, previous));
    if (prior.length) {
      const mapped = new Map(resolvedAll.map(leg => [leg.item.id, leg]));
      const previousStops = new Set<string>();
      let previousDistance = 0;
      let distancesKnown = inPeriod.every(item => mapped.has(item.id) || (item.distance_km ?? 0) > 0);
      let stopsKnown = mappedIds.size === inPeriod.length;
      for (const item of prior) {
        const leg = mapped.get(item.id);
        if (leg) {
          previousStops.add(leg.origin.key);
          previousStops.add(leg.destination.key);
          previousDistance += leg.distanceKm;
        } else {
          stopsKnown = false;
          if (item.distance_km && item.distance_km > 0) previousDistance += item.distance_km;
          else distancesKnown = false;
        }
      }
      comparison = {
        year: previous.year,
        distanceDeltaKm: distancesKnown ? totalDistanceKm - Math.round(previousDistance) : null,
        stopDelta: stopsKnown ? stops.length - previousStops.size : null,
      };
    }
  }

  const rankMap = (map: Map<string, number>): RankedEntry[] =>
    [...map.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 8)
      .map(([label, count]) => ({ label, count }));

  return {
    period,
    mode,
    totalLegs: inPeriod.length,
    mappedLegs: resolvedPeriod.length,
    modeCounts,
    comparison,
    totalDistanceKm,
    earthLaps: Math.round((totalDistanceKm / EARTH_CIRCUMFERENCE_KM) * 100) / 100,
    moonPercent: Math.round((totalDistanceKm / MOON_DISTANCE_KM) * 1000) / 10,
    totalDurationMinutes,
    hasEstimatedDuration,
    uniqueStops: stops.length,
    countries: [...countries].sort(),
    newStopsUnlocked,
    newCountriesUnlocked,
    routes,
    stops,
    topRoutes: routes.slice(0, 8),
    topStops: stops.slice(0, 8),
    topCarriers: rankMap(carrierCounts),
    topVehicles: rankMap(vehicleCounts),
    cabinBreakdown: rankMap(cabinCounts),
    longestLeg,
    shortestLeg,
    extremes,
    rhythm,
    peakBucket,
    delays: measuredDelays > 0
      ? { measuredCount: measuredDelays, onTimeCount, delayedCount, totalDelayMinutes, worstDelay }
      : null,
  };
}
