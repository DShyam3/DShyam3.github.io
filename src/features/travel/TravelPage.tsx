import { AppShell } from '@/components/layout/AppShell';
import { buildMemberships, countMembers, assertTotals, countPlaces } from '@/features/travel/memberships';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuCheckboxItem } from '@/components/ui/dropdown-menu';
import { EntryGuide } from './EntryGuide';
import { TravelPlanner, SpotDialog, blankSpot, type EditingSpot } from './TravelPlanner';
import { useTravelPlan } from './useTravelPlan';
import { TravelPhotoMap } from './TravelPhotoMap';
import type { PhotoPoint } from './photo-locations';
import { JourneyMap } from './JourneyMap';
import { TravelCountryRow } from './TravelCountryRow';
import { useAtlasMapData, type CachedCountryItem } from './useAtlasMapData';
import { AnimatedNumber } from '@/components/ui/animated-number';
import { useAuth } from '@/contexts/AuthContext';
import { useVisitedCountries } from '@/features/travel/useVisitedCountries';
import { useVisitedCities } from '@/features/travel/useVisitedCities';
import { useCityMap } from '@/features/travel/useCityMap';
import { useState, useCallback, useMemo, useEffect, useLayoutEffect, useRef } from 'react';
import { CONTINENT_ORDER } from '@/features/travel/continents';
import { useContinentMap, loadCountriesJson } from '@/features/travel/useContinentMap';
import { toast } from '@/hooks/use-toast';
import { useMediaQuery } from '@/hooks/use-media-query';
import { FlagStrip } from '@/components/shared/FlagStrip';
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { putInAddress, useChoice } from '@/hooks/useChoice';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { recall, remember } from '@/lib/remember';
import { Flag, Search, X, Maximize2, Minimize2, ChevronDown, Plane, Compass, Layers, Map as MapIcon, ChartColumn, BookOpen, Upload, Archive, Ellipsis, ChevronRight } from '@/components/ui/icons';
import { CountryCityPanel, type City } from '@/features/travel/CountryCityPanel';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useWorkspaceInspector } from '@/contexts/WorkspaceInspectorContext';
import { useTravelImportDeclined, useTravelJournal } from './useTravelJournal';
import { TravelJournalPanel } from './TravelJournalPanel';
import { TravelJournalWorkspace } from './TravelJournalWorkspace';
import { TravelImportDialog } from './TravelImportDialog';
import { TravelBackupDialog } from './TravelBackupDialog';
import { searchPlaces } from './place-search';
import { CountryFlagsDialog } from './CountryFlagsDialog';
import { TravelItineraryDetail } from './TravelItineraryDetail';
import { TravelPassport } from './TravelPassport';
import { KIND } from './travel-search';
import { entryKey, forgetOwner, namedInAddress, travelHistory, type Changes } from './travel-address';
import { OpenName, PlacesDialog } from './OpenName';
import { TravelWrappedView } from './TravelWrappedView';
import { countryFlightRows, countryFlightSummary, countryName as nameOf, useAirportCountries } from './journal-flights';
import {
    availableModes,
    availablePeriods,
    filterTransportItems,
    TRANSPORT_LABELS,
    useAirportCoords,
} from './travel-routes';
import type { RouteHit } from '@/features/travel/globe/routeOverlay';
import { useWorldPorts } from './world-hubs';
import { cityIdentity, cityKeyPoint, type CityIdentity, type TravelItinerary, type TravelTransportKind } from './journal-types';

/** The slice of restcountries.com's shape that `public/countries.json` is read for. */
interface RestCountry {
    cca2: string;
    name: { common: string };
}

const SEARCH_BATCH = 8;
/** What scrolls: the page, or beside a wide map, the list of places. */
const scrollers = () => [...document.querySelectorAll<HTMLElement>('#main, #main [data-page-scroll]')];
const OPEN_KEY = 'travel:open';
/** A layer or a section is either on, or left out of the address. */
const ON = ['on'] as const;
const sayFailed = (title: string) => toast({ title, description: 'Please try again.', variant: 'destructive' });
// Module-level cache so returning to /travel does not re-fetch /countries.json
// and trigger a second full render after the first paint.
let cachedAllCountries: CachedCountryItem[] | null = null;


