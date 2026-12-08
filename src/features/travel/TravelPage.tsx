import { AppShell } from '@/components/layout/AppShell';
import { buildMemberships, countMembers, assertTotals, countPlaces } from '@/features/travel/memberships';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { DotMatrixGlobe } from '@/components/dot-matrix/DotMatrixGlobe';
import { AnimatedNumber } from '@/components/ui/animated-number';
import { useAuth } from '@/contexts/AuthContext';
import { useVisitedCountries } from '@/features/travel/useVisitedCountries';
import { useVisitedCities } from '@/features/travel/useVisitedCities';
import { useCityMap } from '@/features/travel/useCityMap';
import { useState, useCallback, useMemo, useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { CONTINENT_ORDER } from '@/features/travel/continents';
import { useContinentMap, loadCountriesJson } from '@/features/travel/useContinentMap';
import { useIsMobile } from '@/hooks/use-mobile';
import { useMediaQuery } from '@/hooks/use-media-query';
import { FlagStrip } from '@/components/shared/FlagStrip';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { MapPin, Search, X, Loader2, ChevronDown, Plane, Play, Square, Crosshair, Globe } from 'lucide-react';
import { CountryCityPanel, type City } from '@/features/travel/CountryCityPanel';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useWorkspaceInspector } from '@/contexts/WorkspaceInspectorContext';
import { useTravelJournal } from './useTravelJournal';
import { TravelJournalPanel } from './TravelJournalPanel';
import { TravelJournalWorkspace } from './TravelJournalWorkspace';
import { TravelImportDialog } from './TravelImportDialog';
import { TravelBackupDialog } from './TravelBackupDialog';
import { CountryFlagsDialog } from './CountryFlagsDialog';
import { TravelItineraryDetail } from './TravelItineraryDetail';
import { TravelWrappedView } from './TravelWrappedView';
import { countryFlightRows, countryFlightSummary, countryName, useAirportCountries } from './journal-flights';
import {
    aggregateRoutes,
    availableModes,
    availablePeriods,
    filterTransportItems,
    resolveLeg,
    TRANSPORT_LABELS,
    useAirportCoords,
    type AggregatedRoute,
    type AggregatedStop,
    type TravelPeriod,
} from './travel-routes';
import type { MapReplayLeg, MapReplayState, MapWorldHub, RouteHit } from '@/components/dot-matrix/routeOverlay';
import { useWorldPorts } from './world-hubs';
import { cityIdentity, cityKeyPoint, type CityIdentity, type TravelItinerary, type TravelTransportKind } from './journal-types';
import { formatDate } from '@/lib/format-date';
import '@/pages/Index.css';

/** The slice of restcountries.com's shape that `public/countries.json` is read for. */
interface RestCountry {
    cca2: string;
    name: { common: string };
}

// Module-level cache so returning to /travel does not re-fetch /countries.json
// and trigger a second full render after the first paint.
interface CachedCountryItem {
    code: string;
    name: string;
    capitalName?: string;
    capitalLatLng?: [number, number];
}
let cachedAllCountries: CachedCountryItem[] | null = null;


/** The query responsive.css and Index.css use for the side-by-side travel layout. */
const SIDE_BY_SIDE = '(min-width: 1024px) and (min-height: 600px)';
const subscribeSideBySide = (onChange: () => void) => {
    const query = window.matchMedia(SIDE_BY_SIDE);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
};
/** True where the map and the list are stacked down the page rather than side by side. */
function useStackedLayout() {
    return useSyncExternalStore(subscribeSideBySide, () => !window.matchMedia(SIDE_BY_SIDE).matches, () => true);
}

