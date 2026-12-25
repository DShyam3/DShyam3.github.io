import { useMemo } from 'react';
import type { MapWorldHub } from '@/components/dot-matrix/routeOverlay';
import type { JourneyLeg } from './JourneyMap';
import type { useTravelJournal } from './useTravelJournal';
import {
    aggregateRoutes,
    filterTransportItems,
    resolveLeg,
    type AggregatedRoute,
    type AggregatedStop,
    type TravelPeriod,
    type useAirportCoords,
} from './travel-routes';
import type { useWorldPorts } from './world-hubs';
import type { TravelTransportKind } from './journal-types';

export interface CachedCountryItem {
    code: string;
    name: string;
    capitals?: string[];
    capitalLatLng?: [number, number];
}

interface AtlasMapDataInput {
    needWorldAirports: boolean;
    needWorldPorts: boolean;
    showCapitals: boolean;
    allCountries: CachedCountryItem[];
    airportCoords: ReturnType<typeof useAirportCoords>;
    worldPorts: ReturnType<typeof useWorldPorts>;
    showRoutes: boolean;
    journal: ReturnType<typeof useTravelJournal>;
    routePeriodValue: string;
    routeMode: TravelTransportKind | 'all';
    previewTrip: boolean;
    tripId: string;
}

export function useAtlasMapData({ needWorldAirports, needWorldPorts, showCapitals, allCountries, airportCoords, worldPorts, showRoutes, journal, routePeriodValue, routeMode, previewTrip, tripId }: AtlasMapDataInput) {
    const activeWorldHubs = useMemo<MapWorldHub[] | undefined>(() => {
        if (!needWorldAirports && !needWorldPorts && !showCapitals) return undefined;
        const list: MapWorldHub[] = [];
        if (showCapitals) {
            for (const c of allCountries) {
                if (!c.capitalLatLng || !c.capitals?.[0]) continue;
                list.push({
                    id: `cap:${c.code}`,
                    kind: 'capital',
                    name: c.capitals[0],
                    lat: c.capitalLatLng[0],
                    lon: c.capitalLatLng[1],
                });
            }
        }
        if (needWorldAirports && airportCoords) {
            for (const ap of airportCoords.values()) {
                list.push({
                    id: `ap:${ap.code}`,
                    kind: 'airport',
                    name: ap.city ? `${ap.code} · ${ap.city}` : ap.code,
                    code: ap.code,
                    lat: ap.lat,
                    lon: ap.lon,
                });
            }
        }
        if (needWorldPorts && worldPorts) {
            for (const p of worldPorts) {
                list.push({
                    id: p.id,
                    kind: 'port',
                    name: p.name,
                    lat: p.lat,
                    lon: p.lon,
                });
            }
        }
        return list.length ? list : undefined;
    }, [showCapitals, allCountries, needWorldAirports, needWorldPorts, airportCoords, worldPorts]);
    const activeRouteData = useMemo(() => {
        if (!showRoutes) {
            return {
                routes: [] as AggregatedRoute[],
                stops: [] as AggregatedStop[],
                chronological: [] as JourneyLeg[],
            };
        }
        const period: TravelPeriod = routePeriodValue.startsWith('year:')
            ? { kind: 'year', year: Number(routePeriodValue.slice(5)) }
            : routePeriodValue.startsWith('decade:')
                ? { kind: 'decade', decade: Number(routePeriodValue.slice(7)) }
                : { kind: 'all' };
        const filtered = previewTrip
            ? filterTransportItems(journal.data.itinerary, { tripId, includePlanned: true })
            : filterTransportItems(journal.data.itinerary, { period, mode: routeMode });
        const legs = filtered.map(item => resolveLeg(item, airportCoords)).filter((leg): leg is NonNullable<typeof leg> => leg !== null);
        const chronological = [...legs]
            .sort((x, y) => {
                const dx = `${x.item.start_date ?? '9999-99-99'}T${x.item.start_time ?? '00:00'}`;
                const dy = `${y.item.start_date ?? '9999-99-99'}T${y.item.start_time ?? '00:00'}`;
                return dx.localeCompare(dy);
            })
            .map(leg => ({
                key: leg.item.id,
                kind: leg.kind,
                a: leg.origin,
                b: leg.destination,
                distanceKm: leg.distanceKm,
                vehicleType: leg.item.vehicle_type,
                trackPoints: leg.item.track_points ?? null,
                date: leg.item.start_date,
                startTime: leg.item.start_time,
                endTime: leg.item.end_time,
                carrier: leg.item.carrier ?? null,
                serviceNumber: leg.item.service_number ?? null,
                durationMinutes: leg.durationMinutes,
                durationEstimated: leg.durationEstimated,
            }));
        return { ...aggregateRoutes(legs), chronological };
    }, [showRoutes, airportCoords, journal.data.itinerary, routePeriodValue, routeMode, previewTrip, tripId]);
    return { activeWorldHubs, activeRouteData };
}