const TravelContent = ({ owner }: { owner: string | null }) => {
    const canHover = useMediaQuery('(hover: hover) and (pointer: fine)');
    const { isAdmin, ownerCheck } = useAuth();
    const { selectTarget, resetTarget, setDockedDetail } = useWorkspaceInspector();
    const journal = useTravelJournal();
    const [section, setSection] = useChoice<'places' | 'wrapped' | 'passport' | 'trips' | 'planner'>('view', owner ? ['wrapped', 'passport', 'trips', 'planner'] : ['wrapped', 'passport', 'trips'], 'places');
    const [editing, edit] = useState<EditingSpot | null>(null);
    const [pickFrom, setPickFrom] = useState<'planner' | 'places' | null>(null);
    const [previewTrip, setPreviewTrip] = useState(false);
    const [saved, setSaved] = useChoice('wishlist', ON, '');
    const showSaved = saved === 'on';
    const [mappedId, setMappedId] = useState<string | null>(null);
    const [photos, setPhotos] = useState<PhotoPoint[]>([]);
    const [entryCode, setEntryCode] = useState<string | null>(null);
    const [photoOpen, setPhotoOpen] = useState(false);
    const plan = useTravelPlan(owner, section === 'planner' || showSaved || previewTrip || !!editing);
    const trips = journal.data.trips.filter(trip => trip.owner_id === owner);
    const [tripId, chooseTrip] = useChoice<string>('plan', trips.map(trip => trip.id), '');
    const pins = useMemo(() => showSaved || previewTrip ? plan.spots.flatMap(spot =>
        spot.lat !== null && spot.lon !== null && (previewTrip ? spot.trip_id === tripId : !spot.visited || spot.id === mappedId)
            ? [{ id: spot.id, lat: spot.lat, lon: spot.lon, name: spot.name }] : []) : [], [showSaved, plan.spots, mappedId, previewTrip, tripId]);
    const mapped = pins.find(pin => pin.id === mappedId);
    const [routesLayer, setRoutesLayer] = useChoice('routes', ON, '');
    const showRoutes = routesLayer === 'on' || previewTrip;
    const [capitalsLayer, setCapitalsLayer] = useChoice('capitals', ON, '');
    const showCapitals = capitalsLayer === 'on';
    const [airportsLayer, setAirportsLayer] = useChoice('airports', ON, '');
    const needWorldAirports = airportsLayer === 'on';
    const [portsLayer, setPortsLayer] = useChoice('ports', ON, '');
    const needWorldPorts = portsLayer === 'on';
    const [hoveredRoute, setHoveredRoute] = useState<RouteHit | null>(null);
    const [selectedRoute, setSelectedRoute] = useState<RouteHit | null>(null);
    const airportCoords = useAirportCoords(showRoutes || section === 'wrapped' || section === 'passport' || needWorldAirports);
    const worldPorts = useWorldPorts(needWorldPorts);
    const [allCountries, setAllCountries] = useState<CachedCountryItem[]>(() => cachedAllCountries ?? []);
    const routePeriods = useMemo(() => availablePeriods(journal.data.itinerary), [journal.data.itinerary]);
    const routeModes = useMemo(() => availableModes(journal.data.itinerary), [journal.data.itinerary]);
    const [routePeriodValue, setRoutePeriodValue] = useChoice<string>('route-period', [...routePeriods.decades.map(d => `decade:${d}`), ...routePeriods.years.map(y => `year:${y}`)], 'all');
    const [routeMode, setRouteMode] = useChoice<TravelTransportKind | 'all'>('route-mode', routeModes, 'all');
    const completedTransportCount = useMemo(
        () => filterTransportItems(journal.data.itinerary, { period: { kind: 'all' }, mode: 'all', includePlanned: false }).length,
        [journal.data.itinerary],
    );
    const { activeWorldHubs, activeRouteData } = useAtlasMapData({
        needWorldAirports, needWorldPorts, showCapitals, allCountries, airportCoords, worldPorts,
        showRoutes, journal, routePeriodValue, routeMode, previewTrip, tripId,
    });
    const routeStops = useMemo(
        () => (showRoutes ? activeRouteData.stops.map(s => ({ ...s.stop, count: s.count, modes: s.modes })) : undefined),
        [showRoutes, activeRouteData.stops],
    );
    const routeByKey = useMemo(() => new Map(activeRouteData.routes.map(r => [r.key, r])), [activeRouteData.routes]);
    const stopByKey = useMemo(() => new Map(activeRouteData.stops.map(s => [s.stop.key, s])), [activeRouteData.stops]);
    const navigate = useNavigate();
    const { search, key: entry } = useLocation();
    const travel = useMemo(() => travelHistory(navigate), [navigate]);
    // The city the map is on. It outlives its journal.
    const [mapCity, setMapCity] = useState<CityIdentity | null>(null);
    // Bumped on every pick, so choosing the same country or city again turns back to it after a drag.
    const [focusTrigger, setFocusTrigger] = useState(0);
    const clearSelection = useCallback(() => {
        setMappedId(null);
        setSelectedRoute(null);
        setHoveredRoute(null);
        setMapCity(null);
        resetTarget();
    }, [resetTarget]);

    const changeSection = (next: typeof section) => {
        if (section === next) return;
        clearSelection();
        // The globe comes back with nothing under the pointer.
        setHovered(null);
        setPickFrom(null);
        setPreviewTrip(false);
        setSection(next);
    };

    const finishPick = (point?: PhotoPoint) => {
        if (point) {
            const draft = editing ?? blankSpot();
            edit({ ...draft, draft: { ...draft.draft, ...point } });
        }
        if (pickFrom === 'planner') changeSection('planner');
        setPickFrom(null);
    };
    // Where each page was read to, so Back from what it opened returns there.
    const readTo = useRef(new Map<string, number[]>());
    const go = useCallback((changes: Changes, step: boolean) => {
        if (step) readTo.current.set(entryKey(), scrollers().map(pane => pane.scrollTop));
        travel.go(changes, step);
    }, [travel]);
    const byBack = useNavigationType() === 'POP';
    // Not a layout effect: a country's panel takes the focus as it appears, and scrolls to itself.
    useEffect(() => {
        const tops = byBack ? readTo.current.get(entry) : undefined;
        if (tops) scrollers().forEach((pane, index) => pane.scrollTo(0, tops[index] ?? 0));
    }, [byBack, entry]);
    const selectCity = useCallback((city: CityIdentity) => {
        clearSelection();
        go({ city: city.city_key }, true);
        setFocusTrigger(prev => prev + 1);
    }, [clearSelection, go]);
    const selectItem = useCallback((item: TravelItinerary) => go({ item: item.id }, true), [go]);
    const [citiesOpen, setCitiesOpen] = useState(false);
    // Back can leave Places with the list still up.
    useEffect(() => setCitiesOpen(false), [section]);
    const [importOpen, setImportOpen] = useState(false);
    const declinedImports = useTravelImportDeclined(importOpen);
    const [backupOpen, setBackupOpen] = useState(false);
    const [flagsOpen, setFlagsOpen] = useState(false);
    const [countryError, setCountryError] = useState('');
    const { visitedCountries, loading: countriesLoading, addCountry, removeCountry } = useVisitedCountries();
    const { askDelete, deleteDialog } = useDeleteConfirm();
    // Removing a country takes its cities with it, so it asks first.
    const confirmRemoveCountry = useCallback(
        (code: string, name: string) =>
            askDelete({
                name,
                title: `Remove ${name}`,
                confirmLabel: 'Remove',
                description: `Remove ${name} from your visited countries? Any cities saved under it go too.`,
                onConfirm: async () => { if (!await removeCountry(code)) sayFailed(`Could not remove ${name}.`); },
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
    const { visitedCities, citiesByCountry, loading: citiesLoading, checked: citiesRead, recheck: recheckCities, addCity, removeCity } = useVisitedCities();
    const { loaded: cityMapLoaded, loading: cityMapLoading, loadCityMap, getCitiesForCountry } = useCityMap();
    // Keep a usable map when the shell is wide but short. Matches TravelPage.css.
    const stacked = !useMediaQuery('(min-width: 1024px) and (min-height: 720px)');
    const [mapSize, setMapSize] = useChoice('map', ['wide'], '');
    const wideMap = mapSize === 'wide';
    const [openSections, setOpenSections] = useState<Set<string>>(() => new Set(recall(OPEN_KEY)?.split(',')));
    useEffect(() => remember(OPEN_KEY, [...openSections].join(',') || null), [openSections]);
    const toggleSection = useCallback((key: string) => setOpenSections(prev => {
        const next = new Set(prev);
        if (next.has(key)) next.delete(key); else next.add(key);
        return next;
    }), []);


    // Drill-down state: which country is expanded to show cities
    const [countryCode, setCountryCode] = useChoice<string>('country', /^[A-Z]{2}$/, '');
    const countryName = visitedCountries.find(c => c.country_code === countryCode)?.country_name ?? allCountries.find(c => c.code === countryCode)?.name;
    const selectedCountry = useMemo(() => countryName
        ? { code: countryCode, name: countryName, flagUrl: `https://flagcdn.com/w80/${countryCode.toLowerCase()}.png` }
        : null, [countryCode, countryName]);

    // Closing the journal leaves the map on the city, until another country is opened.
    const shownCity = mapCity && (!countryCode || countryCode === mapCity.country_code) ? mapCity : null;
    const focusedCity = useMemo(() => {
        if (!shownCity) return null;
        const visited = visitedCities.find(city => cityIdentity(city).city_key === shownCity.city_key);
        if (visited) return { lat: visited.lat, lon: visited.lon, countryCode: visited.country_code, dotKey: `${visited.dot_col},${visited.dot_row}` };
        const point = cityKeyPoint(shownCity.city_key);
        return point && { ...point, countryCode: shownCity.country_code };
    }, [shownCity, visitedCities]);

    // The search field stays mounted while matches replace the continent index.
    const [countrySearch, setCountrySearch] = useState('');
    const [searchLimit, setSearchLimit] = useState(SEARCH_BATCH);
    const searchRef = useRef<HTMLInputElement>(null);
    const searching = !!countrySearch.trim();

    useEffect(() => {
        if (cachedAllCountries) return;
        let active = true;
        const fetchAll = async () => {
            try {
                const data = await loadCountriesJson();
                const sorted: CachedCountryItem[] = data.map((c) => ({
                    code: c.cca2,
                    name: c.name.common,
                    capitals: c.capital,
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

    // Cyprus, Luxembourg and other small places have no dots on the map grid,
    // so the globe turns to the largest city instead, once the city map is in.
    const focusedCountryPoint = useMemo(() => {
        if (!selectedCountry) return null;
        const cities = getCitiesForCountry(selectedCountry.code);
        const largest = cities.reduce<(typeof cities)[number] | null>((best, city) => !best || city.pop > best.pop ? city : best, null);
        return largest && { lat: largest.lat, lon: largest.lon };
    }, [selectedCountry, getCitiesForCountry]);

    // City markers come from visited rows. Load the place catalogue for country drill-down.
    const needTowns = Boolean(selectedCountry) || (isAdmin && new URLSearchParams(search).has('city'));
    useEffect(() => {
        if (needTowns && !cityMapLoaded) {
            loadCityMap();
        }
    }, [needTowns, cityMapLoaded, loadCityMap]);

    const catalogueCities = useMemo(() => {
        if (!isAdmin || !cityMapLoaded || !selectedCountry) return [];
        return getCitiesForCountry(selectedCountry.code).map(c => ({
            id: `${c.lat},${c.lon}`, city_name: c.name, country_code: selectedCountry.code,
            dot_col: c.dot[0], dot_row: c.dot[1], lat: c.lat, lon: c.lon,
        }));
    }, [isAdmin, cityMapLoaded, selectedCountry, getCitiesForCountry]);

    const journalCities = useMemo(() => [...new Map([
        ...visitedCities.map(cityIdentity), ...journal.data.visits, ...journal.data.memories,
    ].map(city => [city.city_key, { city_key: city.city_key, city_name: city.city_name, country_code: city.country_code }])).values()], [visitedCities, journal.data.visits, journal.data.memories]);

    // Until it is known who is reading, the owner's own rows look missing.
    const journalRead = ownerCheck === 'answered' && journal.checked;
    const { city: journalCity, item: selectedItem, missing, gone } = useMemo(() => {
        const code = new URLSearchParams(search).get('city')?.slice(0, 2) ?? '';
        const towns = !isAdmin ? [] : cityMapLoaded ? getCitiesForCountry(code).map(town => ({ country_code: code, city_name: town.name, lat: town.lat, lon: town.lon })) : null;
        return namedInAddress(search, { journal: journal.data, journalRead, cities: journalCities, citiesRead, towns });
    }, [search, journal.data, journalRead, journalCities, citiesRead, isAdmin, cityMapLoaded, getCitiesForCountry]);

    // The airport table is wanted only where a flight's airports or a country's flights are shown.
    const airports = useAirportCountries(Boolean(selectedCountry || selectedItem?.kind === 'flight') && journal.data.itinerary.some(item => item.kind === 'flight'));

    const countryFlights = useMemo(() => selectedCountry && airports
        ? countryFlightRows(countryFlightSummary(journal.data.itinerary, selectedCountry.code, airports))
        : [], [airports, journal.data.itinerary, selectedCountry]);

    // Split: sovereign UN states vs territories/dependencies
    const sovereignVisited = useMemo(() => visitedCountries.filter(c => sovereignCodes.size === 0 || sovereignCodes.has(c.country_code)), [visitedCountries, sovereignCodes]);
    const territoryVisited = useMemo(() => visitedCountries.filter(c => sovereignCodes.size > 0 && !sovereignCodes.has(c.country_code)), [visitedCountries, sovereignCodes]);

    // The About card uses the same total including territories.
    const places = countPlaces(visitedCodes, continentByCode);
    const placesPercent = Math.round((places.visited / places.total) * 100);

    // Counts against the bodies that publish a membership list. See
    // memberships.ts -- FIFA and the IOC do not count countries the way ISO
    // does, and the differences are documented there rather than guessed at.
    const [stats, setStats] = useChoice('memberships', ON, '');
    const showStats = stats === 'on';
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
        if (showRoutes && hoveredRoute) {
            if (hoveredRoute.type === 'route') {
                const route = routeByKey.get(hoveredRoute.key);
                if (route) return `${route.a.code} — ${route.b.code} · ${Math.round(route.distanceKm).toLocaleString('en-GB')} km · ${route.count}×`;
            } else {
                const entry = stopByKey.get(hoveredRoute.key);
                if (entry) return `${entry.stop.label} · ${entry.count} ${entry.count === 1 ? 'leg' : 'legs'}`;
            }
        }
        if (!hovered) return mapped?.name ?? shownCity?.city_name ?? selectedCountry?.name ?? 'My atlas';
        return hovered.name;
    }, [showRoutes, hoveredRoute, routeByKey, stopByKey, hovered, mapped, selectedCountry, shownCity]);

    /** The countries a route or an airport is in, as the inspector's own links. */
    const countryActions = useCallback((...codes: (string | null)[]) => {
        const [primaryAction, secondaryAction] = [...new Set(codes)].flatMap(code => {
            if (!code) return [];
            const params = new URLSearchParams(window.location.search);
            params.set('country', code);
            // Wide, the map hides the country it was asked for.
            params.delete('map');
            return [{ label: nameOf(code), to: `/travel?${params}` }];
        });
        return { primaryAction, secondaryAction };
    }, []);

    const handleRouteClick = useCallback((hit: RouteHit) => {
        setSelectedRoute(hit);
        setMapCity(null);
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
                ...countryActions(route.a.country, route.b.country),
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
                ...countryActions(entry.stop.country),
                rows: [
                    { label: 'Code', value: entry.stop.code, tone: 'accent' },
                    { label: 'Departures & arrivals', value: `${entry.count}`, tone: 'sky' },
                    ...(dates.length ? [{ label: 'Span', value: dates.length === 1 ? dates[0] : `${dates[0]} — ${dates[dates.length - 1]}` }] : []),
                ],
            });
        }
    }, [routeByKey, stopByKey, selectTarget, countryActions]);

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
            // A city whose country was not saved would be left out of every list.
            if (!visitedCodes.includes(selectedCountry.code) && !await addCountry(selectedCountry.code, selectedCountry.name)) {
                sayFailed(`Could not add ${city.city_name}.`);
                return;
            }
            const added = await addCity(
                selectedCountry.code,
                city.city_name,
                city.lat,
                city.lon,
                city.dot_col,
                city.dot_row,
            );
            if (!added) sayFailed(`Could not add ${city.city_name}.`);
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

    /** Another page of Travel. `step` when it is another view, which Back leaves again. */
    const openPage = useCallback((changes: Changes, step: boolean) => {
        clearSelection();
        setCitiesOpen(false);
        if (step) {
            setHovered(null);
            setPickFrom(null);
            setPreviewTrip(false);
        }
        go(changes, step);
    }, [clearSelection, go]);

    const handleCountryClick = useCallback((code: string) => {
        setCountrySearch('');
        setCountryError('');
        setSearchLimit(SEARCH_BATCH);
        openPage({ view: null, country: code, trip: null, map: null, memberships: null }, section !== 'places');
        setFocusTrigger(prev => prev + 1);
    }, [openPage, section]);

    const toHeading = useRef(false);
    const openTrip = useCallback((id: string) => {
        openPage({ view: 'trips', trip: id }, true);
        toHeading.current = true;
    }, [openPage]);
    useEffect(() => {
        if (!toHeading.current) return;
        toHeading.current = false;
        document.querySelector<HTMLElement>('[data-travel-heading]')?.focus();
    }, [entry]);

    const handleCityPanelBack = useCallback(() => {
        const code = selectedCountry?.code;
        // Its row is about to take focus, so a folded section is opened first;
        // otherwise focus fell to the page when the country was picked on the map.
        if (code) {
            const section = sovereignCodes.size === 0 || sovereignCodes.has(code) ? (continentByCode[code] ?? 'Other') : 'territories';
            setOpenSections(prev => prev.has(section) ? prev : new Set(prev).add(section));
        }
        clearSelection();
        setCountryCode('');
        requestAnimationFrame(() => (document.querySelector<HTMLElement>(`[data-country="${code}"]`) ?? searchRef.current)?.focus());
    }, [selectedCountry, clearSelection, sovereignCodes, continentByCode, setCountryCode]);

    const matches = useMemo(() => searchPlaces(countrySearch, allCountries, journalCities, visitedCodeSet),
        [countrySearch, allCountries, journalCities, visitedCodeSet]);

    useEffect(() => { if (journalCity) setMapCity(journalCity); }, [journalCity]);
    // The address says what is open, and the inspector follows it: a press, a link, Back and Forward are all one.
    const docked = useRef(false);
    useEffect(() => {
        if (!journalCity && !selectedItem) {
            if (docked.current) setDockedDetail(null);
            docked.current = false;
            return;
        }
        docked.current = true;
        setDockedDetail(journalCity ? {
            id: `travel-city-${journalCity.city_key}`,
            eyebrow: 'City journal', title: journalCity.city_name,
            onClose: travel.close,
            node: <TravelJournalPanel key={journalCity.city_key} city={journalCity} journal={journal} isAdmin={isAdmin} onOpenCountry={handleCountryClick} onOpenTrip={openTrip}
                legacyVisited={visitedCities.some(c => cityIdentity(c).city_key === journalCity.city_key)} />,
        } : {
            id: `travel-item-${selectedItem!.id}`,
            eyebrow: KIND[selectedItem!.kind], title: selectedItem!.title,
            onClose: travel.close,
            node: <TravelItineraryDetail key={selectedItem!.id} item={selectedItem!} journal={journal} isAdmin={isAdmin} airports={airports} onOpenCountry={handleCountryClick} onOpenTrip={openTrip} onDeleted={() => {
                travel.close();
                setDockedDetail(null);
                // The row and its detail are gone, so focus would fall to the page body.
                requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-travel-heading]')?.focus());
            }} />,
        });
        // `entry`: a search result for the city already open closes it first, and lands on the same address.
    }, [entry, journalCity, selectedItem, journal, isAdmin, visitedCities, airports, handleCountryClick, openTrip, travel, setDockedDetail]);

    useEffect(() => { travel.arrived(); }, [entry, travel]);
    // Deleted, misspelt, or not for this reader to know of: the address is put right, and nothing is said.
    useEffect(() => { if (gone) travel.close(); }, [gone, entry, travel]);
    const named = new URLSearchParams(search);
    const noTrip = (id: string | null) => id !== null && !journal.data.trips.some(trip => trip.id === id);
    const noOpenTrip = noTrip(named.get('trip')), noPlan = !owner && noTrip(named.get('plan'));
    const tripGone = noOpenTrip && journalRead;
    // The owner's planner writes a new trip's id a moment before the trip is in the list.
    const planGone = noPlan && journalRead;
    const countryGone = named.has('country') && !selectedCountry && !countriesLoading && allCountries.length > 0;
    // Rows kept from an earlier visit are asked for again before a link is judged by them.
    const { checked, recheck } = journal;
    const unfound = missing || noOpenTrip || noPlan;
    useEffect(() => { if (unfound && !checked) recheck(); }, [unfound, checked, recheck]);
    useEffect(() => { if (missing && !citiesRead) void recheckCities({ cancelRefetch: false }); }, [missing, citiesRead, recheckCities]);
    useEffect(() => {
        putInAddress(navigate, { ...(tripGone && { trip: null }), ...(planGone && { plan: null }), ...(countryGone && { country: null }) });
    }, [tripGone, planGone, countryGone, navigate]);
    // The inspector outlives Travel. Clear private route and journal details before the next owner paints.
    useLayoutEffect(() => resetTarget, [resetTarget]);

    const renderSection = (key: string, countries: typeof visitedCountries, total?: number) => {
        const open = openSections.has(key);
        const listId = `travel-section-${key.replace(/\W+/g, '-').toLowerCase()}`;
        const label = key === 'territories' ? 'Territories' : key;
        return (
            <section key={key} className="travel-continent-section">
                <button type="button" className="travel-continent-toggle" aria-expanded={open} aria-controls={listId} onClick={() => toggleSection(key)}>
                    <span className="travel-continent-name">{label}</span>
                    <span className="travel-continent-stats">
                        {total ? `${countries.length}/${total} · ${Math.round(countries.length / total * 100)}%` : `${countries.length} visited`}
                    </span>
                    <ChevronDown className={open ? 'rotate-180' : ''} size={15} aria-hidden="true" />
                    {!open && <FlagStrip codes={countries.map(country => country.country_code)} className="travel-continent-flags" max={4} />}
                    {!!total && <progress value={countries.length} max={total} aria-label={`${label} visited`} />}
                </button>
                <ul id={listId} hidden={!open} className="travel-country-list">{open && countries.map(country => (
                    <TravelCountryRow key={country.country_code} country={country} selectedCountry={selectedCountry} hovered={hovered}
                        citiesByCountry={citiesByCountry} isAdmin={isAdmin} handleCountryClick={handleCountryClick} confirmRemoveCountry={confirmRemoveCountry} />
                ))}</ul>
            </section>
        );
    };

    return (
        <AppShell title="Travel" subtitle="Where I've been" layout={section === 'places' && !stacked ? 'workspace' : 'content'}>
            <div className="flex-1 min-h-0 flex flex-col">
                <div className="flex-1 min-h-0 flex flex-col py-4">

                    <div className="travel-nav">
                        <div className="travel-views" role="group" aria-label="Travel view">
                            <button aria-pressed={section === 'places'} onClick={() => changeSection('places')}>
                                <MapIcon aria-hidden="true" />Places
                            </button>
                            <button aria-pressed={section === 'wrapped' || section === 'passport'} onClick={() => changeSection('wrapped')}>
                                <ChartColumn aria-hidden="true" />Wrapped
                            </button>
                            <button aria-pressed={section === 'trips'} onClick={() => changeSection('trips')}>
                                <BookOpen aria-hidden="true" /><span>Trips<span className="max-sm:sr-only"> &amp; memories</span></span>
                            </button>
                            {owner && <button aria-pressed={section === 'planner'} onClick={() => changeSection('planner')}>
                                <Compass aria-hidden="true" />Planner
                            </button>}
                        </div>
                        {isAdmin && <DropdownMenu modal={false}>
                            <DropdownMenuTrigger className="travel-layer-menu" aria-label="Import and backup">
                                <Ellipsis aria-hidden="true" size={18} /><span>Import &amp; backup</span>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                                <DropdownMenuItem disabled={journal.loading || !!journal.error} onSelect={() => setImportOpen(true)}>
                                    <Upload size={16} aria-hidden="true" />Import itinerary
                                </DropdownMenuItem>
                                <DropdownMenuItem disabled={journal.loading || !!journal.error} onSelect={() => setBackupOpen(true)}>
                                    <Archive size={16} aria-hidden="true" />Backup &amp; restore
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>}
                    </div>
                    {owner && section === 'planner' ? (
                        <TravelPlanner openEntryGuide={() => setEntryCode('')} plan={plan} journal={journal} trips={trips} tripId={tripId} chooseTrip={id => {
                                clearSelection();
                                chooseTrip(id);
                            }}
                            preview={() => {
                                changeSection('places');
                                setCountryCode('');
                                setPreviewTrip(true);
                            }}
                            edit={edit} selectItem={selectItem} selectedItemId={selectedItem?.id ?? null} openTrip={openTrip} locate={spot => {
                                changeSection('places');
                                setCountryCode('');
                                setSaved('on');
                                setMappedId(spot.id);
                                setFocusTrigger(value => value + 1);
                            }} />
                    ) : section === 'passport' && completedTransportCount > 0 ? (
                        <TravelPassport itinerary={journal.data.itinerary} trips={journal.data.trips} airports={airportCoords} onSelectItem={selectItem} />
                    ) : section === 'wrapped' || section === 'passport' ? (
                        <TravelWrappedView
                            itinerary={journal.data.itinerary}
                            trips={journal.data.trips}
                            airports={airportCoords}
                            isAdmin={isAdmin}
                            onOpenPassport={() => navigate('/travel?view=passport')}
                            onOpenCountry={handleCountryClick}
                            onOpenItem={selectItem}
                            busy={journal.busy}
                            onOpenImport={() => setImportOpen(true)}
                            onPublishFlights={journal.publishFlights}
                            onUnpublishFlights={journal.unpublishFlights}
                        />
                    ) : section === 'trips' ? <TravelJournalWorkspace owner={owner} journal={journal} isAdmin={isAdmin} cities={journalCities} onSelectCity={selectCity} selectedItemId={selectedItem?.id ?? null} onSelectItem={selectItem} onOpenCountry={handleCountryClick} /> : <>
                    <div className="w-full flex-1 min-h-0 flex flex-col">
                        <div className="travel-layout" data-expanded={wideMap && !stacked}>
                            <aside data-page-scroll className="travel-sidebar" aria-label="Places explorer" id="places-explorer" hidden={wideMap && !stacked}>
                                {selectedCountry ? (
                                    <CountryCityPanel
                                        key={selectedCountry.code}
                                        onEntryGuide={owner ? () => setEntryCode(selectedCountry.code) : undefined}
                                        countryCode={selectedCountry.code}
                                        countryName={selectedCountry.name}
                                        flagUrl={selectedCountry.flagUrl}
                                        capitals={allCountries.find(country => country.code === selectedCountry.code)?.capitals}
                                        continent={continentByCode[selectedCountry.code]}
                                        sovereign={sovereignCodes.has(selectedCountry.code)}
                                        flights={countryFlights}
                                        cities={catalogueCities}
                                        loading={cityMapLoading}
                                        visitedCities={citiesByCountry[selectedCountry.code] ?? []}
                                        isAdmin={isAdmin}
                                        onAddCity={handleAddCity}
                                        onRemoveCity={async (id: string) => { if (!await removeCity(Number(id))) sayFailed('Could not remove this city.'); }}
                                        onBack={handleCityPanelBack}
                                        onSelectCity={(city) => selectCity(cityIdentity(city))}
                                        journalCities={journalCities.filter(city => city.country_code === selectedCountry.code)}
                                        onSelectJournalCity={selectCity}
                                        countryVisited={visitedCodeSet.has(selectedCountry.code)}
                                        onMarkCountryVisited={() => { void handleAddCountry(selectedCountry); }}
                                        countryError={countryError}
                                    />
                                ) : (
                                    <>
                                        <div className="travel-progress">
                                            <button type="button" onClick={() => setFlagsOpen(true)}
                                                aria-label={`Browse all ${places.total} countries, flags, and capitals (${places.visited} visited)`}>
                                                <strong>{places.visited}</strong>
                                                <span>{places.visited === 1 ? 'place' : 'places'}</span>
                                            </button>
                                            <button type="button" disabled={!visitedCities.length} aria-haspopup="dialog" onClick={() => setCitiesOpen(true)}>
                                                <strong>{visitedCities.length}</strong>
                                                <span>{visitedCities.length === 1 ? 'city' : 'cities'}</span>
                                            </button>
                                            <button type="button" onClick={() => setStats(showStats ? '' : 'on')} aria-expanded={showStats}
                                                aria-label={`Membership breakdown, ${places.visited} of ${places.total} places, ${placesPercent}%`}>
                                                <strong>{placesPercent}%</strong>
                                                <span>of {places.total} <ChevronDown size={14} className={showStats ? 'rotate-180' : ''} aria-hidden="true" /></span>
                                            </button>
                                        </div>

                                        {showStats && (
                                            <div className="travel-breakdown space-y-2">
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

                                        <div className="travel-search">
                                            <Search size={16} aria-hidden="true" />
                                            <Input ref={searchRef} type="search" name="country" autoComplete="off"
                                                placeholder="Find a place" aria-label="Search countries, capitals and saved cities"
                                                value={countrySearch}
                                                onChange={e => { setCountrySearch(e.target.value); setSearchLimit(SEARCH_BATCH); }}
                                                onKeyDown={e => {
                                                    if (e.key === 'Escape' && countrySearch) {
                                                        e.stopPropagation();
                                                        setCountrySearch('');
                                                    }
                                                }}
                                            />
                                        </div>
                                        {continentLoading || countriesLoading || citiesLoading ? (
                                            <p role="status" className="travel-sidebar-empty">Loading places…</p>
                                        ) : searching ? (
                                            <div key={countrySearch} className="travel-matches">
                                                <p role="status">{matches.length ? `${matches.length} ${matches.length === 1 ? 'match' : 'matches'}` : 'No matches. Try another name or country code.'}</p>
                                                {matches.slice(0, searchLimit).map(({ country, city }) => (
                                                    <button type="button" key={city?.city_key ?? country.code} className="travel-country-link"
                                                        onClick={() => {
                                                            handleCountryClick(country.code);
                                                            if (city) selectCity(city);
                                                        }}>
                                                        <img className="travel-flag" src={`https://flagcdn.com/w80/${country.code.toLowerCase()}.png`} width={28} height={19} alt="" />
                                                        <span className="travel-country-name">
                                                            {city?.city_name ?? country.name}
                                                            <small>{city ? `${country.name} · Journal` : [country.capitals?.join(', '), visitedCodeSet.has(country.code) ? 'Visited' : 'Not visited'].filter(Boolean).join(' · ')}</small>
                                                        </span>
                                                        <ChevronRight size={15} aria-hidden="true" />
                                                    </button>
                                                ))}
                                                {matches.length > searchLimit && <button type="button" className="travel-more"
                                                    onClick={event => {
                                                        const previous = event.currentTarget.previousElementSibling;
                                                        setSearchLimit(n => n + SEARCH_BATCH);
                                                        requestAnimationFrame(() => (previous?.nextElementSibling as HTMLElement | null)?.focus());
                                                    }}>Show more</button>}
                                            </div>
                                        ) : (
                                            <>
                                                {allContinentsToShow.map(name => renderSection(name, byContinent[name], continentTotals[name]))}
                                                {territoriesSorted.length > 0 && renderSection('territories', territoriesSorted)}
                                                {!visitedCountries.length && <p className="travel-sidebar-empty">No places visited yet. Search for a country to explore it.</p>}
                                            </>
                                        )}
                                        <button type="button" className="travel-world-flags" onClick={() => setFlagsOpen(true)}>
                                            <Flag size={15} aria-hidden="true" />World flags<ChevronRight size={15} aria-hidden="true" />
                                        </button>
                                    </>
                                )}
                            </aside>

                            <div className="travel-map-col">
                                {previewTrip && <div className="flex flex-wrap items-center gap-2 border-b border-border pb-2 text-sm">
                                    <div className="min-w-0 flex-1">
                                        <div className="readout-label">Trip preview</div>
                                        <OpenName className="block max-w-full truncate font-bold" onOpen={() => openTrip(tripId)}>{trips.find(trip => trip.id === tripId)?.title}</OpenName>
                                        {airportCoords && !activeRouteData.routes.length && !pins.length && <span>No pins or journeys with coordinates.</span>}
                                    </div>
                                    <Button variant="outline" onClick={() => changeSection('planner')}>Back to planner</Button>
                                </div>}
                                {(showSaved || previewTrip) && plan.query.isError && <p role="alert" className="text-sm">Wishlist unavailable. <Button onClick={() => void plan.query.refetch()}>Retry</Button></p>}
                                <JourneyMap
                                    className="flex-1 min-h-0"
                                    visitedCountryCodes={visitedCodes}
                                    visitedCities={visitedCitiesForMap}
                                    focusedCountryCode={selectedCountry?.code}
                                    focusTrigger={focusTrigger}
                                    savedPins={pins}
                                    focusPin={mapped}
                                    photoPoints={previewTrip ? undefined : photos}
                                    onPinClick={id => {
                                        const row = plan.spots.find(spot => spot.id === id);
                                        if (row) edit({ row, draft: row });
                                    }}
                                    onPickPoint={pickFrom ? finishPick : undefined}
                                    focusedCity={focusedCity}
                                    focusedCountryPoint={focusedCountryPoint}
                                    onCountryHover={handleCountryHover}
                                    onCountryClick={handleCountryClick}
                                    routes={showRoutes ? activeRouteData.routes : undefined}
                                    routeStops={routeStops}
                                    worldHubs={activeWorldHubs}
                                    selectedRouteKey={selectedRoute?.type === 'route' ? selectedRoute.key : null}
                                    selectedStopKey={selectedRoute?.type === 'stop' ? selectedRoute.key : null}
                                    onRouteHover={setHoveredRoute}
                                    onRouteClick={handleRouteClick}
                                    filtered={showRoutes && (routePeriodValue !== 'all' || routeMode !== 'all')}
                                    legs={pickFrom ? [] : activeRouteData.chronological}
                                    onReplayStart={() => {
                                        setSelectedRoute(null);
                                        setHoveredRoute(null);
                                    }}
                                >
                                    {pickFrom ? <div className="travel-dot-tooltip">
                                        <span className="text-sm" role="status">Tap the map to place your pin</span>
                                        <Button variant="outline" onClick={() => finishPick()}>Cancel</Button>
                                    </div> : <div className="travel-dot-tooltip">
                                        <Compass className="shrink-0 text-brass" size={18} aria-hidden="true" />
                                        <span className="travel-tooltip-label" title={tooltipText}>{tooltipText}</span>
                                        {mapped && !hovered && <Button variant="ghost" size="icon" aria-label="Clear pin focus" onClick={() => setMappedId(null)}><X aria-hidden="true" /></Button>}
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
                                                onClick={() => handleCountryClick(hovered.code)}
                                                aria-label={`Open ${hovered.name}`}
                                            >
                                                Open
                                            </button>
                                        )}
                                    </div>}

                                    {!stacked && (
                                        <button type="button" className="travel-layer-menu" aria-controls="places-explorer"
                                            aria-label={wideMap ? 'Show places' : 'Expand map'} title={wideMap ? 'Show places' : 'Expand map'}
                                            onClick={() => setMapSize(wideMap ? '' : 'wide')}>
                                            {wideMap ? <Minimize2 size={16} aria-hidden="true" /> : <Maximize2 size={16} aria-hidden="true" />}
                                        </button>
                                    )}
                                    <DropdownMenu modal={false}>
                                        <DropdownMenuTrigger className="travel-layer-menu" aria-label="Map layers">
                                            <Layers size={15} aria-hidden="true" />
                                            <span>Layers</span>
                                            <ChevronDown size={14} aria-hidden="true" />
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent align="end">
                                            {owner && !previewTrip && <>
                                                <DropdownMenuCheckboxItem checked={showSaved} onCheckedChange={value => {
                                                    setMappedId(null);
                                                    setSaved(value ? 'on' : '');
                                                }}>Wishlist</DropdownMenuCheckboxItem>
                                                <DropdownMenuItem disabled={!!pickFrom} onSelect={() => {
                                                    setSaved('on');
                                                    setPickFrom('places');
                                                }}>Drop a pin</DropdownMenuItem>
                                                <DropdownMenuItem onSelect={() => setPhotoOpen(true)}>Photo heatmap{photos.length ? ' · ' + photos.length : ''}</DropdownMenuItem>
                                            </>}
                                            <DropdownMenuCheckboxItem checked={showCapitals} onCheckedChange={value => setCapitalsLayer(value ? 'on' : '')}>Capitals</DropdownMenuCheckboxItem>
                                            <DropdownMenuCheckboxItem checked={needWorldAirports} onCheckedChange={value => setAirportsLayer(value ? 'on' : '')}>Airports</DropdownMenuCheckboxItem>
                                            <DropdownMenuCheckboxItem checked={needWorldPorts} onCheckedChange={value => setPortsLayer(value ? 'on' : '')}>Ports</DropdownMenuCheckboxItem>
                                        </DropdownMenuContent>
                                    </DropdownMenu>
                                    {!previewTrip && completedTransportCount > 0 && (
                                        <div className="flex flex-wrap items-center gap-1">
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant={showRoutes ? 'secondary' : 'outline'}
                                                aria-pressed={showRoutes}
                                                onClick={() => {
                                                    setRoutesLayer(routesLayer ? '' : 'on');
                                                    setSelectedRoute(null);
                                                    setHoveredRoute(null);
                                                }}
                                                className="h-7 px-2 text-xs [@media(pointer:coarse)]:min-h-11"
                                            >
                                                <Plane className="h-3.5 w-3.5" aria-hidden="true" />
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
                                        </div>
                                    )}
                                </JourneyMap>
                            </div>

                        </div>
                    </div>
                    </>}
                </div>
            </div>
            {owner && editing && !pickFrom && <SpotDialog editing={editing} plan={plan} trips={trips}
                close={() => edit(null)} pick={draft => {
                    edit(draft);
                    changeSection('places');
                    setPickFrom(section === 'planner' ? 'planner' : 'places');
                }} />}
            {owner && photoOpen && <TravelPhotoMap points={photos} onChange={setPhotos} close={() => setPhotoOpen(false)} />}
            <TravelImportDialog open={importOpen} onOpenChange={setImportOpen} existing={journal.data.itinerary} trips={journal.data.trips} declined={declinedImports} onImport={journal.importItinerary} onEnrich={journal.enrichItinerary} />
            {owner && entryCode !== null && <EntryGuide countries={allCountries} initial={entryCode} close={() => setEntryCode(null)} />}
            <TravelBackupDialog open={backupOpen} onOpenChange={setBackupOpen} journal={journal} />
            <CountryFlagsDialog open={flagsOpen} onOpenChange={setFlagsOpen} visitedCodes={visitedCodeSet} onSelectCountry={handleCountryClick} />
            {citiesOpen && <PlacesDialog title={`${visitedCities.length} ${visitedCities.length === 1 ? 'city' : 'cities'}`} onClose={() => setCitiesOpen(false)}
                places={visitedCities.map(city => ({ key: String(city.id), country: city.country_code, name: city.city_name, detail: nameOf(city.country_code), onOpen: () => selectCity(cityIdentity(city)) }))} />}
            {deleteDialog}
        </AppShell>
    );
};

export default function Travel() {
    const { ownerId, confirmedAdmin } = useAuth();
    const owner = confirmedAdmin ? ownerId : null;
    const navigate = useNavigate();
    const last = useRef(owner);
    useLayoutEffect(() => {
        if (last.current && !owner) forgetOwner(navigate);
        last.current = owner;
    }, [owner, navigate]);
    return <TravelContent key={owner ?? 'public'} owner={owner} />;
}