const TravelContent = () => {
    const isMobile = useIsMobile();
    const canHover = useMediaQuery('(hover: hover) and (pointer: fine)');
    const { isAdmin } = useAuth();
    const { target, selectTarget, resetTarget, setDockedDetail } = useWorkspaceInspector();
    const journal = useTravelJournal();
    const [section, setSection] = useState<'places' | 'wrapped' | 'trips'>('places');
    const [showRoutes, setShowRoutes] = useState(false);
    const [showCapitals, setShowCapitals] = useState(true);
    const [worldHubsLayer, setWorldHubsLayer] = useState<'off' | 'airports' | 'ports' | 'both'>('off');
    const [routePeriodValue, setRoutePeriodValue] = useState('all');
    const [routeMode, setRouteMode] = useState<TravelTransportKind | 'all'>('all');
    const [hoveredRoute, setHoveredRoute] = useState<RouteHit | null>(null);
    const [selectedRoute, setSelectedRoute] = useState<RouteHit | null>(null);
    const needWorldAirports = worldHubsLayer === 'airports' || worldHubsLayer === 'both';
    const needWorldPorts = worldHubsLayer === 'ports' || worldHubsLayer === 'both';
    const airportCoords = useAirportCoords(showRoutes || section === 'wrapped' || needWorldAirports);
    const worldPorts = useWorldPorts(needWorldPorts);
    const [allCountries, setAllCountries] = useState<CachedCountryItem[]>(() => cachedAllCountries ?? []);
    const activeWorldHubs = useMemo<MapWorldHub[] | undefined>(() => {
        if (worldHubsLayer === 'off' && !showCapitals) return undefined;
        const list: MapWorldHub[] = [];
        if (showCapitals) {
            for (const c of allCountries) {
                if (!c.capitalLatLng || !c.capitalName) continue;
                list.push({
                    id: `cap:${c.code}`,
                    kind: 'capital',
                    name: c.capitalName,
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
    }, [worldHubsLayer, showCapitals, allCountries, needWorldAirports, needWorldPorts, airportCoords, worldPorts]);
    const routePeriods = useMemo(() => availablePeriods(journal.data.itinerary), [journal.data.itinerary]);
    const routeModes = useMemo(() => availableModes(journal.data.itinerary), [journal.data.itinerary]);
    const completedTransportCount = useMemo(
        () => filterTransportItems(journal.data.itinerary, { period: { kind: 'all' }, mode: 'all', includePlanned: false }).length,
        [journal.data.itinerary],
    );
    const activeRouteData = useMemo(() => {
        if (!showRoutes || !airportCoords) {
            return {
                routes: [] as AggregatedRoute[],
                stops: [] as AggregatedStop[],
                chronological: [] as (MapReplayLeg & {
                    date: string | null;
                    startTime: string | null;
                    endTime: string | null;
                    carrier: string | null;
                    serviceNumber: string | null;
                    durationMinutes: number | null;
                    durationEstimated: boolean;
                })[],
            };
        }
        const period: TravelPeriod = routePeriodValue.startsWith('year:')
            ? { kind: 'year', year: Number(routePeriodValue.slice(5)) }
            : routePeriodValue.startsWith('decade:')
                ? { kind: 'decade', decade: Number(routePeriodValue.slice(7)) }
                : { kind: 'all' };
        const filtered = filterTransportItems(journal.data.itinerary, { period, mode: routeMode, includePlanned: false });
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
    }, [showRoutes, airportCoords, journal.data.itinerary, routePeriodValue, routeMode]);
    const routeStops = useMemo(
        () => (showRoutes ? activeRouteData.stops.map(s => ({ ...s.stop, count: s.count, modes: s.modes })) : undefined),
        [showRoutes, activeRouteData.stops],
    );
    const cancelReplayFollow = useCallback(() => setReplayFollow(false), []);
    const [replaying, setReplaying] = useState(false);
    const [replayFollow, setReplayFollow] = useState(true);
    const [replaySpeed, setReplaySpeed] = useState<1 | 2>(1);
    const [replayCursor, setReplayCursor] = useState<{ legIndex: number; legProgress: number } | null>(null);

    // Stop replay cleanly if routes are turned off or period/mode changes.
    useEffect(() => {
        setReplaying(false);
        setReplayCursor(null);
    }, [showRoutes, routePeriodValue, routeMode]);

    // Chronological journey replay animation (cinematic distance-scaled pacing, zero CPU when stopped).
    useEffect(() => {
        if (!replaying) return;
        const legs = activeRouteData.chronological;
        if (!legs.length) { setReplaying(false); return; }
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const pauseMs = 350 / replaySpeed;
        const legDurations = legs.map(leg => {
            const base = Math.max(2200, Math.min(4400, 2200 + leg.distanceKm * 0.22));
            return base / replaySpeed;
        });
        // Build cumulative timeline slots: [flightDuration, pauseDuration] per leg.
        const slots: { start: number; flightEnd: number; slotEnd: number }[] = [];
        let acc = 0;
        for (const dur of legDurations) {
            slots.push({ start: acc, flightEnd: acc + dur, slotEnd: acc + dur + pauseMs });
            acc += dur + pauseMs;
        }
        const totalMs = acc;

        let rafId = 0;
        let startTime: number | null = null;
        const step = (now: number) => {
            if (startTime === null) startTime = now;
            const elapsed = now - startTime;
            if (elapsed >= totalMs) {
                setReplaying(false);
                setReplayCursor(null);
                return;
            }
            let legIndex = slots.length - 1;
            for (let i = 0; i < slots.length; i++) {
                if (elapsed < slots[i].slotEnd) { legIndex = i; break; }
            }
            const slot = slots[legIndex];
            const raw = Math.max(0, Math.min(1, (elapsed - slot.start) / Math.max(1, slot.flightEnd - slot.start)));
            // Gentle takeoff -> cruise -> landing easing.
            const eased = reducedMotion ? 1 : 0.5 - 0.5 * Math.cos(Math.PI * raw);
            setReplayCursor({ legIndex, legProgress: eased });
            rafId = requestAnimationFrame(step);
        };
        rafId = requestAnimationFrame(step);
        return () => cancelAnimationFrame(rafId);
    }, [replaying, replaySpeed, activeRouteData.chronological]);

    const activeReplayState = useMemo<MapReplayState | null>(() => {
        if (!replaying || !replayCursor || !activeRouteData.chronological.length) return null;
        return {
            legs: activeRouteData.chronological,
            legIndex: replayCursor.legIndex,
            legProgress: replayCursor.legProgress,
            follow: replayFollow,
        };
    }, [replaying, replayCursor, replayFollow, activeRouteData.chronological]);
    const routeByKey = useMemo(() => new Map(activeRouteData.routes.map(r => [r.key, r])), [activeRouteData.routes]);
    const stopByKey = useMemo(() => new Map(activeRouteData.stops.map(s => [s.stop.key, s])), [activeRouteData.stops]);
    const [selectedCity, setSelectedCity] = useState<CityIdentity | null>(null);
    // The inspector shows one journal record at a time: a city or an itinerary item.
    const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
    const selectedItem = selectedItemId ? journal.data.itinerary.find(item => item.id === selectedItemId) : undefined;
    // Bumped on every pick, so choosing the same country or city again turns back to it after a drag.
    const [focusTrigger, setFocusTrigger] = useState(0);
    const selectCity = useCallback((city: CityIdentity) => { setSelectedItemId(null); setSelectedCity(city); setFocusTrigger(prev => prev + 1); }, []);
    const selectItem = useCallback((item: TravelItinerary) => { setSelectedCity(null); setSelectedItemId(item.id); }, []);
    const [importOpen, setImportOpen] = useState(false);
    const [backupOpen, setBackupOpen] = useState(false);
    const [flagsOpen, setFlagsOpen] = useState(false);
    const [countryError, setCountryError] = useState('');
    const { visitedCountries, addCountry, removeCountry } = useVisitedCountries();
    const { askDelete, deleteDialog } = useDeleteConfirm();
    // Removing a country takes its cities with it, so it asks first.
    const confirmRemoveCountry = useCallback(
        (code: string, name: string) =>
            askDelete({
                name,
                title: `Remove ${name}`,
                confirmLabel: 'Remove',
                description: `Remove ${name} from your visited countries? Any cities saved under it go too.`,
                onConfirm: async () => { await removeCountry(code); },
            }),
        [askDelete, removeCountry],
    );
    const visitedCodes = useMemo(
        () => visitedCountries.map(c => c.country_code),
        [visitedCountries],
    );
    const visitedCodeSet = useMemo(
        () => new Set(visitedCodes),
        [visitedCodes],
    );
    const { byCode: continentByCode, totals: continentTotals, sovereignCodes, loading: continentLoading } = useContinentMap();

    // City tracking
    const { visitedCities, citiesByCountry, addCity, removeCity } = useVisitedCities();
    const { loaded: cityMapLoaded, loading: cityMapLoading, loadCityMap, getCitiesForCountry } = useCityMap();
    // The globe turns to the city whose journal is open and marks its dot. A
    // journal-only city has no stored dot, so its key's coordinates stand in.
    const focusedCity = useMemo(() => {
        if (!selectedCity) return null;
        const visited = visitedCities.find(city => cityIdentity(city).city_key === selectedCity.city_key);
        if (visited) return { lat: visited.lat, lon: visited.lon, countryCode: visited.country_code, dotKey: `${visited.dot_col},${visited.dot_row}` };
        const point = cityKeyPoint(selectedCity.city_key);
        return point && { ...point, countryCode: selectedCity.country_code };
    }, [selectedCity, visitedCities]);

    // Stacked (a phone, or a short window) the list follows the map down the
    // page, and every country at once was several screens of scrolling. There
    // each continent folds to one row, its flags showing what is inside.
    const stacked = useStackedLayout();
    const [openSections, setOpenSections] = useState<Set<string>>(() => new Set());
    const toggleSection = useCallback((key: string) => setOpenSections(prev => {
        const next = new Set(prev);
        if (next.has(key)) next.delete(key); else next.add(key);
        return next;
    }), []);


    // Drill-down state: which country is expanded to show cities
    const [selectedCountry, setSelectedCountry] = useState<{
        code: string;
        name: string;
        flagUrl: string;
    } | null>(null);

    // Admin Country Search & world capitals catalogue
    const [countrySearch, setCountrySearch] = useState('');
    const [showCountryResults, setShowCountryResults] = useState(false);

    useEffect(() => {
        if (cachedAllCountries) return;
        let active = true;
        const fetchAll = async () => {
            try {
                const data = await loadCountriesJson();
                const sorted: CachedCountryItem[] = data.map((c) => ({
                    code: c.cca2,
                    name: c.name.common,
                    capitalName: c.capital?.[0],
                    capitalLatLng: c.capitalLatLng,
                })).sort((a, b) => a.name.localeCompare(b.name));
                cachedAllCountries = sorted;
                if (active) setAllCountries(sorted);
            } catch (e) {
                console.error('[Travel] Failed to fetch countries list:', e);
            }
        };
        void fetchAll();
        return () => { active = false; };
    }, []);

    const filteredSearchCountries = useMemo(() => {
        if (!countrySearch.trim()) return [];
        const searchLower = countrySearch.trim().toLowerCase();
        return allCountries.filter(c => 
            c.name.toLowerCase().includes(searchLower) || c.code.toLowerCase().includes(searchLower)
        ).sort((a, b) => Number(b.name.toLowerCase() === searchLower || b.code.toLowerCase() === searchLower) - Number(a.name.toLowerCase() === searchLower || a.code.toLowerCase() === searchLower) || a.name.localeCompare(b.name));
    }, [countrySearch, allCountries]);


    // Cyprus, Luxembourg and other small places have no dots on the map grid,
    // so the globe turns to the largest city instead, once the city map is in.
    const focusedCountryPoint = useMemo(() => {
        if (!selectedCountry) return null;
        const cities = getCitiesForCountry(selectedCountry.code);
        const largest = cities.reduce<(typeof cities)[number] | null>((best, city) => !best || city.pop > best.pop ? city : best, null);
        return largest && { lat: largest.lat, lon: largest.lon };
    }, [selectedCountry, getCitiesForCountry]);

    // City markers come from visited rows. Load the place catalogue for country drill-down.
    useEffect(() => {
        if (selectedCountry && !cityMapLoaded) {
            loadCityMap();
        }
    }, [selectedCountry, cityMapLoaded, loadCityMap]);

    // The airport table is wanted only where a flight's airports or a country's flights are shown.
    const airports = useAirportCountries(Boolean(selectedCountry || selectedItem?.kind === 'flight') && journal.data.itinerary.some(item => item.kind === 'flight'));

    // What the inspector holds, read by the effect below without re-running it on every selection.
    const inspectorTargetId = useRef<string | null>(null);
    useEffect(() => { inspectorTargetId.current = target?.id ?? null; }, [target]);
    // The country this page last put in the inspector. A data refresh updates it in place,
    // but never reopens a column the visitor has closed.
    const shownCountry = useRef<string | null>(null);

    // Sync selected country into the 3rd-column WorkspaceInspector. Places only:
    // the country belongs to the map, and Trips has its own selections.
    useEffect(() => {
        if (selectedCity || selectedItem) { shownCountry.current = null; return; }
        if (section !== 'places' || !selectedCountry) {
            shownCountry.current = null;
            resetTarget();
            return;
        }
        const id = `travel-country-${selectedCountry.code}`;
        if (shownCountry.current === selectedCountry.code && inspectorTargetId.current !== id) return;
        shownCountry.current = selectedCountry.code;
        const citiesForCountry = visitedCities.filter(
            (c) => c.country_code === selectedCountry.code,
        );
        const continent = continentByCode[selectedCountry.code];
        const unMember = sovereignCodes.has(selectedCountry.code);
        // Read from airport codes, so it waits on the airport table and covers flights only.
        const flightRows = airports ? countryFlightRows(countryFlightSummary(journal.data.itinerary, selectedCountry.code, airports)) : [];

        selectTarget({
            id,
            eyebrow: 'Selected Country',
            title: selectedCountry.name,
            summary:
                citiesForCountry.length > 0
                    ? `Logged cities: ${citiesForCountry.map((c) => c.city_name).join(', ')}`
                    : 'No individual cities logged yet for this country.',
            rows: [
                { label: 'ISO Code', value: selectedCountry.code, tone: 'accent' },
                ...(continent ? [{ label: 'Continent', value: continent }] : []),
                {
                    label: 'Status',
                    value: unMember ? 'UN Member State' : 'Territory / Dependency',
                    tone: 'sky',
                },
                {
                    label: 'Cities logged',
                    value: `${citiesForCountry.length} cities`,
                    tone: 'amber',
                },
                ...flightRows,
            ],
        });
    }, [
        section,
        selectedCountry,
        selectedCity,
        selectedItem,
        airports,
        journal.data.itinerary,
        visitedCities,
        visitedCountries,
        continentByCode,
        sovereignCodes,
        selectTarget,
        resetTarget,
    ]);

    // Split: sovereign UN states vs territories/dependencies
    const sovereignVisited = visitedCountries.filter(c => sovereignCodes.size === 0 || sovereignCodes.has(c.country_code));
    const territoryVisited = visitedCountries.filter(c => sovereignCodes.size > 0 && !sovereignCodes.has(c.country_code));

    // The headline counts everything visitable -- every country and territory
    // in the dataset -- with UN membership shown per row instead. The About
    // page's Travelled to card shows the same figure from the same helper.
    const places = countPlaces(visitedCodes, continentByCode);
    const placesPercent = Math.round((places.visited / places.total) * 100);

    // Counts against the bodies that publish a membership list. See
    // memberships.ts -- FIFA and the IOC do not count countries the way ISO
    // does, and the differences are documented there rather than guessed at.
    const [showStats, setShowStats] = useState(false);
    const memberships = useMemo(() => buildMemberships(sovereignCodes), [sovereignCodes]);
    const membershipStats = useMemo(
        () =>
            memberships.map((body) => ({
                body,
                visited: countMembers(body, visitedCodes, citiesByCountry),
            })),
        [memberships, visitedCodes, citiesByCountry],
    );

    // A wrong list would produce a confident but false percentage, so say so.
    useEffect(() => {
        if (sovereignCodes.size === 0) return;
        const problems = assertTotals(memberships);
        if (problems.length) console.error('[Travel] membership totals:', problems);
    }, [memberships, sovereignCodes.size]);

    const [hovered, setHovered] = useState<{ code: string; name: string; flagUrl: string; dotKey?: string | null } | null>(null);

    const handleCountryHover = useCallback((
        code: string | null,
        name: string | null,
        flagUrl: string | null,
        dotKey?: string | null
    ) => {
        setHovered(code && name && flagUrl ? { code, name, flagUrl, dotKey } : null);
    }, []);

    const visitedCitiesForMap = useMemo(
        () => visitedCities.map(c => ({ lat: c.lat, lon: c.lon, countryCode: c.country_code, name: c.city_name })),
        [visitedCities],
    );

    const tooltipText = useMemo(() => {
        if (replaying) {
            const periodTag = routePeriodValue.startsWith('year:')
                ? routePeriodValue.slice(5)
                : routePeriodValue.startsWith('decade:')
                    ? `${routePeriodValue.slice(7)}S`
                    : 'ALL TIME';
            return `REPLAYING · ${periodTag}`;
        }
        if (showRoutes && hoveredRoute) {
            if (hoveredRoute.type === 'route') {
                const route = routeByKey.get(hoveredRoute.key);
                if (route) return `${route.a.code} — ${route.b.code} · ${Math.round(route.distanceKm).toLocaleString('en-GB')} KM · ${route.count}×`;
            } else {
                const entry = stopByKey.get(hoveredRoute.key);
                if (entry) return `${entry.stop.label.toUpperCase()} · ${entry.count} ${entry.count === 1 ? 'LEG' : 'LEGS'}`;
            }
        }
        if (!hovered) return selectedCountry ? `${selectedCountry.name.toUpperCase()} · SELECTED` : canHover ? 'HOVER TO EXPLORE' : 'TAP TO EXPLORE';
        return hovered.name.toUpperCase();
    }, [replaying, routePeriodValue, showRoutes, hoveredRoute, routeByKey, stopByKey, hovered, canHover, selectedCountry]);

    const handleRouteClick = useCallback((hit: RouteHit) => {
        setSelectedRoute(hit);
        setSelectedCity(null);
        setSelectedItemId(null);
        if (hit.type === 'route') {
            const route = routeByKey.get(hit.key);
            if (!route) return;
            const carriers = [...new Set(route.items.map(i => i.carrier).filter(Boolean))];
            const dates = route.items.map(i => i.start_date).filter((d): d is string => Boolean(d)).sort();
            selectTarget({
                id: `travel-route-${route.key}`,
                eyebrow: 'Selected Route',
                title: `${route.a.code} — ${route.b.code}`,
                summary: `${route.a.label} ↔ ${route.b.label}`,
                rows: [
                    { label: 'Journeys', value: `${route.count}`, tone: 'sky' },
                    { label: 'Distance (one way)', value: `${Math.round(route.distanceKm).toLocaleString('en-GB')} km` },
                    { label: 'Total distance', value: `${Math.round(route.totalDistanceKm).toLocaleString('en-GB')} km`, tone: 'amber' },
                    ...(carriers.length ? [{ label: 'Carriers', value: carriers.join(', ') }] : []),
                    ...(dates.length ? [{ label: 'Dates', value: dates.length === 1 ? dates[0] : `${dates[0]} — ${dates[dates.length - 1]}` }] : []),
                ],
            });
        } else {
            const entry = stopByKey.get(hit.key);
            if (!entry) return;
            const dates = entry.items.map(i => i.start_date).filter((d): d is string => Boolean(d)).sort();
            selectTarget({
                id: `travel-stop-${entry.stop.key}`,
                eyebrow: 'Airport / Stop',
                title: entry.stop.label,
                summary: `${entry.count} departures & arrivals recorded.`,
                rows: [
                    { label: 'Code', value: entry.stop.code, tone: 'accent' },
                    { label: 'Departures & arrivals', value: `${entry.count}`, tone: 'sky' },
                    ...(dates.length ? [{ label: 'Span', value: dates.length === 1 ? dates[0] : `${dates[0]} — ${dates[dates.length - 1]}` }] : []),
                ],
            });
        }
    }, [routeByKey, stopByKey, selectTarget]);

    // Group SOVEREIGN visited countries by continent
    const byContinent = useMemo(() => {
        const groups: Record<string, typeof visitedCountries> = {};
        for (const country of sovereignVisited) {
            const continent = continentByCode[country.country_code] ?? 'Other';
            if (!groups[continent]) groups[continent] = [];
            groups[continent].push(country);
        }
        for (const c of Object.keys(groups)) {
            groups[c].sort((a, b) => a.country_name.localeCompare(b.country_name));
        }
        return groups;
    }, [sovereignVisited, continentByCode]);

    const continentsWithData = CONTINENT_ORDER.filter(c => byContinent[c]?.length > 0);
    const extraContinents = Object.keys(byContinent).filter(
        c => !CONTINENT_ORDER.includes(c) && byContinent[c]?.length > 0
    );
    const allContinentsToShow = [...continentsWithData, ...extraContinents];

    // Territories sorted alphabetically
    const territoriesSorted = [...territoryVisited].sort((a, b) =>
        a.country_name.localeCompare(b.country_name)
    );

    /**
     * Adding a city implies having been to the country -- you cannot have
     * visited Lisbon without visiting Portugal -- so the country is recorded
     * too if it is not already.
     */
    const handleAddCity = useCallback(
        async (city: City): Promise<void> => {
            if (!selectedCountry) return;
            if (!visitedCodes.includes(selectedCountry.code)) {
                await addCountry(selectedCountry.code, selectedCountry.name);
            }
            await addCity(
                selectedCountry.code,
                city.city_name,
                city.lat,
                city.lon,
                city.dot_col,
                city.dot_row,
            );
        },
        [selectedCountry, visitedCodes, addCountry, addCity],
    );

    /**
     * Adding a country almost always means there is a city to add with it, so
     * this drops straight into that country's city list rather than leaving
     * the row sitting there with no detail.
     */
    const handleAddCountry = useCallback(async (country: { code: string; name: string }) => {
        setCountryError('');
        if (!visitedCodes.includes(country.code) && !await addCountry(country.code, country.name)) {
            setCountryError('Could not mark this country visited. Please try again.');
        }
    }, [addCountry, visitedCodes]);

    // Handle clicking a country row to drill into cities
    const handleCountryClick = useCallback((code: string, name: string) => {
        const flagUrl = `https://flagcdn.com/w80/${code.toLowerCase()}.png`;
        setSelectedCity(null);
        setSelectedItemId(null);
        setDockedDetail(null);
        setCountrySearch('');
        setShowCountryResults(false);
        setSelectedCountry({ code, name, flagUrl });
        setFocusTrigger(prev => prev + 1);
        // Choosing a country, even the same one again, always opens its details.
        shownCountry.current = null;
    }, [setDockedDetail]);

    const onGlobeCountryClick = useCallback((code: string, name: string) => {
        handleCountryClick(code, name);
    }, [handleCountryClick]);

    const handleCityPanelBack = useCallback(() => {
        const code = selectedCountry?.code;
        // Its row is about to take focus, so a folded section is opened first;
        // otherwise focus fell to the page when the country was picked on the map.
        if (code) {
            const section = sovereignCodes.size === 0 || sovereignCodes.has(code) ? (continentByCode[code] ?? 'Other') : 'territories';
            setOpenSections(prev => prev.has(section) ? prev : new Set(prev).add(section));
        }
        setSelectedCity(null);
        setSelectedItemId(null);
        setDockedDetail(null);
        setSelectedCountry(null);
        requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-country="${code}"]`)?.focus());
    }, [selectedCountry, setDockedDetail, sovereignCodes, continentByCode]);

    const journalCities = useMemo(() => [...new Map([
        ...visitedCities.map(cityIdentity), ...journal.data.visits, ...journal.data.memories,
    ].map(city => [city.city_key, { city_key: city.city_key, city_name: city.city_name, country_code: city.country_code }])).values()], [visitedCities, journal.data.visits, journal.data.memories]);

    useEffect(() => {
        if (!selectedCity) return;
        setDockedDetail({
            id: `travel-city-${selectedCity.city_key}`,
            eyebrow: 'City journal', title: selectedCity.city_name,
            onClose: () => setSelectedCity(null),
            node: <TravelJournalPanel key={selectedCity.city_key} city={selectedCity} journal={journal} isAdmin={isAdmin} legacyVisited={visitedCities.some(c => cityIdentity(c).city_key === selectedCity.city_key)} />,
        });
    }, [selectedCity, journal, isAdmin, visitedCities, setDockedDetail]);
    useEffect(() => {
        if (!selectedItemId) return;
        // Removed elsewhere, e.g. in another tab: nothing is left to show, and a
        // restore that brings the same id back must not reopen it unasked.
        if (!selectedItem) { if (!journal.loading) { setSelectedItemId(null); setDockedDetail(null); } return; }
        setDockedDetail({
            id: `travel-item-${selectedItem.id}`,
            eyebrow: ({ flight: 'Flight', train: 'Train', stay: 'Stay', activity: 'Activity' } as const)[selectedItem.kind], title: selectedItem.title,
            onClose: () => setSelectedItemId(null),
            node: <TravelItineraryDetail key={selectedItem.id} item={selectedItem} journal={journal} isAdmin={isAdmin} airports={airports} onDeleted={() => {
                setSelectedItemId(null);
                setDockedDetail(null);
                // The row and its detail are gone, so focus would fall to the page body.
                requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-travel-heading]')?.focus());
            }} />,
        });
    }, [selectedItemId, selectedItem, journal, isAdmin, airports, setDockedDetail]);
    useEffect(() => () => setDockedDetail(null), [setDockedDetail]);

    const renderCountryRow = (country: (typeof visitedCountries)[number], showUn: boolean) => {
        const flag = country.flag_url || `https://flagcdn.com/w80/${country.country_code.toLowerCase()}.png`;
        const isHighlighted = (selectedCountry?.code || hovered?.code) === country.country_code;
        const cityCount = citiesByCountry[country.country_code]?.length ?? 0;
        return (
            <li
                key={country.country_code}
                className={`travel-country-row${isHighlighted ? ' travel-country-row--active' : ''}`}
                data-country={country.country_code}
                role="button"
                tabIndex={0}
                aria-label={`Explore ${country.country_name}`}
                onKeyDown={(event) => {
                    if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); handleCountryClick(country.country_code, country.country_name); }
                }}
                onClick={() => handleCountryClick(country.country_code, country.country_name)}
                style={{ cursor: 'pointer' }}
            >
                <div className="travel-flag">
                    <img src={flag} alt={`${country.country_name} flag`} className="travel-flag-img"
                        onError={(e) => { (e.target as HTMLImageElement).src = `https://flagcdn.com/w80/${country.country_code.toLowerCase()}.png`; }}
                    />
                </div>
                <span className="travel-country-name">{country.country_name}</span>
                {/* Fixed-width columns, always rendered, so the UN marker
                    and the city count line up whether or not either is set. */}
                <span className="travel-un-col">
                    {showUn && sovereignCodes.has(country.country_code) && (
                        <span className="travel-un-badge" title="UN member or observer state">UN</span>
                    )}
                </span>
                <span className="travel-city-col">
                    {cityCount > 0 && (
                        <>
                            <MapPin className="w-2.5 h-2.5" />
                            {cityCount}
                        </>
                    )}
                </span>
                {isAdmin && (
                    <button
                        className="travel-remove-btn"
                        onClick={(e) => { e.stopPropagation(); confirmRemoveCountry(country.country_code, country.country_name); }}
                        title={`Remove ${country.country_name}`}
                    >
                        <X className="w-3 h-3" />
                    </button>
                )}
            </li>
        );
    };

    const renderSection = (key: string, label: ReactNode, stats: string, countries: typeof visitedCountries, showUn: boolean) => {
        const territory = key === 'territories';
        const sectionClass = `travel-continent-section${territory ? ' travel-territories-section' : ''}`;
        const labelClass = `travel-continent-name${territory ? ' travel-territories-label' : ''}`;
        if (!stacked) {
            return (
                <div key={key} className={sectionClass}>
                    <div className="travel-continent-header">
                        <span className={labelClass}>{label}</span>
                        <span className="travel-continent-stats">{stats}</span>
                    </div>
                    <ul className="travel-country-list">{countries.map(country => renderCountryRow(country, showUn))}</ul>
                </div>
            );
        }
        const open = openSections.has(key);
        const listId = `travel-section-${key.replace(/\W+/g, '-').toLowerCase()}`;
        return (
            <div key={key} className={sectionClass}>
                <button type="button" className="travel-continent-header travel-continent-toggle" aria-expanded={open} aria-controls={listId} onClick={() => toggleSection(key)}>
                    <span className={labelClass}>{label}</span>
                    {!open && <FlagStrip codes={countries.map(country => country.country_code)} className="travel-continent-flags" />}
                    <span className="travel-continent-stats">{stats}</span>
                    <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform${open ? ' rotate-180' : ''}`} aria-hidden="true" />
                </button>
                {open && <ul id={listId} className="travel-country-list">{countries.map(country => renderCountryRow(country, showUn))}</ul>}
            </div>
        );
    };

    return (
        <AppShell title="Travel" subtitle="Where I've been" layout={section === 'places' ? 'workspace' : 'content'}>
            <div className="flex-1 min-h-0 flex flex-col">
                <div className="flex-1 min-h-0 flex flex-col px-4 md:px-0 py-4">

                    <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
                        <div className="flex flex-wrap gap-1" aria-label="Travel view">
                            <Button variant={section === 'places' ? 'secondary' : 'ghost'} aria-pressed={section === 'places'} onClick={() => setSection('places')}>
                                <DotMatrixText text="Places" size="ui" wrap={false} />
                            </Button>
                            <Button variant={section === 'wrapped' ? 'secondary' : 'ghost'} aria-pressed={section === 'wrapped'} onClick={() => setSection('wrapped')}>
                                <DotMatrixText text="Wrapped" size="ui" wrap={false} />
                            </Button>
                            <Button variant={section === 'trips' ? 'secondary' : 'ghost'} aria-pressed={section === 'trips'} onClick={() => setSection('trips')}>
                                <DotMatrixText text="Trips & memories" size="ui" wrap={false} />
                            </Button>
                        </div>
                        {isAdmin && <div className="flex flex-wrap gap-2">
                            <Button size="sm" variant="outline" disabled={journal.loading || !!journal.error} onClick={() => setImportOpen(true)}>
                                <DotMatrixText text="Import itinerary" size="ui" wrap={false} />
                            </Button>
                            <Button size="sm" variant="ghost" disabled={journal.loading || !!journal.error} onClick={() => setBackupOpen(true)}>
                                <DotMatrixText text="Backup & restore" size="ui" wrap={false} />
                            </Button>
                        </div>}
                    </div>
                    {section === 'wrapped' ? (
                        <TravelWrappedView
                            itinerary={journal.data.itinerary}
                            airports={airportCoords}
                            isAdmin={isAdmin}
                            busy={journal.busy}
                            onOpenImport={() => setImportOpen(true)}
                            onSetCompletedFlightsPublic={journal.setCompletedFlightsPublic}
                        />
                    ) : section === 'trips' ? <TravelJournalWorkspace journal={journal} isAdmin={isAdmin} cities={journalCities} onSelectCity={selectCity} selectedItemId={selectedItem ? selectedItem.id : null} onSelectItem={selectItem} /> : <>
                    {/* WHERE I'VE BEEN */}
                    <div className="w-full flex-1 min-h-0 flex flex-col">
                        <div className="travel-layout">

                            {/* LEFT — title above, country list in card below */}
                            <div className="travel-sidebar-col">
                                {/* Title + counter + percentage — every country and territory */}
                                <div className="travel-sidebar-labels">
                                    <DotMatrixText
                                        text="WHERE I'VE BEEN  "
                                        size={isMobile ? "xs" : "sm"}
                                        wrap={false}
                                        className="text-muted-foreground whitespace-nowrap"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setFlagsOpen(true)}
                                        className="ui-hit-area relative inline-flex items-center rounded text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                        aria-label={`Browse all ${places.total} countries, flags, and capitals (${places.visited} visited)`}
                                    >
                                        <DotMatrixText
                                            text={`${places.visited}/${places.total}`}
                                            size={isMobile ? "xs" : "sm"}
                                            wrap={false}
                                            className="whitespace-nowrap"
                                        />
                                    </button>
                                    <DotMatrixText
                                        text={`${placesPercent}%`}
                                        size={isMobile ? "xs" : "sm"}
                                        wrap={false}
                                        className="text-muted-foreground whitespace-nowrap"
                                    />
                                    <button
                                        onClick={() => setShowStats((v) => !v)}
                                        className="ml-1 text-muted-foreground hover:text-foreground transition-colors"
                                        aria-expanded={showStats}
                                        aria-label="Membership breakdown"
                                    >
                                        <ChevronDown
                                            className={`h-3.5 w-3.5 transition-transform ${showStats ? 'rotate-180' : ''}`}
                                        />
                                    </button>
                                </div>

                                {showStats && (
                                    <div className="rounded-lg border border-border bg-card/60 px-3 py-2 space-y-2">
                                        {/* Say where the headline denominator comes from, since
                                            250 is not a number anyone recognises on sight. */}
                                        <div className="flex items-baseline justify-between gap-3 pb-2 border-b border-border/50">
                                            <span
                                                className="text-xs text-muted-foreground"
                                                title="Every country and territory with an ISO 3166-1 alpha-2 code, including dependencies like Gibraltar and Hong Kong, plus Kosovo."
                                            >
                                                ISO 3166-1
                                            </span>
                                            <span className="text-xs tabular-nums">
                                                <AnimatedNumber value={places.visited} />/{places.total}
                                                <span className="text-muted-foreground ml-2">
                                                    <AnimatedNumber value={placesPercent} suffix="%" />
                                                </span>
                                            </span>
                                        </div>
                                        {membershipStats.map(({ body, visited }) => (
                                            <div key={body.key} className="flex items-baseline justify-between gap-3">
                                                <span className="text-xs text-muted-foreground" title={body.note}>
                                                    {body.label}
                                                </span>
                                                <span className="text-xs tabular-nums">
                                                    <AnimatedNumber value={visited} />/{body.total}
                                                    <span className="text-muted-foreground ml-2">
                                                        <AnimatedNumber value={Math.round((visited / body.total) * 100)} suffix="%" />
                                                    </span>
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {/* Country list card — sectioned by continent  OR  City drill-down panel */}
                                <aside className="travel-sidebar">
                                    {selectedCountry ? (
                                        /* City drill-down for selected country */
                                        <CountryCityPanel
                                            countryCode={selectedCountry.code}
                                            countryName={selectedCountry.name}
                                            flagUrl={selectedCountry.flagUrl}
                                            cities={cityMapLoaded ? getCitiesForCountry(selectedCountry.code).map((c) => ({
                                                id: `${c.lat},${c.lon}`,
                                                city_name: c.name,
                                                country_code: selectedCountry.code,
                                                dot_col: c.dot[0],
                                                dot_row: c.dot[1],
                                                lat: c.lat,
                                                lon: c.lon
                                            })) : []}
                                            visitedCities={citiesByCountry[selectedCountry.code] ?? []}
                                            isAdmin={isAdmin}
                                            onAddCity={(city) => handleAddCity(city)}
                                            onRemoveCity={async (id: string) => { await removeCity(Number(id)); }}
                                            onBack={handleCityPanelBack}
                                            onSelectCity={(city) => selectCity(cityIdentity(city))}
                                            journalCities={journalCities.filter(city => city.country_code === selectedCountry.code)}
                                            onSelectJournalCity={selectCity}
                                            countryVisited={visitedCodes.includes(selectedCountry.code)}
                                            onMarkCountryVisited={() => { void handleAddCountry(selectedCountry); }}
                                            countryError={countryError}
                                        />
                                    ) : (
                                        <>
                                            {!selectedCountry && (
                                                <div className="p-3 border-b border-border/30 relative bg-muted/10">
                                                    <div className="relative">
                                                        <Search className="pointer-events-none absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                                        <Input
                                                            type="text"
                                                            placeholder="SEARCH COUNTRIES..."
                                                            aria-label="Search countries"
                                                            className="pl-8 h-8 text-xs uppercase bg-background"
                                                            value={countrySearch}
                                                            onChange={(e) => {
                                                                setCountrySearch(e.target.value);
                                                                setShowCountryResults(true);
                                                            }}
                                                            onFocus={() => setShowCountryResults(true)}
                                                        />
                                                    </div>

                                                    {showCountryResults && countrySearch.trim() && filteredSearchCountries.length === 0 && <p role="status" className="p-2 text-xs text-muted-foreground">No matching countries. Your visited map is unchanged.</p>}
                                                    {showCountryResults && filteredSearchCountries.length > 0 && (
                                                        <div className="absolute top-full left-3 right-3 bg-popover border rounded-md shadow-lg z-50 mt-1 max-h-48 overflow-y-auto">
                                                            {filteredSearchCountries.map((country) => (
                                                                <button
                                                                    key={country.code}
                                                                    className={`w-full text-left px-3 py-2 text-xs hover:bg-accent flex items-center justify-between gap-2 ${visitedCodes.includes(country.code) ? 'bg-muted/50 text-muted-foreground' : ''}`}
                                                                    onClick={() => handleCountryClick(country.code, country.name)}
                                                                >
                                                                    <span className="flex items-center gap-2 uppercase">
                                                                        <img 
                                                                            src={`https://flagcdn.com/w40/${country.code.toLowerCase()}.png`} 
                                                                            className="w-4 h-2.5 object-cover rounded-[1px]" 
                                                                            alt=""
                                                                        />
                                                                        {country.name}
                                                                        {/* The list is every country and territory -- the ones
                                                                            that count toward the x/195 stat are marked. */}
                                                                        {sovereignCodes.has(country.code) ? (
                                                                            <span className="text-xs px-1 py-px rounded bg-secondary text-muted-foreground normal-case">
                                                                                UN
                                                                            </span>
                                                                        ) : (
                                                                            <span className="text-xs text-muted-foreground normal-case">
                                                                                territory
                                                                            </span>
                                                                        )}
                                                                    </span>
                                                                    <span className="shrink-0">{visitedCodes.includes(country.code) ? '✓ Visited' : 'Not visited'}</span>
                                                                </button>
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                            )}

                                            {continentLoading ? (
                                                <div className="travel-sidebar-empty">
                                                    <span>Loading…</span>
                                                </div>
                                            ) : (
                                                <>
                                                    {allContinentsToShow.map(continent => {
                                                        const countries = byContinent[continent];
                                                        const total = continentTotals[continent];
                                                        const stats = typeof total === 'number'
                                                            ? `${countries.length}/${total} · ${Math.round((countries.length / total) * 100)}%`
                                                            : `${countries.length}/?`;
                                                        return renderSection(continent, <DotMatrixText text={continent.toUpperCase()} size="xs" />, stats, countries, true);
                                                    })}

                                                    {/* Territories section — shown but never counted in stats */}
                                                    {territoriesSorted.length > 0 && renderSection(
                                                        'territories',
                                                        <DotMatrixText text="TERRITORIES AND DEPENDENCIES" size="xs" />,
                                                        `${territoriesSorted.length} visited`,
                                                        territoriesSorted,
                                                        false,
                                                    )}
                                                </>
                                            )}
                                        </>
                                    )}
                                </aside>
                            </div>

                            {/* RIGHT — centred tooltip above map */}
                            <div className="travel-map-col">

                                {/* Dot-matrix tooltip — fixed single-line height so hover never shifts the map */}
                                <div className="travel-dot-tooltip">
                                    <span className="travel-tooltip-label" title={tooltipText}>
                                        <DotMatrixText
                                            text={tooltipText}
                                            size="sm"
                                            wrap={false}
                                            className={hovered
                                                ? (visitedCodes.includes(hovered.code) ? 'text-chart-4' : 'text-muted-foreground')
                                                : 'text-muted-foreground'
                                            }
                                        />
                                    </span>
                                    {hovered && (
                                        <img
                                            src={hovered.flagUrl}
                                            alt={hovered.name}
                                            className="travel-tooltip-flag"
                                            onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                                        />
                                    )}
                                    {hovered && !canHover && (
                                        <button
                                            type="button"
                                            className="travel-tooltip-open t-press"
                                            onClick={() => {
                                                const countryName = allCountries.find(c => c.code === hovered.code)?.name
                                                    ?? visitedCountries.find(c => c.country_code === hovered.code)?.country_name
                                                    ?? hovered.name;
                                                handleCountryClick(hovered.code, countryName);
                                            }}
                                            aria-label={`Open ${hovered.name}`}
                                        >
                                            Open
                                        </button>
                                    )}
                                </div>

                                <div className="flex flex-wrap items-center justify-end gap-2 pb-2">
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant={showCapitals ? 'secondary' : 'outline'}
                                        aria-pressed={showCapitals}
                                        onClick={() => setShowCapitals(prev => !prev)}
                                        className="h-7 gap-1 px-2 text-xs [@media(pointer:coarse)]:min-h-11"
                                    >
                                        <span
                                            aria-hidden="true"
                                            className="inline-block h-2 w-2 rounded-full bg-violet-500"
                                        />
                                        Capitals
                                    </Button>
                                    <Select value={worldHubsLayer} onValueChange={v => setWorldHubsLayer(v as 'off' | 'airports' | 'ports' | 'both')}>
                                        <SelectTrigger aria-label="World transport hubs layer" className="h-7 w-auto min-w-[7rem] px-2 text-xs [@media(pointer:coarse)]:min-h-11">
                                            <Globe className="mr-1 h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="off">Hubs: Off</SelectItem>
                                            <SelectItem value="airports">World airports</SelectItem>
                                            <SelectItem value="ports">World ports</SelectItem>
                                            <SelectItem value="both">Airports &amp; ports</SelectItem>
                                        </SelectContent>
                                    </Select>
                                    {completedTransportCount > 0 && (
                                        <>
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant={showRoutes ? 'secondary' : 'outline'}
                                                aria-pressed={showRoutes}
                                                onClick={() => {
                                                    setShowRoutes(prev => !prev);
                                                    setSelectedRoute(null);
                                                    setHoveredRoute(null);
                                                }}
                                                className="h-7 px-3 text-xs [@media(pointer:coarse)]:min-h-11"
                                            >
                                                <Plane className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                                                Routes{showRoutes ? ` · ${activeRouteData.routes.length}` : ''}
                                            </Button>
                                            {showRoutes && (
                                                <Select value={routePeriodValue} onValueChange={setRoutePeriodValue}>
                                                    <SelectTrigger aria-label="Route period" className="h-7 w-auto min-w-[6.5rem] px-2 text-xs [@media(pointer:coarse)]:min-h-11">
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        <SelectItem value="all">All time</SelectItem>
                                                        {routePeriods.decades.map(d => (
                                                            <SelectItem key={`decade:${d}`} value={`decade:${d}`}>{d}s</SelectItem>
                                                        ))}
                                                        {routePeriods.years.map(y => (
                                                            <SelectItem key={`year:${y}`} value={`year:${y}`}>{y}</SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            )}
                                            {showRoutes && routeModes.length > 1 && (
                                                <Select value={routeMode} onValueChange={v => setRouteMode(v as TravelTransportKind | 'all')}>
                                                    <SelectTrigger aria-label="Route transport mode" className="h-7 w-auto min-w-[6rem] px-2 text-xs [@media(pointer:coarse)]:min-h-11">
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        <SelectItem value="all">All modes</SelectItem>
                                                        {routeModes.map(m => (
                                                            <SelectItem key={m} value={m}>{TRANSPORT_LABELS[m]}</SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            )}
                                            {showRoutes && activeRouteData.chronological.length > 0 && (
                                                <>
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant={replaying ? 'default' : 'outline'}
                                                        onClick={() => {
                                                            if (replaying) {
                                                                setReplaying(false);
                                                                setReplayCursor(null);
                                                            } else {
                                                                setSelectedRoute(null);
                                                                setHoveredRoute(null);
                                                                setReplayFollow(true);
                                                                setReplaying(true);
                                                            }
                                                        }}
                                                        className="h-7 px-3 text-xs [@media(pointer:coarse)]:min-h-11"
                                                        aria-label={replaying ? 'Stop journey replay' : 'Replay journeys in chronological order'}
                                                    >
                                                        {replaying ? <Square className="mr-1 h-3 w-3" aria-hidden="true" /> : <Play className="mr-1 h-3 w-3" aria-hidden="true" />}
                                                        {replaying ? 'Stop' : 'Replay'}
                                                    </Button>
                                                    {replaying && (
                                                        <>
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                variant={replayFollow ? 'secondary' : 'outline'}
                                                                aria-pressed={replayFollow}
                                                                onClick={() => setReplayFollow(v => !v)}
                                                                className="h-7 px-2 text-xs [@media(pointer:coarse)]:min-h-11"
                                                                title={replayFollow ? 'Following plane — click to switch to free camera' : 'Free camera — click to zoom in and follow plane'}
                                                            >
                                                                <Crosshair className="mr-1 h-3 w-3" aria-hidden="true" />
                                                                Follow
                                                            </Button>
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                variant="outline"
                                                                onClick={() => setReplaySpeed(s => (s === 1 ? 2 : 1))}
                                                                className="h-7 px-2 text-xs tabular-nums [@media(pointer:coarse)]:min-h-11"
                                                                aria-label={`Playback speed ${replaySpeed}x. Switch speed`}
                                                            >
                                                                {replaySpeed}×
                                                            </Button>
                                                        </>
                                                    )}
                                                </>
                                            )}
                                        </>
                                    )}
                                </div>

                                {/* Map + live Replay Flight HUD */}
                                <div className="relative flex-1 min-h-0 flex flex-col">
                                    <DotMatrixGlobe
                                        className="flex-1 min-h-0"
                                        visitedCountryCodes={visitedCodes}
                                        visitedCities={visitedCitiesForMap}
                                        focusedCountryCode={selectedCountry?.code}
                                        focusTrigger={focusTrigger}
                                        focusedCity={focusedCity}
                                        focusedCountryPoint={focusedCountryPoint}
                                        onCountryHover={handleCountryHover}
                                        onCountryClick={onGlobeCountryClick}
                                        routes={showRoutes ? activeRouteData.routes : undefined}
                                        routeStops={routeStops}
                                        worldHubs={activeWorldHubs}
                                        routeReplay={activeReplayState}
                                        onReplayFollowCancel={cancelReplayFollow}
                                        selectedRouteKey={selectedRoute?.type === 'route' ? selectedRoute.key : null}
                                        selectedStopKey={selectedRoute?.type === 'stop' ? selectedRoute.key : null}
                                        onRouteHover={setHoveredRoute}
                                        onRouteClick={handleRouteClick}
                                    />
                                    {replaying && replayCursor && (() => {
                                        const leg = activeRouteData.chronological[replayCursor.legIndex];
                                        if (!leg) return null;
                                        const dateLabel = leg.date ? (formatDate(leg.date) || leg.date) : null;
                                        const timeLabel = leg.startTime && leg.endTime
                                            ? `${leg.startTime} → ${leg.endTime}`
                                            : leg.startTime ?? null;
                                        const durLabel = leg.durationMinutes
                                            ? `${Math.floor(leg.durationMinutes / 60)}h ${leg.durationMinutes % 60}m${leg.durationEstimated ? ' est.' : ''}`
                                            : null;
                                        const flightTag = leg.serviceNumber && leg.carrier && leg.serviceNumber.toLowerCase().startsWith(leg.carrier.toLowerCase())
                                            ? leg.serviceNumber
                                            : [leg.carrier, leg.serviceNumber].filter(Boolean).join(' ');
                                        const metaLine = [flightTag, leg.vehicleType].filter(Boolean).join(' · ');
                                        return (
                                            <div
                                                aria-live="polite"
                                                className="pointer-events-none absolute left-3 bottom-14 sm:left-4 sm:bottom-16 z-20 w-[min(19rem,calc(100%-1.5rem))] rounded-2xl border border-border/60 bg-background/85 backdrop-blur-md p-3 shadow-lg space-y-2"
                                            >
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="flex items-center gap-2 font-mono text-sm font-bold tracking-wide text-foreground min-w-0">
                                                        {leg.a.country && (
                                                            <img
                                                                src={`https://flagcdn.com/w40/${leg.a.country.toLowerCase()}.png`}
                                                                alt={countryName(leg.a.country)}
                                                                className="h-3.5 w-5 rounded-[2px] object-cover shrink-0 shadow-sm"
                                                            />
                                                        )}
                                                        <span>{leg.a.code}</span>
                                                        <span className="text-muted-foreground">→</span>
                                                        {leg.b.country && (
                                                            <img
                                                                src={`https://flagcdn.com/w40/${leg.b.country.toLowerCase()}.png`}
                                                                alt={countryName(leg.b.country)}
                                                                className="h-3.5 w-5 rounded-[2px] object-cover shrink-0 shadow-sm"
                                                            />
                                                        )}
                                                        <span>{leg.b.code}</span>
                                                    </span>
                                                    <span className="font-mono text-[11px] tabular-nums text-muted-foreground shrink-0">
                                                        {replayCursor.legIndex + 1} / {activeRouteData.chronological.length}
                                                    </span>
                                                </div>
                                                <p className="text-xs text-foreground/90 truncate">
                                                    {leg.a.label.replace(/\s*\([A-Z]{3}\)$/, '').split(',')[0].trim()} → {leg.b.label.replace(/\s*\([A-Z]{3}\)$/, '').split(',')[0].trim()}
                                                </p>
                                                <p className="text-[11px] text-muted-foreground truncate tabular-nums">
                                                    {[dateLabel, timeLabel, durLabel].filter(Boolean).join(' · ')}
                                                </p>
                                                {metaLine && (
                                                    <p className="text-[11px] font-medium text-muted-foreground truncate">
                                                        {metaLine}
                                                    </p>
                                                )}
                                                <div className="flex items-center gap-2 pt-1">
                                                    <div className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
                                                        <div
                                                            className="h-full rounded-full bg-rose-500"
                                                            style={{ width: `${Math.round(replayCursor.legProgress * 100)}%` }}
                                                        />
                                                    </div>
                                                    <span className="font-mono text-[10px] tabular-nums text-muted-foreground shrink-0">
                                                        {Math.round(leg.distanceKm).toLocaleString('en-GB')} km
                                                    </span>
                                                </div>
                                            </div>
                                        );
                                    })()}
                                </div>

                            </div>

                        </div>
                    </div>
                    </>}
                </div>
            </div>
            <TravelImportDialog open={importOpen} onOpenChange={setImportOpen} existing={journal.data.itinerary} trips={journal.data.trips} onImport={journal.importItinerary} onEnrich={journal.enrichItinerary} />
            <TravelBackupDialog open={backupOpen} onOpenChange={setBackupOpen} journal={journal} />
            <CountryFlagsDialog open={flagsOpen} onOpenChange={setFlagsOpen} visitedCodes={visitedCodeSet} onSelectVisitedCountry={handleCountryClick} />
            {deleteDialog}
        </AppShell>
    );
};

export default function Travel() {
    return <TravelContent />;
}
