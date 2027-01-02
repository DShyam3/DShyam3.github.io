import { useRef, useEffect, useLayoutEffect, useState, useCallback, useMemo } from 'react';
import {
  ChevronDown,
  Globe,
  LocateFixed,
  Lock,
  LockOpen,
  Map as MapIcon,
  Minus,
  Plus,
} from '@/components/ui/icons';
import { Switch } from '@/components/ui/switch';
import { useTheme } from 'next-themes';
import { cellToLatLng, getResolution, latLngToCell } from 'h3-js';
import {
    MAP_PROJECTIONS,
    getMapProjection,
    isMapProjectionId,
    type MapProjectionId,
} from './mapProjections';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuLabel,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
    buildCityHexSet,
    degToUnit,
    getRegionHoverLabel,
    hexAtPoint,
    hexSpacingRad,
    loadHexTier,
    projectTier,
    resolveCityHex,
    type HexCell,
    type HexTierData,
} from './hexMapData';
import { atlasZoom, drawAtlasLabels, drawCityBrackets, tileBlend, useAtlasLabels } from './atlasLabels';
import { shadeGlobe } from './daylight';
import { drawPlanner, nearestPin, type PinHit, type SavedPin } from './plannerOverlay';
import { drawLocalPlaces, mapPosition, placeTiles, useLocalPlaces } from './localPlaces';
import { DOOR_RES, placeAt, STREET_RES } from './placeNames';
import { flatPanAt, switchMapCamera, globeZoomAnchor, zoomFrame, mapPointAt, projectToGlobe, type GlobeView } from './globeProjection';
import { createHexGlRenderer, type HexGlRenderer } from './hexGlRenderer';
import {
    MAP_SURFACES,
    surfaceStyleId,
    isPerPixelTileSurface,
    surfaceAccentColor,
    surfaceColorLegend,
    surfaceOceanColors,
    useMapSurface,
} from './mapSurface';
import { SlippyTileAtlas, type TileLook } from './slippyTileAtlas';
import {
    cellHideBelow,
    codeOf,
    DETAIL_LEVELS,
    DETAIL_RES,
    detailHexAtPoint,
    hexCellOf,
    resolveDetailCityHex,
    type DetailRes,
    type HexDetailLookup,
} from './hexDetail';
import { hexPlaceLabel, loadRegionLevel } from './hexRegions';
import { PlaceLookup } from './placeLookup';
import {
    formatHexSize,
    HexLevels,
    type HexSizeLock,
    type ShownRes,
} from './hexLevels';
import {
    BORDER_ALPHA,
    BORDER_ALPHA_ZOOMED,
    CELL_STYLES,
    DOT_PALETTE,
    DRAG_RAD_PER_PX,
    FOCUS_ZOOM,
    HEX_SIZE_CHOICES,
    HIT_SLOP_PX,
    HOVER_OUTLINE_MIN_PX,
    IDLE_SPIN_DELAY_MS,
    IDLE_SPIN_RAMP_MS,
    MARKER_EMPHASIS,
    MAX_ZOOM,
    NO_CELLS,
    NO_HIT,
    PAN_OVERSCROLL,
    PROJECTION_STORAGE_KEY,
    SPIN_LOCK_MS,
    STYLE_CSS,
    STYLE_GL,
    WHEEL_MAX_PX,
    WHEEL_ZOOM_PER_PX,
    ZOOM_BUTTON_STEP,
    cachedCountryNames,
    detailMarksByPatch,
    drawCellsCanvas,
    easeOver,
    fillCellStyles,
    fitFlatMap,
    loadCountryNames,
    movedPastThreshold,
    placeSelectedHex,
    projectionOutline,
    readStoredProjection,
    releaseTargets,
    rubberDelta,
    settlePan,
    type HexSizeChoice,
    type SelectedHex,
} from './globeHelpers';

export { warmGlobeData } from './globeHelpers';

import {
    drawRoutesOverlay,
    drawWorldHubsOverlay,
    hitTestRoutes,
    MODE_LEGEND_COLORS,
    prepareRouteGeometry,
    prepareWorldHubs,
    sampleLegPathAt,
    type MapReplayState,
    type MapRouteArc,
    type MapRouteStop,
    type MapWorldHub,
    type ProjectedRouteFrame,
    type RouteHit,
} from './routeOverlay';
import './DotMatrixGlobe.css';

const DAYLIGHT_KEY = 'travel-satellite-daylight';

function readDaylight() {
    try {
        return window.localStorage.getItem(DAYLIGHT_KEY) !== 'off';
    } catch {
        return true;
    }
}

export interface CountryRegion {
    code: string;
}

interface DotMatrixGlobeProps {
    visitedCountryCodes: string[];
    visitedCities?: { lat: number; lon: number; countryCode: string; name?: string }[];
    size?: number;
    className?: string;
    onCountryHover?: (code: string | null, name: string | null, flagUrl: string | null, dotKey?: string | null) => void;
    onCountryClick?: (code: string, name: string) => void;
    focusedCountryCode?: string | null;
    focusTrigger?: number;
    savedPins?: SavedPin[];
    focusPin?: SavedPin;
    photoPoints?: { lat: number; lon: number }[];
    /** `ids` names every pin gathered into the one pressed, for picture pins. */
    onPinClick?: (id: string, ids?: string[]) => void;
    onPickPoint?: (point: { lat: number; lon: number }) => void;
    /** A city to turn to and mark, in degrees. `dotKey` names its dot where the caller knows it. */
    focusedCity?: { lat: number; lon: number; countryCode: string; dotKey?: string } | null;
    /** Where to turn, in degrees, for a selected country too small to have dots of its own. */
    focusedCountryPoint?: { lat: number; lon: number } | null;
    /** Optional great-circle route arcs and stop pins drawn over the globe/map. */
    routes?: MapRouteArc[];
    routeStops?: MapRouteStop[];
    /** Optional lazy-loaded global transport hubs (airports / ports) drawn underneath visited routes. */
    worldHubs?: MapWorldHub[];
    routeReplay?: MapReplayState | null;
    onReplayFollowCancel?: () => void;
    selectedRouteKey?: string | null;
    selectedStopKey?: string | null;
    onRouteHover?: (hit: RouteHit | null) => void;
    onRouteClick?: (hit: RouteHit) => void;
    /** A map with no travel on it: no visited legend and no "find me". */
    plain?: boolean;
    /** Only the zoom buttons are shown under the map. */
    foldTools?: boolean;
}

export function DotMatrixGlobe({
    visitedCountryCodes,
    visitedCities,
    size = 800,
    className = '',
    onCountryHover,
    onCountryClick,
    focusedCountryCode,
    focusTrigger,
    savedPins, focusPin, photoPoints, onPinClick, onPickPoint,
    focusedCity,
    focusedCountryPoint,
    routes,
    routeStops,
    worldHubs,
    routeReplay,
    onReplayFollowCancel,
    selectedRouteKey,
    selectedStopKey,
    onRouteHover,
    onRouteClick,
    plain = false,
    foldTools = false,
}: DotMatrixGlobeProps) {
    const pinFrame = useRef<PinHit[]>([]);
    const pinLat = focusPin?.lat;
    const pinLon = focusPin?.lon;
    const focusLat = focusedCity?.lat;
    const focusLon = focusedCity?.lon;
    const focusCityCountry = focusedCity?.countryCode;
    const countryPointLat = focusedCountryPoint?.lat;
    const countryPointLon = focusedCountryPoint?.lon;
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const snapshotRef = useRef<HTMLCanvasElement>(null);
    const glCanvasRef = useRef<HTMLCanvasElement>(null);
    // Under the hexes: the sea.
    const oceanCanvasRef = useRef<HTMLCanvasElement>(null);
    const glRef = useRef<HexGlRenderer | null>(null);
    const preparedRoutes = useMemo(
        () => (routes?.length || routeStops?.length ? prepareRouteGeometry(routes ?? [], routeStops ?? []) : null),
        [routes, routeStops],
    );
    const preparedWorldHubs = useMemo(
        () => (worldHubs?.length ? prepareWorldHubs(worldHubs) : null),
        [worldHubs],
    );
    const routeFrameRef = useRef<ProjectedRouteFrame | null>(null);
    const hoveredRouteRef = useRef<RouteHit | null>(null);
    const routeReplayRef = useRef(routeReplay);
    routeReplayRef.current = routeReplay;
    const cancelFollow = useCallback(() => {
        if (routeReplayRef.current?.follow) onReplayFollowCancel?.();
    }, [onReplayFollowCancel]);
    const selectedRouteKeyRef = useRef(selectedRouteKey);
    selectedRouteKeyRef.current = selectedRouteKey;
    const selectedStopKeyRef = useRef(selectedStopKey);
    selectedStopKeyRef.current = selectedStopKey;
    const stopHexCacheRef = useRef<{ projection: MapProjectionId | null; cells: Map<string, HexCell> }>({
        projection: null,
        cells: new Map(),
    });
    const [loadedTier, setLoadedTier] = useState<HexTierData | null>(null);
    const [projectionId, setProjectionId] = useState<MapProjectionId>(readStoredProjection);
    const projection = getMapProjection(projectionId);
    // The tier with its flat-map side in the chosen projection; the globe side is the same in all of them.
    const baseTier = useMemo(() => (loadedTier ? projectTier(loadedTier, projection) : null), [loadedTier, projection]);
    const activeTier = baseTier;
    const { resolvedTheme } = useTheme();
    const [mapError, setMapError] = useState(false);
    const [countryNames, setCountryNames] = useState<Record<string, string>>(() => cachedCountryNames);
    const visitedSet = useMemo(() => new Set(visitedCountryCodes), [visitedCountryCodes]);
    const [mode, setMode] = useState<'2d' | '3d'>('3d');
    // Read per frame rather than as state: it changes how far each easing step
    // goes, not what is drawn, so it never needs a render of its own.
    const reducedMotionRef = useRef(typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    // Hover lives in refs, not state. As state it re-rendered this component
    // on every country the pointer crossed, which rebuilt `draw` and with it
    // every listener below; now a hover only rewrites the cell styles.
    const hoveredCountryRef = useRef<string | null>(null);
    const lastHoverRef = useRef('');
    const hoverLabelRef = useRef<string | null>(null);
    /** Where the pointer is, in degrees, over a fine hex. */
    const hoverPointRef = useRef<[number, number]>();
    const [placeLookup] = useState(() => new PlaceLookup());
    // One byte per cell (see CELL_STYLE), rebuilt only when what it depends on changes.
    const stylesRef = useRef(new Uint8Array(0));
    const stylesDirtyRef = useRef(true);
    // Bumped whenever the style inputs change; each patch restyles itself when it next draws.
    const styleVersionRef = useRef(0);
    // The finer hex levels and their patches (see hexLevels.ts).
    const [levels] = useState(() => new HexLevels());
    const [tileAtlas] = useState(() => new SlippyTileAtlas(() => requestDrawRef.current()));
    const [hexSize, setHexSize] = useState<HexSizeChoice>('auto');
    // The size on screen, for the control's readout; set from the frame when it changes.
    const [placeKeys, setPlaceKeys] = useState('');
    const places = useLocalPlaces(placeKeys);
    const atlasLabels = useAtlasLabels();
    const [shownRes, setShownRes] = useState<ShownRes>(3);
    const shownResRef = useRef<ShownRes>(3);
    // Whether the WebGL renderer is up: the finer sizes, and so the size menu, need it.
    const [glReady, setGlReady] = useState(false);
    const wantsFineSurface = glReady && (shownRes >= 6 || (hexSize !== 'auto' && hexSize >= 6));
    const { look, chooseLook, surface, loading: loadingSurface, failed: surfaceFailed, detailFailed, retry: retrySurface } = useMapSurface(wantsFineSurface);
    // The lock button: until this time (performance.now) the globe does not
    // spin by itself or ease back level; 0 when unlocked.
    const spinLockUntilRef = useRef(0);
    const [spinLocked, setSpinLocked] = useState(false);
    // Live browser geolocation (lat/lon in degrees) snapped to the corresponding H3 hex at every resolution level (res 3..8).
    const [userLocation, setUserLocation] = useState<{ lat: number; lon: number; accuracy: number } | null>(null);
    const [locating, setLocating] = useState(false);
    const [locationDenied, setLocationDenied] = useState(false);
    // The hovered cell's outline at a finer level, kept between frames.
    const hoverCellRef = useRef<{ key: string; projection: string; cell: HexCell } | null>(null);
    // The last frame's view, so a pointer can be worked back to a place.
    const viewRef = useRef<GlobeView | null>(null);
    // Off screen, the loop sleeps rather than drawing what nobody can see.
    const visibleRef = useRef(true);
    const spinTimerRef = useRef<number>();

    // Drag to rotate state
    const dragRef = useRef({
        isDragging: false,
        /**
         * What a one-finger touch turned out to be. At rest the canvas lets the
         * page scroll vertically (touch-action: pan-y), so a mostly vertical
         * swipe is the page's and a sideways one is the map's; which, is only
         * known once the finger has moved.
         */
        touchGesture: 'idle' as 'idle' | 'undecided' | 'drag' | 'scroll',
        startX: 0,
        startY: 0,
        lastX: 0,
        lastY: 0,
        velocityX: 0,
        offsetLat: -0.55,
        lastInteractionTime: 0,
        panX: 0,
        panY: 0,
        flatEntry: null as { x: number; y: number; zoom: number } | null,
        zoom: 1,
        targetZoom: 1,
        pinchDist: 0,
        // Cursor position for cursor-centered zooming (relative to canvas center)
        zoomCursorX: 0,
        zoomCursorY: 0,
        hoveredDotKey: null as string | null,
        targetRotation: null as number | null,
        targetOffsetLat: null as number | null,
        targetPanXNorm: null as number | null,
        targetPanYNorm: null as number | null,
        // True while a country or city is selected: the globe stays on it
        // rather than drifting off on the idle spin.
        holding: false,
        // Whether anything held the globe still last frame.
        wasHeld: false,
        // The fitted map width last frame. Pan is held in pixels, so a resize
        // has to scale it or the view slides off what it was showing.
        lastMapW: 0,
        // Pan limits for the current zoom, written each frame by `draw` so the
        // pointer handlers can apply edge resistance without recomputing them.
        boundX: 0,
        boundY: 0,
    });
    const animRef = useRef({
        rotation: 0.36,
        // The last frame's time, or -1 while the loop sleeps: a frame after a
        // nap must not count the nap as one long step.
        lastTime: -1,
    });
    const requestRef = useRef<number>();

    // `draw` is declared further down the component, so it cannot go in the
    // dependency array of the effects above it without a TDZ error. This ref
    // hands them the current version without re-running them every time draw
    // is rebuilt.
    const drawRef = useRef<(time: number) => void>(() => {});
    const requestDrawRef = useRef<() => void>(() => {});

    /**
     * Asks for one frame. The loop runs only while something moves -- a drag,
     * momentum, an ease, the idle spin -- and each frame asks for
     * the next only if it still is. At rest the globe costs nothing.
     */
    const requestDraw = useCallback(() => {
        if (requestRef.current !== undefined) return;
        requestRef.current = requestAnimationFrame((t) => {
            requestRef.current = undefined;
            drawRef.current(t);
        });
    }, []);
    requestDrawRef.current = requestDraw;

    // Turning reduced motion off has to wake a resting globe, or its idle spin
    // waits for an interaction.
    useEffect(() => {
        const query = window.matchMedia('(prefers-reduced-motion: reduce)');
        const onChange = () => {
            reducedMotionRef.current = query.matches;
            requestDraw();
        };
        query.addEventListener('change', onChange);
        return () => query.removeEventListener('change', onChange);
    }, [requestDraw]);

    const [showDaylight, setShowDaylight] = useState(readDaylight);
    const satelliteGlobe = mode === '3d' && look === 'satellite';
    const daylight = satelliteGlobe && showDaylight;
    function toggleDaylight(enabled: boolean) {
        setShowDaylight(enabled);
        try {
            window.localStorage.setItem(DAYLIGHT_KEY, enabled ? 'on' : 'off');
        } catch {
            // Private browsing can limit this choice to the current visit.
        }
    }

    // Batch the stars into three fills, and let the opaque ocean hide the far side.
    const sky = useMemo(() => [0.55, 0.9, 1.35].map((radius, i) => ({
        radius,
        stars: Array.from({ length: [180, 85, 35][i] }, () => ({ x: Math.random(), y: Math.random() })),
    })), []);
    const cityPoints = useMemo(() => (visitedCities ?? []).map(c => degToUnit(c.lat, c.lon).unit), [visitedCities]);
    useEffect(() => {
        if (!daylight) return;
        const timer = window.setInterval(() => {
            if (visibleRef.current) requestDraw();
        }, 60000);
        return () => window.clearInterval(timer);
    }, [daylight, requestDraw]);

    // Load base H3 tier (res 3) + country names
    useEffect(() => {
        let active = true;
        Promise.all([loadHexTier(3), loadCountryNames()]).then(([tier, names]) => {
            if (!active) return;
            setLoadedTier(tier);
            setCountryNames(names);
        }).catch(() => {
            if (active) setMapError(true);
        });
        return () => { active = false; };
    }, []);

    // The WebGL renderer, where the browser has one; otherwise the canvas 2D path draws.
    useEffect(() => {
        const canvas = glCanvasRef.current;
        if (!baseTier || !canvas) return;
        let renderer: HexGlRenderer | null = null;
        try {
            renderer = createHexGlRenderer(canvas, CELL_STYLES.length, () => {
                glRef.current = null;
                setGlReady(false);
                requestDraw();
            });
        } catch {
            // A shader the driver rejects is as good as no WebGL: fall back.
            renderer = null;
        }
        levels.reset(renderer, baseTier, projection);
        glRef.current = renderer;
        setGlReady(renderer !== null);
        stylesDirtyRef.current = true;
        requestDraw();
        return () => {
            glRef.current = null;
            renderer?.dispose();
        };
    }, [baseTier, levels, projection, requestDraw]);

    // A finer level loading, or a patch of one arriving from the worker, needs a frame.
    useEffect(() => {
        levels.setOnChange(requestDraw);
        return () => levels.dispose();
    }, [levels, requestDraw]);

    useEffect(() => {
        levels.setLock(hexSize === 'auto' ? null : (hexSize as HexSizeLock));
        requestDraw();
    }, [levels, hexSize, requestDraw]);

    /**
     * The lock button: stops the globe turning by itself, and easing back
     * level, for two minutes; a second press lets it go sooner.
     */
    const toggleSpinLock = useCallback(() => {
        const locking = spinLockUntilRef.current <= performance.now();
        spinLockUntilRef.current = locking ? performance.now() + SPIN_LOCK_MS : 0;
        setSpinLocked(locking);
        requestDraw();
    }, [requestDraw]);

    /** Requests the user's current coordinates and flies the globe / flat map to their live H3 hex. */
    const locateUser = useCallback(() => {
        if (typeof navigator === 'undefined' || !navigator.geolocation) {
            setLocationDenied(true);
            return;
        }
        const flyTo = (latDeg: number, lonDeg: number) => {
            cancelFollow();
            const lon = (lonDeg * Math.PI) / 180;
            const lat = (latDeg * Math.PI) / 180;
            const drag = dragRef.current;
            drag.holding = true;
            drag.lastInteractionTime = performance.now();
            drag.zoomCursorX = 0;
            drag.zoomCursorY = 0;
            drag.targetRotation = lon;
            drag.targetOffsetLat = -lat;
            const flat = projectionRef.current;
            const flatCentre = lat >= flat.minLat && lat <= flat.maxLat ? flat.project(lon, lat) : null;
            drag.targetPanXNorm = flatCentre?.nx ?? null;
            drag.targetPanYNorm = flatCentre?.ny ?? null;
            stylesDirtyRef.current = true;
            requestDraw();
        };
        if (userLocation) {
            flyTo(userLocation.lat, userLocation.lon);
        }
        setLocating(true);
        setLocationDenied(false);
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                const next = { lat: pos.coords.latitude, lon: pos.coords.longitude, accuracy: pos.coords.accuracy };
                setUserLocation(next);
                setLocating(false);
                flyTo(next.lat, next.lon);
            },
            () => {
                setLocating(false);
                setLocationDenied(true);
            },
            { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
        );
    }, [cancelFollow, requestDraw, userLocation]);

    // Unlocks the button once its two minutes are up.
    useEffect(() => {
        if (!spinLocked) return;
        const timer = window.setTimeout(() => {
            spinLockUntilRef.current = 0;
            setSpinLocked(false);
            requestDraw();
        }, Math.max(0, spinLockUntilRef.current - performance.now()));
        return () => window.clearTimeout(timer);
    }, [spinLocked, requestDraw]);

    /** Zooms in or out by a step, about the middle of the view. */
    const zoomBy = useCallback((factor: number) => {
        cancelFollow();
        const drag = dragRef.current;
        const minZ = mode === '2d' ? 1.0 : 0.98;
        drag.targetZoom = Math.max(minZ, Math.min(MAX_ZOOM, drag.targetZoom * factor));
        drag.zoomCursorX = 0;
        drag.zoomCursorY = 0;
        drag.lastInteractionTime = performance.now();
        requestDraw();
    }, [cancelFollow, mode, requestDraw]);

    /**
     * 45 km, 17 km and 6 km hexes only show once large enough on screen: zooms
     * in to where they do, in the mode showing, whose scale at a given zoom
     * differs (the globe is larger than the flat map at the same zoom).
     */
    const zoomToFineLevel = useCallback((targetRes: DetailRes) => {
        const view = viewRef.current ?? canvasRef.current?.getBoundingClientRect();
        if (!view) return;
        const base = mode === '3d' ? Math.min(view.width, view.height) * 0.45 : fitFlatMap(view.width, view.height, projection.aspect).mapW / (2 * Math.PI);
        if (base <= 0) return;
        const drag = dragRef.current;
        // A manually chosen local level should reveal neighbourhoods on arrival.
        const needed = (targetRes >= 8 ? 24 : DETAIL_LEVELS[targetRes].heldPx[0] * 1.5) / (hexSpacingRad(targetRes) * base);
        if (drag.targetZoom >= needed) return;
        drag.targetZoom = Math.min(MAX_ZOOM, needed);
        drag.zoomCursorX = 0;
        drag.zoomCursorY = 0;
        drag.lastInteractionTime = performance.now();
        requestDraw();
    }, [mode, projection, requestDraw]);

    /** Holds a hex size, or lets the zoom choose again. */
    const chooseHexSize = useCallback((value: string) => {
        const next: HexSizeChoice = value === 'auto' ? 'auto' : (Number(value) as ShownRes);
        cancelFollow();
        setHexSize(next);
        if (next !== 'auto' && next !== 3) zoomToFineLevel(next);
        requestDraw();
    }, [cancelFollow, requestDraw, zoomToFineLevel]);

    // Read the current detail setting on a city pick without refocusing on zoom changes.
    const applyHeldSize = useRef<(() => void) | null>(null);
    useEffect(() => {
        applyHeldSize.current = hexSize === 'auto' || hexSize === 3 ? null : () => zoomToFineLevel(hexSize);
        applyHeldSize.current?.();
    }, [hexSize, zoomToFineLevel]);

    const visitedCityHexes = useMemo(
        () => buildCityHexSet(visitedCities, activeTier),
        [visitedCities, activeTier],
    );

    // The user's live location hex in the base tier (res 3).
    const userBaseHex = useMemo(() => {
        if (!userLocation || !activeTier) return null;
        return latLngToCell(userLocation.lat, userLocation.lon, activeTier.res);
    }, [userLocation, activeTier]);

    const visitedCityNames = useMemo(() => {
        const byHex = new Map<string, string[]>();
        if (!activeTier) return byHex;
        for (const city of visitedCities ?? []) {
            if (!city.name) continue;
            const hex = resolveCityHex(city.lat, city.lon, activeTier, city.countryCode);
            if (!hex) continue;
            const list = byHex.get(hex);
            if (list) list.push(city.name);
            else byHex.set(hex, [city.name]);
        }
        if (userLocation && userBaseHex) {
            const list = byHex.get(userBaseHex);
            if (list) {
                if (!list.includes('You are here')) list.unshift('You are here');
            } else {
                byHex.set(userBaseHex, ['You are here']);
            }
        }
        return byHex;
    }, [visitedCities, activeTier, userLocation, userBaseHex]);

    const hexSpacing = useMemo(() => (baseTier ? hexSpacingRad(baseTier.res) : 0), [baseTier]);

    // The selected country's centre, in radians: the mean of its hexes or, for a
    // country too small for the active tier (e.g. Liechtenstein), the caller's point.
    const countryFocus = useMemo(() => {
        if (!focusedCountryCode || !activeTier) return null;
        const centroid = activeTier.countryCentroids.get(focusedCountryCode);
        if (centroid) return { lon: centroid.lon, lat: centroid.lat, dotless: false };
        if (countryPointLat === undefined || countryPointLon === undefined) return null;
        return { lon: (countryPointLon * Math.PI) / 180, lat: (countryPointLat * Math.PI) / 180, dotless: true };
    }, [focusedCountryCode, activeTier, countryPointLat, countryPointLon]);

    // The chosen city's hex in the active tier.
    const focusedDotKey = useMemo(() => {
        if (focusLat === undefined || focusLon === undefined || !activeTier) return null;
        return resolveCityHex(focusLat, focusLon, activeTier, focusCityCountry);
    }, [focusLat, focusLon, focusCityCountry, activeTier]);

    // With no hex of its own to light, the place itself, in radians.
    const markerPoint = useMemo(() => {
        if (focusLat !== undefined && focusLon !== undefined) {
            return focusedDotKey ? null : { lon: (focusLon * Math.PI) / 180, lat: (focusLat * Math.PI) / 180 };
        }
        return countryFocus?.dotless ? { lon: countryFocus.lon, lat: countryFocus.lat } : null;
    }, [focusLat, focusLon, focusedDotKey, countryFocus]);

    const markerCell = useMemo(() => {
        if (!markerPoint || !activeTier) return null;
        const latDeg = (markerPoint.lat * 180) / Math.PI;
        const lonDeg = (markerPoint.lon * 180) / Math.PI;
        const key = latLngToCell(latDeg, lonDeg, activeTier.res);
        return activeTier.cellCodes.has(key)
            ? { key, lon: 0, lat: 0, hasDot: true }
            : { key, lon: markerPoint.lon, lat: markerPoint.lat, hasDot: false };
    }, [markerPoint, activeTier]);
    const selectedKey = focusedDotKey ?? (markerCell?.hasDot ? markerCell.key : null);

    // The finer levels' visited cities and selection, worked out per level the
    // first time it draws after any of these change.
    const detailInputs = useMemo(
        () => ({ visitedCities, focusLat, focusLon, focusCityCountry, markerPoint, userLocation }),
        [visitedCities, focusLat, focusLon, focusCityCountry, markerPoint, userLocation],
    );
    const detailInfoRef = useRef(new Map<DetailRes, {
        level: HexDetailLookup;
        inputs: typeof detailInputs;
        cities: Set<string>;
        cityNames: Map<string, string[]>;
        selected: string | null;
    }>());
    const detailInfo = useCallback((res: DetailRes) => {
        const level = levels.level(res);
        if (!level) return null;
        const cached = detailInfoRef.current.get(res);
        if (cached && cached.level === level && cached.inputs === detailInputs) return cached;
        const cities = new Set<string>();
        const cityNames = new Map<string, string[]>();
        for (const city of detailInputs.visitedCities ?? []) {
            const key = resolveDetailCityHex(city.lat, city.lon, level, city.countryCode);
            if (key) {
                cities.add(key);
                if (city.name) {
                    const list = cityNames.get(key);
                    if (list) list.push(city.name);
                    else cityNames.set(key, [city.name]);
                }
            }
        }
        let selected: string | null = null;
        if (detailInputs.focusLat !== undefined && detailInputs.focusLon !== undefined) {
            selected = resolveDetailCityHex(detailInputs.focusLat, detailInputs.focusLon, level, detailInputs.focusCityCountry);
        } else if (detailInputs.markerPoint) {
            const { lat, lon } = detailInputs.markerPoint;
            const key = latLngToCell((lat * 180) / Math.PI, (lon * 180) / Math.PI, res);
            selected = codeOf(level, key) !== undefined ? key : null;
        }
        if (detailInputs.userLocation) {
            const userHex = latLngToCell(detailInputs.userLocation.lat, detailInputs.userLocation.lon, res);
            const list = cityNames.get(userHex);
            if (list) {
                if (!list.includes('You are here')) list.unshift('You are here');
            } else {
                cityNames.set(userHex, ['You are here']);
            }
        }
        const info = { level, inputs: detailInputs, cities, cityNames, selected };
        detailInfoRef.current.set(res, info);
        return info;
    }, [levels, detailInputs]);
    // The selected cell's outline at a finer level, kept between frames.
    const selectedCellRef = useRef<{ key: string; projection: string; cell: HexCell } | null>(null);

    // Turn to the selected city, or else the selected country, and hold there.
    const countryLon = countryFocus?.lon;
    const countryLat = countryFocus?.lat;
    const wasFocusedRef = useRef(false);
    // Read by the focus effect without being one of its triggers: re-running
    // the focus on a switch would reset a zoom the user chose. A switch moves
    // the held pan target itself, in `chooseProjection`.
    const modeRef = useRef(mode);
    const projectionRef = useRef(projection);
    useEffect(() => {
        projectionRef.current = projection;
    }, [projection]);
    useEffect(() => {
        if (!loadedTier) return;
        let lon: number | null = null;
        let lat: number | null = null;
        let zoom = 1;
        if (pinLat !== undefined && pinLon !== undefined) {
            lon = pinLon * Math.PI / 180;
            lat = pinLat * Math.PI / 180;
            zoom = Math.min(400, MAX_ZOOM);
        } else if (focusLat !== undefined && focusLon !== undefined) {
            lon = (focusLon * Math.PI) / 180;
            lat = (focusLat * Math.PI) / 180;
            zoom = FOCUS_ZOOM.city[modeRef.current];
        } else if (countryLon !== undefined && countryLat !== undefined) {
            lon = countryLon;
            lat = countryLat;
            zoom = FOCUS_ZOOM.country[modeRef.current];
        } else if (focusedCountryCode) {
            // Selected, but with nowhere to turn to: hold still. The frame
            // lets a running spin see the hold; deselecting, below, wakes it.
            dragRef.current.holding = true;
            requestDraw();
            return;
        }

        const drag = dragRef.current;
        const focusing = lon !== null && lat !== null;
        drag.holding = focusing;
        if (!focusing && !wasFocusedRef.current) {
            // Let go of a hold that never turned the globe: the spin may resume.
            requestDraw();
            return;
        }
        wasFocusedRef.current = focusing;

        drag.targetZoom = zoom;
        drag.velocityX = 0;
        if (focusLat !== undefined && focusLon !== undefined) applyHeldSize.current?.();
        drag.lastInteractionTime = performance.now();
        drag.zoomCursorX = 0;
        drag.zoomCursorY = 0;
        if (lon !== null && lat !== null) {
            drag.targetRotation = lon;
            drag.targetOffsetLat = -lat;
            // A place past the projection's cut (Antarctica on Mercator) has
            // nowhere on the flat map to pan to; the zoom alone applies.
            const flat = projectionRef.current;
            const flatCentre = lat >= flat.minLat && lat <= flat.maxLat ? flat.project(lon, lat) : null;
            drag.targetPanXNorm = flatCentre?.nx ?? null;
            drag.targetPanYNorm = flatCentre?.ny ?? null;
        } else {
            drag.targetRotation = null;
            drag.targetOffsetLat = null;
            drag.targetPanXNorm = null;
            drag.targetPanYNorm = null;
        }
        requestDraw();
    }, [focusTrigger, pinLat, pinLon, focusLat, focusLon, countryLon, countryLat, focusedCountryCode, loadedTier, requestDraw]);

    // Draw the map
    const draw = useCallback((time: number) => {
        const canvas = canvasRef.current;
        if (!canvas || !baseTier) return;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const drag = dragRef.current;
        const anim = animRef.current;

        const W = canvas.offsetWidth;
        const H = canvas.offsetHeight;

        // Waking from sleep, the gap is not a step.
        const dt = anim.lastTime < 0 ? 1000 / 60 : Math.min(Math.max(0, time - anim.lastTime), 100);
        anim.lastTime = time;
        const progress = mode === '3d' ? 1 : 0;
        const reduced = reducedMotionRef.current;
        const { mapW, mapH } = fitFlatMap(W, H, projection.aspect);
        const baseRadius = Math.min(W, H) * 0.45;
        const previous = viewRef.current;
        if (previous && previous.progress !== progress) {
            const base = progress ? baseRadius : mapW / (2 * Math.PI);
            const { centre, convert } = switchMapCamera(previous, projection, drag.zoom, base, MAX_ZOOM);
            const entry = drag.flatEntry;
            const unchanged = entry && entry.x === drag.panX && entry.y === drag.panY && entry.zoom === drag.zoom;
            drag.zoom = convert(drag.zoom);
            drag.targetZoom = convert(drag.targetZoom);
            drag.velocityX = drag.zoomCursorX = drag.zoomCursorY = 0;
            drag.lastInteractionTime = time;
            if (mode === '2d') {
                const flat = centre && (drag.zoom > 1.05 || drag.holding || mapW > W)
                    ? projection.project(centre.lon, centre.lat) : null;
                drag.panX = flatPanAt(flat?.nx ?? 0.5, mapW * drag.zoom, W, drag.targetPanXNorm !== null);
                drag.panY = flatPanAt(flat?.ny ?? 0.5, mapH * drag.zoom, H, drag.targetPanYNorm !== null);
                drag.lastMapW = mapW;
                // The fitted map may clamp one axis. Keep the original globe tilt on an immediate return.
                drag.flatEntry = { x: drag.panX, y: drag.panY, zoom: drag.zoom };
            } else if (centre && !unchanged && (drag.zoom > 1.05 || previous.flatW > previous.width || drag.holding)) {
                anim.rotation = centre.lon;
                drag.offsetLat = -centre.lat;
            }
        }

        // With reduced motion every easing lands in one step.
        const step = reduced ? 1 : easeOver(routeReplayRef.current?.follow ? 0.17 : 0.08, dt);
        const gl = glRef.current;
        // A place or route named above the globe, or open beside it, is being read: turning would take it away.
        const reading = hoveredCountryRef.current || hoveredRouteRef.current || selectedStopKeyRef.current || selectedRouteKeyRef.current;
        const held = !!(reading || onPickPoint || drag.targetZoom > 1.05 || drag.isDragging || drag.holding || routeReplayRef.current
            || document.documentElement.hasAttribute('data-menu-open'));
        // The idle wait runs from when the last of these lets go.
        if (drag.wasHeld && !held) drag.lastInteractionTime = time;
        drag.wasHeld = held;
        // WebGL only: on the canvas 2D path every frame of a spin that never ends
        // is the 40ms path rebuild, for ever.
        const maySpin = gl && progress > 0 && !reduced && !held;
        let spinning = false;

        // Apply momentum / velocity if not dragging
        if (progress > 0 && !drag.isDragging) {
            if (drag.targetRotation !== null && drag.targetOffsetLat !== null) {
                let diff = drag.targetRotation - anim.rotation;
                while (diff > Math.PI) diff -= Math.PI * 2;
                while (diff < -Math.PI) diff += Math.PI * 2;

                anim.rotation += diff * step;
                drag.offsetLat += (drag.targetOffsetLat - drag.offsetLat) * step;

                const tolerance = Math.min(0.001, 1 / (Math.min(W, H) * drag.zoom));
                if (Math.abs(diff) < tolerance && Math.abs(drag.targetOffsetLat - drag.offsetLat) < tolerance) {
                    // A subpixel miss here can become a whole neighbourhood on the next zoom.
                    anim.rotation = drag.targetRotation;
                    drag.offsetLat = drag.targetOffsetLat;
                    drag.targetRotation = null;
                    drag.targetOffsetLat = null;
                }
            } else if (Math.abs(drag.velocityX) > 0.0001) {
                anim.rotation += drag.velocityX;
                drag.velocityX *= 0.95; // friction
            } else if (maySpin && performance.now() >= spinLockUntilRef.current && time - drag.lastInteractionTime > IDLE_SPIN_DELAY_MS) {
                spinning = true;
                // The slow spin comes up to speed over the ramp, so it
                // drifts off rather than lurching away at full speed.
                const ramp = Math.min(1, (time - drag.lastInteractionTime - IDLE_SPIN_DELAY_MS) / IDLE_SPIN_RAMP_MS);
                const ease = ramp * ramp * (3 - 2 * ramp);
                // Slower as it zooms in, so the spin crosses the screen at the same pace.
                anim.rotation += (dt * 0.00008 * ease) / drag.zoom;

                // Spring back latitude offset towards 0 and zoom out towards 1.0 gently, on the same ramp
                if (Math.abs(drag.offsetLat) > 0.001) {
                    drag.offsetLat -= drag.offsetLat * easeOver(0.015 * ease, dt);
                } else {
                    drag.offsetLat = 0;
                }
                if (Math.abs(drag.targetZoom - 1) > 0.001) {
                    const zoomEase = easeOver(0.015 * ease, dt);
                    // Ease exponentially (log-scale) so zooming out from 960x -> 1x feels smooth rather than dropping in one frame.
                    drag.targetZoom = Math.exp(Math.log(Math.max(0.98, drag.targetZoom)) * (1 - zoomEase));
                    if (Math.abs(drag.targetZoom - 1) < 0.002) drag.targetZoom = 1;
                } else {
                    drag.targetZoom = 1;
                }
            }
        }
        const dpr = window.devicePixelRatio || 1;
        // At rest a vertical swipe over the map scrolls the page, so the map
        // never traps a phone's scroll; zoomed in, every direction pans it.
        const touchAction = drag.targetZoom > 1.05 ? 'none' : 'pan-y';
        if (canvas.style.touchAction !== touchAction) canvas.style.touchAction = touchAction;
        // Setting a canvas's size reallocates it, so only when the box or the
        // screen actually changed -- not every frame, as it used to.
        const pixelW = Math.round(W * dpr);
        const pixelH = Math.round(H * dpr);
        if (canvas.width !== pixelW) canvas.width = pixelW;
        if (canvas.height !== pixelH) canvas.height = pixelH;
        // Cleared in device pixels: at a fractional ratio the rounded backing
        // store is wider than W * dpr, and its last column would keep old paint.
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        // Opening the inspector beside the map narrows the canvas. Pan is in
        // pixels, so it scales with the map or the view slides off its place.
        // A frame with no size (a hidden parent, mid-layout) is skipped, or
        // the pan would be multiplied by nothing and never come back.
        const lastMapW = drag.lastMapW;
        if (mapW > 0) {
            if (lastMapW > 0 && mapW !== lastMapW) {
                drag.panX *= mapW / lastMapW;
                drag.panY *= mapW / lastMapW;
            }
            drag.lastMapW = mapW;
        }

        const isDark = document.documentElement.classList.contains('dark');

        // Smooth zoom interpolation with cursor-centered pan correction
        const prevZoom = drag.zoom;
        drag.zoom = reduced || drag.pinchDist ? drag.targetZoom : zoomFrame(prevZoom, drag.targetZoom, dt);
        const curZoom = drag.zoom;
        if (mode === '3d' && prevZoom !== curZoom && !spinning) {
            const anchor = globeZoomAnchor(drag.zoomCursorX, drag.zoomCursorY, baseRadius * prevZoom, baseRadius * curZoom, drag.offsetLat);
            if (anchor) {
                anim.rotation += anchor.rotationDelta;
                drag.offsetLat = anchor.tilt;
            }
        }

        // Apply cursor-centered pan correction for this frame's zoom delta (2D only)
        // This keeps the point under the cursor fixed as zoom smoothly changes.
        if (mode === '2d' && curZoom !== prevZoom) {
            const factor = 1 - curZoom / prevZoom;
            drag.panX += (drag.zoomCursorX - drag.panX) * factor;
            drag.panY += (drag.zoomCursorY - drag.panY) * factor;
        }

        // Whether the flat map has come to rest, so the loop can stop.
        let panSettled = true;
        // Clamp 2D pan to prevent wandering infinitely offscreen
        if (mode === '2d') {
            if (!drag.isDragging && drag.targetPanXNorm !== null && drag.targetPanYNorm !== null) {
                const targetPanX = mapW * curZoom * (0.5 - drag.targetPanXNorm);
                const targetPanY = mapH * curZoom * (0.5 - drag.targetPanYNorm);

                drag.panX += (targetPanX - drag.panX) * step;
                drag.panY += (targetPanY - drag.panY) * step;
                panSettled = Math.abs(targetPanX - drag.panX) < 0.5 && Math.abs(targetPanY - drag.panY) < 0.5;
                if (panSettled) {
                    drag.panX = targetPanX;
                    drag.panY = targetPanY;
                }
                // The target is kept as the resting place, not dropped on
                // arrival: past the map's edge (France at this zoom is above
                // the limit) the spring-back would otherwise pull the
                // selection off centre. A drag, the wheel or deselecting
                // releases it.
            }

            // Rubber band rather than a hard stop: a drag may pull the map past
            // its edge, and the moment the finger lifts the excess springs
            // back. The one thing that rests past the edge is a held
            // selection, above, so that it can sit in the middle.
            const maxPanX = Math.max(0, (mapW * curZoom - W) / 2);
            const maxPanY = Math.max(0, (mapH * curZoom - H) / 2);
            drag.boundX = maxPanX;
            drag.boundY = maxPanY;

            if (drag.isDragging) {
                const hardX = maxPanX + PAN_OVERSCROLL;
                const hardY = maxPanY + PAN_OVERSCROLL;
                drag.panX = Math.max(-hardX, Math.min(hardX, drag.panX));
                drag.panY = Math.max(-hardY, Math.min(hardY, drag.panY));
            } else if (drag.targetPanXNorm === null && drag.targetPanYNorm === null) {
                drag.panX = settlePan(drag.panX, maxPanX, dt);
                drag.panY = settlePan(drag.panY, maxPanY, dt);
                panSettled = Math.abs(drag.panX) <= maxPanX && Math.abs(drag.panY) <= maxPanY;
            }
        }

        const { panX, panY } = drag;
        const { rotation } = anim;
        const R = baseRadius * curZoom;
        const W_zoom = mapW * curZoom;
        const H_zoom = mapH * curZoom;
        const isMobile = W < 600;

        const view: GlobeView = {
            width: W,
            height: H,
            dpr,
            radius: R,
            cosRot: Math.cos(rotation),
            sinRot: Math.sin(rotation),
            cosLat: Math.cos(drag.offsetLat),
            sinLat: Math.sin(drag.offsetLat),
            flatW: W_zoom,
            flatH: H_zoom,
            flatX: W / 2 - W_zoom / 2 + panX,
            flatY: H / 2 - H_zoom / 2 + panY,
            progress,
        };
        viewRef.current = view;

        // The sea, under the hexes: the globe's disc, shaded as a sphere, and
        // the flat map's outline.
        const ocean = oceanCanvasRef.current;
        const oceanCtx = ocean?.getContext('2d');
        if (ocean && oceanCtx) {
            if (ocean.width !== pixelW) ocean.width = pixelW;
            if (ocean.height !== pixelH) ocean.height = pixelH;
            oceanCtx.setTransform(1, 0, 0, 1, 0, 0);
            oceanCtx.clearRect(0, 0, ocean.width, ocean.height);
            oceanCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
            if (progress > 0 && R < Math.hypot(W, H) / 2) {
                oceanCtx.fillStyle = isDark ? '#fff' : '#111827';
                const dx = reduced ? 0 : rotation * 50;
                const dy = reduced ? 0 : -drag.offsetLat * 50;
                for (const { radius, stars } of sky) {
                    oceanCtx.globalAlpha = progress * radius * 0.52;
                    oceanCtx.beginPath();
                    for (const star of stars) {
                        const x = ((star.x * W + dx) % W + W) % W;
                        const y = ((star.y * H + dy) % H + H) % H;
                        oceanCtx.moveTo(x + radius, y);
                        oceanCtx.arc(x, y, radius, 0, Math.PI * 2);
                    }
                    oceanCtx.fill();
                }
            }
            const sea = surface ? surfaceOceanColors(surface.look, isDark) : isDark ? DOT_PALETTE.dark : DOT_PALETTE.light;
            // Only with WebGL, which lays the land under its hexes: canvas 2D
            // does not, and its translucent hexes would take the sea's colour.
            if ((gl || surface) && progress > 0) {
                const shade = oceanCtx.createRadialGradient(W / 2 - R * 0.25, H / 2 - R * 0.25, R * 0.05, W / 2, H / 2, R);
                shade.addColorStop(0, sea.ocean);
                shade.addColorStop(1, sea.oceanEdge);
                oceanCtx.globalAlpha = progress;
                oceanCtx.fillStyle = shade;
                oceanCtx.beginPath();
                oceanCtx.arc(W / 2, H / 2, R, 0, Math.PI * 2);
                oceanCtx.fill();
            }
            if ((gl || surface) && progress < 1) {
                const outline = projectionOutline(projection);
                oceanCtx.globalAlpha = 1 - progress;
                oceanCtx.fillStyle = sea.ocean;
                oceanCtx.beginPath();
                for (let i = 0; i < outline.length; i += 2) {
                    const x = view.flatX + outline[i] * view.flatW;
                    const y = view.flatY + outline[i + 1] * view.flatH;
                    if (i === 0) oceanCtx.moveTo(x, y);
                    else oceanCtx.lineTo(x, y);
                }
                oceanCtx.closePath();
                oceanCtx.fill();
            }
            oceanCtx.globalAlpha = 1;
        }

        const palette = isDark ? DOT_PALETTE.dark : DOT_PALETTE.light;

        const cellCount = baseTier.cells.length;
        if (stylesRef.current.length !== cellCount) {
            stylesRef.current = new Uint8Array(cellCount);
            stylesDirtyRef.current = true;
        }
        const styles = stylesRef.current;
        if (stylesDirtyRef.current) {
            fillCellStyles(styles, baseTier, {
                cityHexes: visitedCityHexes,
                hoveredKey: drag.hoveredDotKey,
                selected: selectedKey,
                focusedDot: focusedDotKey,
            });
            styleVersionRef.current++;
            stylesDirtyRef.current = false;
        }

        const drawHemisphere = mode === '3d';
        const borderAlpha = drawHemisphere ? BORDER_ALPHA
            : Math.min(BORDER_ALPHA_ZOOMED, BORDER_ALPHA + Math.max(0, curZoom - 1) * 0.1);
        const borderWidthCss = Math.min(2.6, (isMobile ? 0.6 : 0.9) * Math.pow(curZoom, 0.45));

        if (drawHemisphere && borderAlpha > 0.015) {
            ctx.globalAlpha = (borderAlpha / BORDER_ALPHA) * 0.05;
            ctx.beginPath();
            ctx.arc(W / 2, H / 2, R, 0, Math.PI * 2);
            ctx.strokeStyle = isDark ? '#ffffff' : '#000000';
            ctx.lineWidth = 1 * dpr;
            ctx.stroke();
            ctx.globalAlpha = 1;
        }

        let levelsFading = false;
        const tileLook: TileLook | null = surface ? surface.look : null;
        const zoom = atlasZoom(view);
        const blend = tileLook ? tileBlend(tileLook, zoom) : 0;
        const nativeType = tileLook && isPerPixelTileSurface(tileLook);
        const activeTileAtlas = gl && tileAtlas.update(view, projection, nativeType && !blend ? null : tileLook, levels.requestedRes);
        const frameSurface = surface && {
            ...surface,
            zoom: curZoom,
            styleMode: surfaceStyleId(surface.look, isDark),
            tileAtlas: activeTileAtlas
                ? {
                    canvas: activeTileAtlas.canvas,
                    bounds: activeTileAtlas.bounds,
                    version: activeTileAtlas.version,
                    streetMode: !!nativeType,
                    blend,
                }
                : undefined,
        };
        const borderAccent = surfaceAccentColor(surface?.look, isDark, palette.visited);
        if (gl) {
            const hoveredKey = drag.hoveredDotKey;
            const marksByRes = new Map<DetailRes, ReturnType<typeof detailMarksByPatch>>();
            const frame = levels.frame(view, dt, progress >= 0.5 ? R : W_zoom / (2 * Math.PI), {
                version: styleVersionRef.current,
                base: styles,
                detail: (res, patch) => {
                    let marks = marksByRes.get(res);
                    if (!marks) {
                        const info = detailInfo(res);
                        marks = detailMarksByPatch(res, {
                            cityHexes: info?.cities ?? NO_CELLS,
                            hoveredKey,
                            selected: info?.selected ?? null,
                            focusedDot: null,
                        });
                        marksByRes.set(res, marks);
                    }
                    return marks.get(patch);
                },
            }, reduced);
            levelsFading = frame.fading;
            if (levels.shownRes !== shownResRef.current) {
                shownResRef.current = levels.shownRes;
                setShownRes(levels.shownRes);
            }
            const glPalette = isDark ? STYLE_GL.dark : STYLE_GL.light;
            const borderShade = isDark && surface?.look !== 'survey' ? 1 : 0;
            const uploadingSurface = gl.render(view, frameSurface ? { ...glPalette, surface: frameSurface } : glPalette, {
                shade: borderShade,
                alpha: borderAlpha,
                halfWidth: borderWidthCss / 2,
                visited: visitedSet,
                accent: borderAccent.rgb,
            }, frame.draws);
            if (uploadingSurface) levelsFading = true;
        } else {
            drawCellsCanvas(ctx, baseTier, styles, isDark ? STYLE_CSS.dark : STYLE_CSS.light, view, {
                color: isDark ? '#ffffff' : '#000000',
                alpha: borderAlpha,
                width: borderWidthCss,
                visited: visitedSet,
                accent: borderAccent.css,
            }, frameSurface);
        }

        if (daylight && progress > 0 && R > 0) {
            shadeGlobe(ctx, view, cityPoints);
        }

        const traceHexIntoPath = (cx: number, cy: number, vertsX: number[], vertsY: number[], scale: number) => {
            for (let i = 0; i < vertsX.length; i++) {
                const px = cx + (vertsX[i] - cx) * scale;
                const py = cy + (vertsY[i] - cy) * scale;
                if (i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            }
            ctx.closePath();
        };

        const drawSelectedHex = (p: SelectedHex) => {
            ctx.save();
            ctx.globalAlpha = p.opacity;
            ctx.shadowColor = palette.selectedGlow;
            ctx.shadowBlur = Math.max(4, p.radius * 1.5) * dpr;
            ctx.fillStyle = palette.selected;
            ctx.beginPath();
            traceHexIntoPath(p.x, p.y, p.vertsX, p.vertsY, 0.95);
            ctx.fill();
            ctx.restore();
        };

        // Street's z2 tiles have no names. Clear our type before printed labels become legible.
        const printed = activeTileAtlas && nativeType && !(tileLook === 'street' && activeTileAtlas.bounds[0] === 2);
        const labelAlpha = printed ? Math.max(0, 1 - 3 * blend) : 1;
        const selectedIndex = selectedKey ? baseTier.cellIndexByH3.get(selectedKey) : undefined;
        if (labelAlpha === 0 && focusLat !== undefined && focusLon !== undefined) {
            const point = mapPosition({ lat: focusLat, lon: focusLon }, view, projection);
            if (point) drawCityBrackets(ctx, point.x, point.y, palette.selected, isDark);
        } else if (selectedIndex !== undefined) {
            // Outlined at whichever level its part of the map is showing --
            // judged where the finer cell sits, which can be a ring or two
            // from the base cell, over the next patch.
            let cell = baseTier.cells[selectedIndex];
            let res = 3;
            for (const r of gl ? [...DETAIL_RES].reverse() : []) {
                const key = detailInfo(r)?.selected;
                if (!key) continue;
                const kept = selectedCellRef.current;
                const detailCell = kept && kept.key === key && kept.projection === projection.id ? kept.cell : hexCellOf(key, projection);
                selectedCellRef.current = { key, projection: projection.id, cell: detailCell };
                if (levels.shownAt(detailCell.lat, detailCell.lon) === r) {
                    cell = detailCell;
                    res = r;
                    break;
                }
            }
            const scale = hexSpacingRad(res) / hexSpacingRad(3);
            const hex = placeSelectedHex(cell, view, (mapW / 135) * curZoom * scale);
            if (hex) drawSelectedHex(hex);
        } else if (markerCell && !markerCell.hasDot) {
            const flat = projection.project(markerCell.lon, markerCell.lat);
            let x = flat.nx * W_zoom + view.flatX;
            let y = flat.ny * H_zoom + view.flatY;
            let zNorm = 1;
            if (progress > 0) {
                const onGlobe = projectToGlobe(view, {
                    ux: Math.cos(markerCell.lat) * Math.sin(markerCell.lon),
                    uy: -Math.sin(markerCell.lat),
                    uz: Math.cos(markerCell.lat) * Math.cos(markerCell.lon),
                });
                x += (onGlobe.x - x) * progress;
                y += (onGlobe.y - y) * progress;
                zNorm = onGlobe.z;
            }
            const opacity = (1 - progress) + Math.max(0.1, 0.45 + 0.55 * zNorm) * progress;
            if (!(zNorm < 0 && progress > 0.5)) {
                const r = Math.max(2.5, (mapW / 180) * 0.45 * curZoom) * MARKER_EMPHASIS;
                ctx.save();
                ctx.globalAlpha = opacity;
                ctx.shadowColor = palette.selectedGlow;
                ctx.shadowBlur = Math.max(4, r * 1.5) * dpr;
                ctx.fillStyle = palette.selected;
                ctx.beginPath();
                for (let i = 0; i < 6; i++) {
                    const angle = (Math.PI / 3) * i;
                    const px = x + r * Math.cos(angle);
                    const py = y + r * Math.sin(angle);
                    if (i === 0) ctx.moveTo(px, py);
                    else ctx.lineTo(px, py);
                }
                ctx.closePath();
                ctx.fill();
                ctx.restore();
            }
        }

        const locationPoint = userLocation && mapPosition(userLocation, view, projection);
        const localDetail = gl && (levels.shownRes >= 8 || zoom >= 9);
        const regionalDetail = gl && zoom >= 6 && !nativeType && !preparedRoutes && !preparedWorldHubs;
        if (localDetail && places.length && labelAlpha === 1) {
            drawLocalPlaces(ctx, places, view, projection, locationPoint);
        } else if (tileLook && labelAlpha && !preparedRoutes && !preparedWorldHubs) {
            drawAtlasLabels(ctx, view, projection, atlasLabels, countryNames, visitedCities, regionalDetail ? places : [], tileLook, isDark, labelAlpha, locationPoint);
        }

        // The hex under the pointer, outlined, so a name on hover is plainly
        // this hex's -- once hexes are big enough to point at one by one.
        const hoverKey = drag.hoveredDotKey;
        if (hoverKey && !drag.isDragging) {
            const res = getResolution(hoverKey);
            const selectedAtRes = res === 3 ? selectedKey : detailInfo(res as DetailRes)?.selected;
            const pxPerRad = progress >= 0.5 ? R : W_zoom / (2 * Math.PI);
            if (hoverKey !== selectedAtRes && hexSpacingRad(res) * pxPerRad >= HOVER_OUTLINE_MIN_PX) {
                let cell: HexCell | undefined;
                if (res === 3) {
                    const index = baseTier.cellIndexByH3.get(hoverKey);
                    cell = index === undefined ? undefined : baseTier.cells[index];
                } else {
                    const kept = hoverCellRef.current;
                    cell = kept && kept.key === hoverKey && kept.projection === projection.id ? kept.cell : hexCellOf(hoverKey, projection);
                    hoverCellRef.current = { key: hoverKey, projection: projection.id, cell };
                }
                const hex = cell ? placeSelectedHex(cell, view, 0) : null;
                if (hex) {
                    ctx.save();
                    ctx.globalAlpha = hex.opacity;
                    ctx.strokeStyle = palette.selected;
                    ctx.lineWidth = 1.5;
                    ctx.lineJoin = 'round';
                    ctx.beginPath();
                    traceHexIntoPath(hex.x, hex.y, hex.vertsX, hex.vertsY, 0.92);
                    ctx.stroke();
                    ctx.restore();
                }
            }
        }

        if (preparedWorldHubs || preparedRoutes) {
            if (stopHexCacheRef.current.projection !== projection.id) {
                stopHexCacheRef.current = { projection: projection.id, cells: new Map() };
            }
        }
        const stopCells = stopHexCacheRef.current.cells;

        if (preparedWorldHubs) {
            drawWorldHubsOverlay(ctx, view, projection, preparedWorldHubs, {
                isDark,
                zoom: curZoom,
                resolveHubHex: (item) => {
                    const activeRes: ShownRes = gl ? levels.shownAt(item.latRad, item.lonRad) : 3;
                    const h3 = item.h3ByRes[activeRes] ??= latLngToCell(item.hub.lat, item.hub.lon, activeRes);
                    let cell: HexCell | undefined;
                    if (activeRes === 3) {
                        const baseIdx = baseTier.cellIndexByH3.get(h3);
                        cell = baseIdx !== undefined ? baseTier.cells[baseIdx] : stopCells.get(h3);
                    } else {
                        cell = stopCells.get(h3);
                    }
                    if (!cell) {
                        cell = hexCellOf(h3, projection);
                        stopCells.set(h3, cell);
                    }
                    const scale = hexSpacingRad(activeRes) / hexSpacingRad(3);
                    const hex = placeSelectedHex(cell, view, (mapW / 135) * curZoom * scale);
                    return hex ? { h3, hex } : null;
                },
            });
        }

        if (preparedRoutes) {
            routeFrameRef.current = drawRoutesOverlay(ctx, view, projection, preparedRoutes, {
                isDark,
                hovered: hoveredRouteRef.current,
                selectedRouteKey: selectedRouteKeyRef.current,
                selectedStopKey: selectedStopKeyRef.current,
                replay: routeReplayRef.current,
                resolveStopHex: (item) => {
                    const activeRes: ShownRes = gl ? levels.shownAt(item.latRad, item.lonRad) : 3;
                    const h3 = item.h3ByRes[activeRes] ??= latLngToCell(item.stop.lat, item.stop.lon, activeRes);
                    let cell: HexCell | undefined;
                    if (activeRes === 3) {
                        const baseIdx = baseTier.cellIndexByH3.get(h3);
                        cell = baseIdx !== undefined ? baseTier.cells[baseIdx] : stopCells.get(h3);
                    } else {
                        cell = stopCells.get(h3);
                    }
                    if (!cell) {
                        cell = hexCellOf(h3, projection);
                        stopCells.set(h3, cell);
                    }
                    const scale = hexSpacingRad(activeRes) / hexSpacingRad(3);
                    const hex = placeSelectedHex(cell, view, (mapW / 135) * curZoom * scale);
                    return hex ? { h3, hex } : null;
                },
            });
        } else {
            routeFrameRef.current = null;
        }

        pinFrame.current = drawPlanner(ctx, view, projection, savedPins ?? [], photoPoints ?? [], focusPin?.id, requestDraw);
        if (locationPoint) {
            ctx.save();
            ctx.beginPath();
            ctx.arc(locationPoint.x, locationPoint.y, 6, 0, Math.PI * 2);
            ctx.fillStyle = '#1877e5';
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 2.5;
            ctx.fill();
            ctx.stroke();
            ctx.restore();
        }

        // Ask for another frame only while something is still moving.
        const moving =
            levelsFading ||
            (progress > 0 && !drag.isDragging && (drag.targetRotation !== null || Math.abs(drag.velocityX) > 0.0001)) ||
            drag.zoom !== drag.targetZoom ||
            (mode === '2d' && !panSettled) ||
            spinning;

        // Only request names for a settled view, never for tiles passed during a zoom.
        if (visibleRef.current && !moving && !drag.isDragging) {
            const keys = localDetail || regionalDetail ? placeTiles(view, projection, localDetail ? 10 : zoom) : '';
            if (keys !== placeKeys) setPlaceKeys(keys);
        }

        if (spinTimerRef.current !== undefined) {
            window.clearTimeout(spinTimerRef.current);
            spinTimerRef.current = undefined;
        }
        // Off screen, stop; coming back into view wakes the loop.
        if (!visibleRef.current) {
            anim.lastTime = -1;
            return;
        }
        if (moving) {
            requestDraw();
            return;
        }
        anim.lastTime = -1;
        if (maySpin) {
            // At rest on the globe: wake when the idle spin is due to start,
            // or when the lock runs out, whichever is later.
            const wait = Math.max(
                IDLE_SPIN_DELAY_MS - (time - drag.lastInteractionTime),
                spinLockUntilRef.current - performance.now(),
            );
            spinTimerRef.current = window.setTimeout(requestDraw, Math.max(0, wait) + 16);
        }
    }, [baseTier, projection, levels, tileAtlas, detailInfo, visitedSet, visitedCityHexes, mode, sky, daylight, cityPoints, atlasLabels, countryNames, visitedCities, focusLat, focusLon, focusedDotKey, selectedKey, markerCell, userLocation, placeKeys, places, requestDraw, surface, preparedWorldHubs, preparedRoutes, savedPins, photoPoints, focusPin, onPickPoint]);

    drawRef.current = draw;

    function switchMode() {
        const snapshot = snapshotRef.current;
        const canvas = canvasRef.current;
        if (snapshot && canvas && !reducedMotionRef.current) {
            // WebGL discards its buffer after compositing. Copy all three layers in this frame.
            drawRef.current(performance.now());
            snapshot.width = canvas.width;
            snapshot.height = canvas.height;
            const ctx = snapshot.getContext('2d');
            if (oceanCanvasRef.current) ctx?.drawImage(oceanCanvasRef.current, 0, 0);
            if (glRef.current && glCanvasRef.current) ctx?.drawImage(glCanvasRef.current, 0, 0);
            ctx?.drawImage(canvas, 0, 0);
        }
        setMode(mode === '2d' ? '3d' : '2d');
    }

    useLayoutEffect(() => {
        if (modeRef.current === mode) return;
        modeRef.current = mode;
        drawRef.current(performance.now());
        const snapshot = snapshotRef.current;
        const live = canvasRef.current?.parentElement;
        if (!snapshot || !live) return;
        // On a quick reversal the new snapshot is the partially visible live view.
        const opacity = Number(getComputedStyle(live).opacity);
        for (const animation of [...live.getAnimations(), ...snapshot.getAnimations()]) animation.cancel();
        if (reducedMotionRef.current || !snapshot.width) {
            snapshot.width = 0;
            return;
        }
        const timing = { duration: 260 * opacity, easing: 'cubic-bezier(.4, 0, .2, 1)' };
        live.animate({ opacity: [1 - opacity, 1] }, timing);
        const fade = snapshot.animate({ opacity: [opacity, 0] }, timing);
        fade.onfinish = () => { if (!snapshot.getAnimations().length) snapshot.width = 0; };
    }, [mode]);

    // Anything `draw` depends on changed what is drawn: restyle and redraw.
    useEffect(() => {
        stylesDirtyRef.current = true;
        requestDraw();
    }, [draw, requestDraw]);

    // Overlay-only route replay / selection updates skip WebGL hex restyling.
    useEffect(() => {
        requestDraw();
    }, [routeReplay, selectedRouteKey, selectedStopKey, requestDraw]);

    // Smoothly zoom in and track the plane while chronological replay follow-mode is active.
    useEffect(() => {
        if (!routeReplay?.follow) return;
        const leg = routeReplay.legs[routeReplay.legIndex];
        if (!leg) return;
        const drag = dragRef.current;
        if (drag.isDragging) return;
        const pos = sampleLegPathAt(leg, routeReplay.legProgress);
        const lon = (pos.lon * Math.PI) / 180;
        const lat = (pos.lat * Math.PI) / 180;
        drag.velocityX = 0;
        drag.lastInteractionTime = performance.now();
        drag.zoomCursorX = 0;
        drag.zoomCursorY = 0;
        drag.targetRotation = lon;
        drag.targetOffsetLat = -lat;
        // Give short crossings enough room for the marker to travel between the ports.
        drag.targetZoom = leg.distanceKm < 1500
            ? Math.min(120, 4800 / Math.max(1, leg.distanceKm))
            : leg.distanceKm < 4500 ? 2.4 : 1.85;
        const flat = projectionRef.current;
        const flatCentre = lat >= flat.minLat && lat <= flat.maxLat ? flat.project(lon, lat) : null;
        drag.targetPanXNorm = flatCentre?.nx ?? null;
        drag.targetPanYNorm = flatCentre?.ny ?? null;
        requestDraw();
    }, [routeReplay, mode, projection, requestDraw]);

    // The palette is read from the page's theme class each frame, so a sleeping
    // loop has to be woken to repaint in the new one.
    useEffect(() => {
        requestDraw();
    }, [resolvedTheme, requestDraw]);

    // Stop the loop and the idle-spin wake-up with the component.
    useEffect(() => () => {
        if (requestRef.current !== undefined) cancelAnimationFrame(requestRef.current);
        requestRef.current = undefined;
        if (spinTimerRef.current !== undefined) window.clearTimeout(spinTimerRef.current);
    }, []);

    // Handle resize
    useEffect(() => {
        const observer = new ResizeObserver(() => requestDraw());
        if (canvasRef.current) observer.observe(canvasRef.current);
        return () => observer.disconnect();
    }, [requestDraw]);

    // A move to a screen of another pixel ratio changes no CSS size, so the
    // resize observer misses it; the backing stores would stay at the old one.
    useEffect(() => {
        let query: MediaQueryList | null = null;
        function onChange() {
            requestDraw();
            watch();
        }
        function watch() {
            query?.removeEventListener('change', onChange);
            query = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
            query.addEventListener('change', onChange);
        }
        watch();
        return () => query?.removeEventListener('change', onChange);
    }, [requestDraw]);

    // The idle spin stops under the open menu, where its drawing made the menu stutter on a phone; this starts its wait again.
    useEffect(() => {
        const observer = new MutationObserver(() => requestDraw());
        observer.observe(document.documentElement, { attributeFilter: ['data-menu-open'] });
        return () => observer.disconnect();
    }, [requestDraw]);

    // Sleep while scrolled out of view; wake on the way back in.
    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas || typeof IntersectionObserver === 'undefined') return;
        const observer = new IntersectionObserver(([entry]) => {
            const wasVisible = visibleRef.current;
            visibleRef.current = entry.isIntersecting;
            if (!wasVisible && entry.isIntersecting) requestDraw();
        });
        observer.observe(canvas);
        return () => observer.disconnect();
    }, [requestDraw]);

    /**
     * Switches the flat map's projection without moving what you are looking
     * at. Pan is in pixels, and the same pixels are somewhere else in another
     * projection, so a held selection's target is carried across, and
     * otherwise the place in the middle of the view is.
     */
    const chooseProjection = useCallback((value: string) => {
        if (!isMapProjectionId(value) || value === projectionId) return;
        const next = getMapProjection(value);
        const view = viewRef.current;
        const drag = dragRef.current;
        if (drag.targetPanXNorm !== null && drag.targetPanYNorm !== null) {
            const place = projection.unproject(drag.targetPanXNorm, drag.targetPanYNorm);
            const flat = place && place.lat >= next.minLat && place.lat <= next.maxLat
                ? next.project(place.lon, place.lat)
                : null;
            drag.targetPanXNorm = flat?.nx ?? null;
            drag.targetPanYNorm = flat?.ny ?? null;
        } else if (view && view.progress === 0 && drag.zoom > 1.05) {
            // Set outright rather than as a target, which would be held: the
            // spring back inside the map's edge then runs as usual.
            const centre = projection.unproject(
                (view.width / 2 - view.flatX) / view.flatW,
                (view.height / 2 - view.flatY) / view.flatH,
            );
            if (centre) {
                const flat = next.project(centre.lon, centre.lat);
                const { mapW, mapH } = fitFlatMap(view.width, view.height, next.aspect);
                drag.panX = mapW * drag.zoom * (0.5 - flat.nx);
                drag.panY = mapH * drag.zoom * (0.5 - flat.ny);
                // Already in the new map's pixels: the next frame must not rescale it.
                drag.lastMapW = mapW;
            }
        }
        setProjectionId(value);
        try {
            window.localStorage.setItem(PROJECTION_STORAGE_KEY, value);
        } catch {
            // Storage refused (a private window): the choice lasts the visit.
        }
        requestDraw();
    }, [projection, projectionId, requestDraw]);

    /**
     * Which country's cell sits under a viewport point, if any. The pointer is
     * worked back through the projection to a place and H3 names its cell --
     * constant time, where scanning every drawn cell meant rebuilding a list
     * of thousands of them each frame.
     */
    const countryAtPoint = useCallback((clientX: number, clientY: number) => {
        const canvas = canvasRef.current;
        const view = viewRef.current;
        const tier = baseTier;
        if (!canvas || !view || !tier) return NO_HIT;

        const rect = canvas.getBoundingClientRect();
        const place = mapPointAt(view, clientX - rect.left, clientY - rect.top, projection);
        if (!place) return NO_HIT;
        const latDeg = (place.lat * 180) / Math.PI;
        const lonDeg = (place.lon * 180) / Math.PI;
        const pxPerRad = view.progress === 1 ? view.radius : view.flatW / (2 * Math.PI);

        // Picked from whichever level this part of the map is showing.
        const res = glRef.current ? levels.shownAt(place.lat, place.lon) : 3;
        const level = res > 3 ? levels.level(res as DetailRes) : undefined;
        if (level) {
            const px = hexSpacingRad(res) * pxPerRad;
            const reach = Math.max(0, Math.min(3, Math.ceil(HIT_SLOP_PX / Math.max(px, 0.1)) - 1));
            const shown = view.progress === 1
                ? (cell: string) => {
                    const [lat, lon] = cellToLatLng(cell);
                    return projectToGlobe(view, degToUnit(lat, lon).unit).z >= 0;
                }
                : (cell: string) => cellHideBelow(projection, cell) === 0;
            const key = detailHexAtPoint(latDeg, lonDeg, level, reach, shown);
            return key ? { code: codeOf(level, key) ?? null, dotKey: key, at: [latDeg, lonDeg] as typeof NO_HIT.at } : NO_HIT;
        }

        const cellPx = hexSpacing * pxPerRad;
        const ring = Math.max(0, Math.min(3, Math.ceil(HIT_SLOP_PX / Math.max(cellPx, 0.1)) - 1));
        // Only a cell that is drawn: the globe hides its back, and the flat map
        // the cells that straddle the antimeridian.
        const drawn = view.progress === 1
            ? (cell: HexCell) => projectToGlobe(view, cell.center3d).z >= 0
            : (cell: HexCell) => cell.hideBelow === 0;
        const dotKey = hexAtPoint(latDeg, lonDeg, tier, ring, drawn);
        if (!dotKey) return NO_HIT;
        return { code: tier.cellCodes.get(dotKey) ?? null, dotKey, at: undefined };
    }, [baseTier, hexSpacing, levels, projection]);

    /**
     * Tells the page about a hover. Each report re-renders the Travel page, so
     * it hears only of changes it shows: the country, the region label and,
     * in the cities view, the hex.
     */
    const emitHover = useCallback((code: string | null, dotKey: string | null) => {
        const name = code ? (countryNames[code] ?? code) : null;
        const res = dotKey ? getResolution(dotKey) : 3;
        const visitedNames = dotKey
            ? (res === 3 ? visitedCityNames.get(dotKey) : detailInfo(res as DetailRes)?.cityNames.get(dotKey))
            : undefined;
        let area: string | undefined;
        // Neighbourhoods and suburbs are only in the zoom 10 tiles; the worker looks them up otherwise.
        if (dotKey && res >= 7 && placeKeys.startsWith('10/')) {
            const [lat, lon] = cellToLatLng(dotKey);
            area = placeAt(places, { lat, lon }, dotKey);
        }
        const label = code && name
            ? (visitedNames?.length ? visitedNames.join(', ') : area ? `${area}, ${name}` : getRegionHoverLabel(code, dotKey, name))
            : null;
        const key = `${code ?? ''}|${label ?? ''}|${dotKey ?? ''}`;
        const at = res >= DOOR_RES ? hoverPointRef.current : undefined;
        const flag = code ? `https://flagcdn.com/w80/${code.toLowerCase()}.png` : null;
        if (key !== lastHoverRef.current) {
            lastHoverRef.current = key;
            hoverLabelRef.current = label;
            onCountryHover?.(code, label, flag, dotKey);
        } else if (!at) return;
        if (!dotKey || !name || visitedNames?.length || (area && res < STREET_RES) || !onCountryHover) {
            placeLookup.cancel();
            return;
        }

        // With no better name, back to the map's own: another part of this hex may have had one.
        const refine = (place: string | null) => {
            const next = place ?? label;
            if (lastHoverRef.current !== key || next === hoverLabelRef.current) return;
            hoverLabelRef.current = next;
            onCountryHover(code, next, flag, dotKey);
        };
        const fallback = () => {
            if (!area) void loadRegionLevel(res).then(level => {
                // It can arrive after a better name, once the worker is back.
                if (hoverLabelRef.current === label) refine(hexPlaceLabel(dotKey, name, level));
            }).catch(() => {});
        };
        placeLookup.ask({ cell: dotKey, country: name, area, at }, refine, fallback);
    }, [countryNames, detailInfo, onCountryHover, placeKeys, placeLookup, places, visitedCityNames]);

    useEffect(() => {
        if (hoveredCountryRef.current) emitHover(hoveredCountryRef.current, dragRef.current.hoveredDotKey);
    }, [emitHover]);

    useEffect(() => () => {
        lastHoverRef.current = '';
        placeLookup.dispose();
    }, [placeLookup]);

    const setHover = useCallback((code: string | null, dotKey: string | null, at?: [number, number]) => {
        const drag = dragRef.current;
        hoverPointRef.current = at;
        if (code !== hoveredCountryRef.current || dotKey !== drag.hoveredDotKey) {
            hoveredCountryRef.current = code;
            stylesDirtyRef.current = true;
            requestDraw();
        }
        drag.hoveredDotKey = dotKey;
        const canvas = canvasRef.current;
        if (canvas) canvas.style.cursor = drag.isDragging ? 'grabbing' : (code ? 'crosshair' : 'grab');
        emitHover(code, dotKey);
    }, [emitHover, requestDraw]);

    const routeAtClientPoint = useCallback((clientX: number, clientY: number): RouteHit | null => {
        if (!preparedRoutes || !canvasRef.current) return null;
        const rect = canvasRef.current.getBoundingClientRect();
        return hitTestRoutes(routeFrameRef.current, clientX - rect.left, clientY - rect.top);
    }, [preparedRoutes]);

    /** Select whatever is under a mouse click. */
    const selectPin = useCallback((clientX: number, clientY: number) => {
        const view = viewRef.current;
        const rect = canvasRef.current?.getBoundingClientRect();
        if (!view || !rect) return false;
        const x = clientX - rect.left;
        const y = clientY - rect.top;
        if (onPickPoint) {
            const point = mapPointAt(view, x, y, projection);
            if (point) onPickPoint({
                lat: Number((point.lat * 180 / Math.PI).toFixed(6)),
                lon: Number((point.lon * 180 / Math.PI).toFixed(6)),
            });
            return true;
        }
        const id = nearestPin(pinFrame.current, x, y);
        if (!id || !onPinClick) return false;
        onPinClick(id, pinFrame.current.find(hit => hit.id === id)?.ids);
        return true;
    }, [projection, onPickPoint, onPinClick]);

    const selectAtPoint = useCallback((clientX: number, clientY: number) => {
        if (selectPin(clientX, clientY)) return;
        const routeHit = routeAtClientPoint(clientX, clientY);
        if (routeHit && onRouteClick) {
            onRouteClick(routeHit);
            return;
        }
        const { code, dotKey, at } = countryAtPoint(clientX, clientY);
        if (!code) return;

        setHover(code, dotKey, at);
        onCountryClick?.(code, countryNames[code] ?? code);
    }, [selectPin, routeAtClientPoint, onRouteClick, countryAtPoint, countryNames, onCountryClick, setHover]);

    /**
     * Touch has no hover pass, so a first tap previews the country or hex
     * (highlighting it and updating the readout) without opening the popup.
     * Tapping the same target again opens it; tapping ocean clears the preview.
     */
    const touchAtPoint = useCallback((clientX: number, clientY: number) => {
        if (selectPin(clientX, clientY)) return;
        const routeHit = routeAtClientPoint(clientX, clientY);
        if (routeHit && onRouteClick) {
            onRouteClick(routeHit);
            return;
        }
        const { code, dotKey, at } = countryAtPoint(clientX, clientY);
        if (!code) {
            setHover(null, null);
            return;
        }
        const alreadyPreviewed = dotKey !== null && dotKey === dragRef.current.hoveredDotKey && code === hoveredCountryRef.current;
        if (alreadyPreviewed) {
            onCountryClick?.(code, countryNames[code] ?? code);
            return;
        }
        setHover(code, dotKey, at);
    }, [selectPin, routeAtClientPoint, onRouteClick, countryAtPoint, countryNames, onCountryClick, setHover]);

    // Mouse events
    useEffect(() => {
        const handleWheel = (e: WheelEvent) => {
            if (!activeTier) return;
            e.preventDefault();
            dragRef.current.lastInteractionTime = performance.now();
            dragRef.current.velocityX = 0;
            releaseTargets(dragRef.current);
            cancelFollow();

            // Lines (Firefox) and pages arrive as counts, not pixels.
            const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 800 : 1;
            const limit = e.ctrlKey ? 20 : WHEEL_MAX_PX;
            const px = Math.max(-limit, Math.min(limit, e.deltaY * unit));
            const minZ = mode === '2d' ? 1.0 : 0.98;
            dragRef.current.targetZoom = Math.max(minZ, Math.min(MAX_ZOOM, dragRef.current.targetZoom * Math.exp(-px * (e.ctrlKey ? 0.009 : WHEEL_ZOOM_PER_PX))));

            // Store cursor position for cursor-centered zooming (applied per-frame in draw())
            if (canvasRef.current) {
                const rect = canvasRef.current.getBoundingClientRect();
                dragRef.current.zoomCursorX = (e.clientX - rect.left) - rect.width / 2;
                dragRef.current.zoomCursorY = (e.clientY - rect.top) - rect.height / 2;
            }

            requestDraw();
        };

        const handleTouchStart = (e: TouchEvent) => {
            if (!activeTier) return;
            // Not cancelled for one finger: that would stop the page scrolling
            // when the swipe turns out to be vertical. touch-action keeps the
            // browser from doing anything else with it.
            if (e.touches.length > 1) e.preventDefault();
            if (e.touches.length === 1) {
                dragRef.current.isDragging = true;
                dragRef.current.touchGesture = canvasRef.current?.style.touchAction === 'pan-y' ? 'undecided' : 'drag';
                dragRef.current.lastX = e.touches[0].clientX;
                dragRef.current.lastY = e.touches[0].clientY;
                dragRef.current.startX = e.touches[0].clientX;
                dragRef.current.startY = e.touches[0].clientY;
                dragRef.current.velocityX = 0;
                dragRef.current.lastInteractionTime = performance.now();
                // A selection is let go only once the finger moves: a tap
                // must not drop it (see touchmove).
            } else if (e.touches.length === 2) {
                dragRef.current.velocityX = 0;
                dragRef.current.isDragging = true;
                dragRef.current.lastInteractionTime = performance.now();
                // Two fingers are a pinch, which a held selection would fight.
                dragRef.current.touchGesture = 'drag';
                releaseTargets(dragRef.current);
                cancelFollow();
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                dragRef.current.pinchDist = Math.sqrt(dx * dx + dy * dy);
            }
        };

        const handleTouchMove = (e: TouchEvent) => {
            if (!activeTier) return;
            const drag = dragRef.current;
            if (e.touches.length === 1 && drag.touchGesture === 'undecided') {
                const dx = e.touches[0].clientX - drag.startX;
                const dy = e.touches[0].clientY - drag.startY;
                if (Math.hypot(dx, dy) < 6) return;
                drag.touchGesture = Math.abs(dy) > Math.abs(dx) ? 'scroll' : 'drag';
                if (drag.touchGesture === 'scroll') drag.isDragging = false;
            }
            // The page is scrolling: leave the globe where it is.
            if (drag.touchGesture === 'scroll' || !e.cancelable) return;
            e.preventDefault();

            if (e.touches.length === 1 && dragRef.current.isDragging) {
                dragRef.current.lastInteractionTime = performance.now();
                if (movedPastThreshold(dragRef.current, e.touches[0].clientX, e.touches[0].clientY)) {
                    releaseTargets(dragRef.current);
                    cancelFollow();
                }
                const dx = e.touches[0].clientX - dragRef.current.lastX;
                const dy = e.touches[0].clientY - dragRef.current.lastY;
                dragRef.current.lastX = e.touches[0].clientX;
                dragRef.current.lastY = e.touches[0].clientY;

                if (mode === '3d') {
                    const rotDelta = -dx * DRAG_RAD_PER_PX / dragRef.current.zoom;
                    animRef.current.rotation += rotDelta;
                    dragRef.current.velocityX = rotDelta; // Save for momentum
                    dragRef.current.offsetLat -= dy * DRAG_RAD_PER_PX / dragRef.current.zoom;
                    dragRef.current.offsetLat = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, dragRef.current.offsetLat));
                } else if (mode === '2d') {
                    dragRef.current.panX += rubberDelta(dragRef.current.panX, dx, dragRef.current.boundX);
                    dragRef.current.panY += rubberDelta(dragRef.current.panY, dy, dragRef.current.boundY);
                }
            } else if (e.touches.length === 2) {
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                const newDist = Math.sqrt(dx * dx + dy * dy);
                if (dragRef.current.pinchDist) {
                    const minZ = mode === '2d' ? 1.0 : 0.98;
                    // Proportional, as the wheel is: at 20x an additive step would barely move.
                    dragRef.current.targetZoom = Math.max(minZ, Math.min(MAX_ZOOM, dragRef.current.targetZoom * (newDist / dragRef.current.pinchDist)));

                    // Store pinch midpoint for cursor-centered zooming (applied per-frame in draw())
                    if (canvasRef.current) {
                        const rect = canvasRef.current.getBoundingClientRect();
                        dragRef.current.zoomCursorX = ((e.touches[0].clientX + e.touches[1].clientX) / 2 - rect.left) - rect.width / 2;
                        dragRef.current.zoomCursorY = ((e.touches[0].clientY + e.touches[1].clientY) / 2 - rect.top) - rect.height / 2;
                    }
                }
                dragRef.current.pinchDist = newDist;
            }

            requestDraw();
        };

        const handleTouchEnd = (e: TouchEvent) => {
            // No strict preventDefault here to allow tap-to-click events if needed natively
            const wasDragging = dragRef.current.isDragging && !dragRef.current.pinchDist;
            dragRef.current.isDragging = false;
            dragRef.current.pinchDist = 0;
            dragRef.current.lastInteractionTime = performance.now();
            // Let go: momentum, or the flat map springing back inside its edge.
            requestDraw();

            // Selection is done here rather than by the click a tap produces,
            // which arrives late and after the touch has already been read.
            // A finger that travelled more than 5px was a drag, not a tap.
            const touch = e.changedTouches[0];
            const gesture = dragRef.current.touchGesture;
            if (e.touches.length === 0) dragRef.current.touchGesture = 'idle';
            // touchstart no longer cancels a one-finger touch, so the browser
            // follows it with mouse events and a click. After a pan that click
            // would select whatever is under the finger, and after a tap it
            // would select a second time; the touch has been read here already.
            if (gesture !== 'scroll' && e.cancelable) e.preventDefault();
            if (e.type === 'touchcancel' || !wasDragging || !touch) return;
            const dx = touch.clientX - dragRef.current.startX;
            const dy = touch.clientY - dragRef.current.startY;
            if (Math.sqrt(dx * dx + dy * dy) > 5) return;

            touchAtPoint(touch.clientX, touch.clientY);
        };

        const canvas = canvasRef.current;
        if (canvas) {
            canvas.addEventListener('wheel', handleWheel, { passive: false });
            canvas.addEventListener('touchstart', handleTouchStart, { passive: false });
            canvas.addEventListener('touchmove', handleTouchMove, { passive: false });
            canvas.addEventListener('touchend', handleTouchEnd, { passive: false });
            canvas.addEventListener('touchcancel', handleTouchEnd, { passive: false });
        }
        return () => {
            if (canvas) {
                canvas.removeEventListener('wheel', handleWheel);
                canvas.removeEventListener('touchstart', handleTouchStart);
                canvas.removeEventListener('touchmove', handleTouchMove);
                canvas.removeEventListener('touchend', handleTouchEnd);
                canvas.removeEventListener('touchcancel', handleTouchEnd);
            }
        };
    }, [activeTier, mode, touchAtPoint, requestDraw, cancelFollow]);

    const handleMouseDown = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
        if (!activeTier) return;
        dragRef.current.isDragging = true;
        dragRef.current.lastX = e.clientX;
        dragRef.current.lastY = e.clientY;
        dragRef.current.startX = e.clientX;
        dragRef.current.startY = e.clientY;
        dragRef.current.velocityX = 0;
        dragRef.current.lastInteractionTime = performance.now();
        e.currentTarget.style.cursor = 'grabbing';
        // A still click leaves a selection held; moving past the threshold
        // lets it go (see handleMouseMove).
    }, [activeTier]);

    const handleMouseUp = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
        dragRef.current.isDragging = false;
        dragRef.current.lastInteractionTime = performance.now();
        // Hover waited out the drag; catch it up with what is under the pointer now.
        const { code, dotKey, at } = countryAtPoint(e.clientX, e.clientY);
        setHover(code, dotKey, at);
        // Let go: momentum, or the flat map springing back inside its edge.
        requestDraw();
    }, [countryAtPoint, setHover, requestDraw]);

    const handleMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
        if (!canvasRef.current || !activeTier) return;
        const drag = dragRef.current;

        // Handle dragging map
        if (drag.isDragging) {
            drag.lastInteractionTime = performance.now();
            const moved = movedPastThreshold(drag, e.clientX, e.clientY);
            if (moved) {
                releaseTargets(drag);
                cancelFollow();
            }
            const dx = e.clientX - drag.lastX;
            const dy = e.clientY - drag.lastY;
            drag.lastX = e.clientX;
            drag.lastY = e.clientY;

            if (mode === '3d') {
                // Update rotation instantly (inverted dx)
                const rotDelta = -dx * DRAG_RAD_PER_PX / drag.zoom;
                animRef.current.rotation += rotDelta;
                drag.velocityX = rotDelta; // Save for momentum

                // Update latitude tilt (inverted dy), limit range so we don't go upside down
                drag.offsetLat -= dy * DRAG_RAD_PER_PX / drag.zoom;
                drag.offsetLat = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, drag.offsetLat));
            } else if (mode === '2d') {
                drag.panX += rubberDelta(drag.panX, dx, drag.boundX);
                drag.panY += rubberDelta(drag.panY, dy, drag.boundY);
            }

            // A resting map has stopped its loop, so a drag wakes it.
            requestDraw();
            // Mid-drag the map is moving under the pointer; hover waits for it to stop.
            if (moved) return;
        }

        const routeHit = routeAtClientPoint(e.clientX, e.clientY);
        const prevRoute = hoveredRouteRef.current;
        if (routeHit?.type !== prevRoute?.type || routeHit?.key !== prevRoute?.key) {
            hoveredRouteRef.current = routeHit;
            onRouteHover?.(routeHit);
            requestDraw();
        }
        if (routeHit && canvasRef.current) {
            canvasRef.current.style.cursor = 'pointer';
            return;
        }

        const { code, dotKey, at } = countryAtPoint(e.clientX, e.clientY);
        // In a hex named by door, a move inside it can change the name.
        if (levels.shownRes < DOOR_RES && code === hoveredCountryRef.current && dotKey === drag.hoveredDotKey) return;
        setHover(code, dotKey, at);
    }, [activeTier, mode, cancelFollow, routeAtClientPoint, onRouteHover, countryAtPoint, setHover, requestDraw, levels]);

    const handleMouseLeave = useCallback(() => {
        dragRef.current.isDragging = false;
        if (hoveredRouteRef.current) {
            hoveredRouteRef.current = null;
            onRouteHover?.(null);
        }
        setHover(null, null);
        requestDraw();
    }, [onRouteHover, setHover, requestDraw]);

    const handleClick = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
        // Calculate the total distance moved between pointer start and release
        const dx = e.clientX - dragRef.current.startX;
        const dy = e.clientY - dragRef.current.startY;
        const distance = Math.sqrt(dx * dx + dy * dy);

        // If the pointer moved more than 5px, treat it as a drag/scroll, not a click
        if (distance > 5) {
            return;
        }

        selectAtPoint(e.clientX, e.clientY);
    }, [selectAtPoint]);


    // The legend's swatches are the draw loop's own colours, so the two cannot drift.
    const legendPalette = resolvedTheme === 'dark' ? DOT_PALETTE.dark : DOT_PALETTE.light;
    // What the size control says: the size showing, and whether it is held.
    // Held at a fine tier with a coarser tier standing in when zoomed out, it says so rather than claiming the coarser tier is held.
    const sizeReadout = hexSize === 'auto'
        ? formatHexSize(shownRes)
        : shownRes !== hexSize
            ? `${formatHexSize(hexSize)} · zoom in`
            : `${formatHexSize(hexSize)} · held`;

    const activeRouteModes = useMemo(() => {
        if (!routes?.length) return [];
        return [...new Set(routes.map(r => r.kind))];
    }, [routes]);
    const hasCapitalHubs = useMemo(
        () => Boolean(worldHubs?.some(h => h.kind === 'capital')),
        [worldHubs],
    );
    const legendAccent = surfaceAccentColor(surface?.look, resolvedTheme === 'dark', legendPalette.visited).css;
    const source = look === 'survey' ? ['https://opentopomap.org/about', 'OpenTopoMap / OSM']
        : look === 'classic' || look === 'street' ? ['https://www.openstreetmap.org/copyright', '© OpenStreetMap']
        : look === 'topographic' ? (shownRes >= 6
            ? ['https://registry.opendata.aws/terrain-tiles/', 'AWS Terrain']
            : ['https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/topography-bathymetry-maps/', 'NASA / GEBCO'])
        : shownRes >= 6
            ? ['https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9', 'Esri World Imagery']
            : ['https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-map/', 'NASA Blue Marble'];
    const locationName = userLocation && placeKeys.startsWith('10/') && placeAt(places, userLocation);
    const legend = (
        <div className="dot-matrix-legend" role="group" aria-label="Visited places">
            <span><i aria-hidden="true" className="dot-matrix-legend-swatch" style={{ background: surface ? legendAccent : legendPalette.city }} />{visitedCities?.length ?? 0} {visitedCities?.length === 1 ? 'city' : 'cities'}</span>
            <span><i aria-hidden="true" className="dot-matrix-legend-boundary" style={{ borderColor: surface ? legendAccent : legendPalette.visited }} />{visitedSet.size} {visitedSet.size === 1 ? 'country' : 'countries'}</span>
            {hasCapitalHubs && (
                <span><i aria-hidden="true" className="dot-matrix-legend-swatch" style={{ background: resolvedTheme === 'dark' ? '#a78bfa' : '#7c3aed' }} />Capitals</span>
            )}
            {activeRouteModes.map(modeKind => {
                const entry = MODE_LEGEND_COLORS[modeKind];
                return (
                    <span key={modeKind}>
                        <i aria-hidden="true" className="dot-matrix-legend-swatch" style={{ background: resolvedTheme === 'dark' ? entry.dark : entry.light }} />
                        {entry.label}
                    </span>
                );
            })}
            {userLocation && (
                <span><i aria-hidden="true" className="dot-matrix-legend-swatch" style={{ background: '#1877e5', borderRadius: '50%' }} />You{locationName ? ` · ${locationName}` : ''} · ±{Math.ceil(userLocation.accuracy)} m</span>
            )}
        </div>
    );

    if (mapError) return <div role="status" className="flex min-h-64 items-center justify-center rounded-xl border border-border p-6 text-center text-sm text-muted-foreground">The map is unavailable. You can still explore countries and city journals from the list.</div>;

    return (
        <div className={`dot-matrix-map-slot ${className}`}>
            <div className="dot-matrix-map-container isolate">
            {!activeTier && (
                <div className="dot-matrix-loading">
                    <div className="dot-matrix-loading-dots">
                        <span /><span /><span />
                    </div>
                </div>
            )}
            {/* Cells and borders, drawn by WebGL. The canvas over it carries
                the solar shading, the selection's glow and every pointer event. */}
            <div className="relative h-full">
                <canvas ref={oceanCanvasRef} className="dot-matrix-map-gl" aria-hidden="true" />
                <canvas ref={glCanvasRef} className="dot-matrix-map-gl" aria-hidden="true" />
                <canvas
                    ref={canvasRef}
                    className="dot-matrix-map-canvas"
                    role="img"
                    aria-label={`${MAP_SURFACES[look]} ${mode === '3d' ? 'globe' : 'map'}${plain ? '' : ' of visited places'}${daylight ? ' with live daylight' : ''}`}
                    style={{ width: '100%', height: '100%', cursor: 'grab' }}
                    onMouseDown={handleMouseDown}
                    onMouseUp={handleMouseUp}
                    onMouseMove={handleMouseMove}
                    onMouseLeave={handleMouseLeave}
                    onClick={handleClick}
                />
            </div>
            <canvas ref={snapshotRef} width={0} className="dot-matrix-map-gl opacity-0 mix-blend-plus-lighter" aria-hidden="true" />
            {loadingSurface && <span role="status" className="dot-matrix-surface-note">Loading map colours…</span>}
            {(surfaceFailed || detailFailed) && (
                <div className="dot-matrix-surface-note">
                    <span role="status">{surfaceFailed ? 'Map colours unavailable.' : 'Showing regional colours. Local detail unavailable.'}</span>{' '}
                    <button type="button" onClick={() => void retrySurface()} className="underline">Retry</button>
                </div>
            )}
            </div>
            {activeTier && <>
                <div className="atlas-controls" role="group" aria-label="Map controls" data-folded={foldTools || undefined}>
                    <DropdownMenu modal={false}>
                        <DropdownMenuTrigger aria-label={`Map appearance: ${MAP_SURFACES[look]}`}>
                            <span aria-hidden="true" className={`dot-matrix-surface-chip dot-matrix-surface-chip--${look}`} />
                            <span className="atlas-style-label">{MAP_SURFACES[look]}</span>
                            <ChevronDown size={14} aria-hidden="true" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" side="top" className="w-72 max-w-[calc(100vw-2rem)] max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto">
                            <DropdownMenuLabel>Map style</DropdownMenuLabel>
                            <DropdownMenuRadioGroup value={look} onValueChange={chooseLook} className="grid grid-cols-2 gap-1">
                                {Object.entries(MAP_SURFACES).map(([value, label]) => (
                                    <DropdownMenuRadioItem key={value} value={value} className="flex-col gap-1 px-1 py-2 text-xs data-[state=checked]:bg-secondary">
                                        <span aria-hidden="true" className={`dot-matrix-surface-chip dot-matrix-surface-chip--${value}`} />
                                        {value === 'survey' ? 'Military survey' : label}
                                    </DropdownMenuRadioItem>
                                ))}
                            </DropdownMenuRadioGroup>
                        </DropdownMenuContent>
                    </DropdownMenu>
                    {satelliteGlobe && (
                        <label className="atlas-satellite-option">
                            Live daylight
                            <Switch aria-label="Live daylight" checked={showDaylight} onCheckedChange={toggleDaylight} />
                        </label>
                    )}
                    {mode === '2d' && <DropdownMenu modal={false}>
                        <DropdownMenuTrigger
                            className={look === 'satellite' ? 'atlas-satellite-option' : undefined}
                            title={projection.note}
                            aria-label={`Projection: ${projection.label}. Choose another`}
                        >
                            <span className="atlas-projection">{projection.label}</span><MapIcon size={16} className="atlas-projection-icon" aria-hidden="true" />
                            <ChevronDown aria-hidden="true" className="w-3.5 h-3.5" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" side="top" className="w-72">
                            <DropdownMenuRadioGroup value={projectionId} onValueChange={chooseProjection}>
                                {MAP_PROJECTIONS.map((option) => (
                                    <DropdownMenuRadioItem key={option.id} value={option.id} className="flex-col items-start gap-1">
                                        <span className="font-semibold">{option.label}</span>
                                        <span className="text-xs text-muted-foreground">{option.note}</span>
                                    </DropdownMenuRadioItem>
                                ))}
                            </DropdownMenuRadioGroup>
                        </DropdownMenuContent>
                    </DropdownMenu>}
                    <div className="atlas-tools">
                    {!plain && <button
                        type="button"
                        onClick={locateUser}
                        disabled={locating}
                        className={userLocation ? 'text-chart-2' : locationDenied ? 'text-destructive' : undefined}
                        aria-label={userLocation ? 'Center on your current location' : locationDenied ? 'Location access unavailable. Try again' : 'Find your current location'}
                        aria-pressed={userLocation !== null}
                        title={userLocation ? 'Refresh your current location' : locationDenied ? 'Location access was declined or unavailable' : 'Show your current location'}
                    >
                        <LocateFixed aria-hidden="true" className={`w-3.5 h-3.5 ${locating ? 'animate-pulse' : ''}`} />
                    </button>}
                    {/* Holds the globe still for two minutes: no idle spin, no easing
                        back level. Only over the globe, which is all that turns. */}
                    {mode === '3d' && (
                        <button
                            type="button"
                            onClick={toggleSpinLock}
                            aria-label={spinLocked ? 'Globe held still. Let it turn again' : 'Hold the globe still for two minutes'}
                            aria-pressed={spinLocked}
                            title={spinLocked ? 'Held still: turns again after two minutes' : 'Hold still for two minutes'}
                        >
                            {spinLocked ? <Lock aria-hidden="true" className="w-3.5 h-3.5" /> : <LockOpen aria-hidden="true" className="w-3.5 h-3.5" />}
                        </button>
                    )}
                    </div>
                    <div className="atlas-zoom">
                        <button
                            type="button"
                            onClick={() => zoomBy(1 / ZOOM_BUTTON_STEP)}
                            aria-label="Zoom out"
                        >
                            <Minus aria-hidden="true" className="w-3.5 h-3.5" />
                        </button>
                        {glReady && <DropdownMenu modal={false}>
                            <DropdownMenuTrigger
                                className="atlas-detail"
                                title={hexSize === 'auto' ? 'Hex size follows the zoom' : 'Hex size held'}
                                aria-label={`${sizeReadout}. Choose a size`}
                            >
                                {sizeReadout}
                                <ChevronDown aria-hidden="true" className="w-3.5 h-3.5" />
                            </DropdownMenuTrigger>
                            <DropdownMenuContent
                                align="end"
                                side="top"
                                collisionPadding={12}
                                className="w-72 max-h-[min(26rem,var(--radix-dropdown-menu-content-available-height))] overflow-y-auto"
                            >
                                <DropdownMenuRadioGroup value={String(hexSize)} onValueChange={chooseHexSize}>
                                    {HEX_SIZE_CHOICES.map((option) => (
                                        <DropdownMenuRadioItem key={option.value} value={String(option.value)} className="flex-col items-start gap-1">
                                            <span className="font-semibold">{option.label}</span>
                                            <span className="text-xs text-muted-foreground">{option.note}</span>
                                        </DropdownMenuRadioItem>
                                    ))}
                                </DropdownMenuRadioGroup>
                            </DropdownMenuContent>
                        </DropdownMenu>}
                        <button
                            type="button"
                            onClick={() => zoomBy(ZOOM_BUTTON_STEP)}
                            aria-label="Zoom in"
                        >
                            <Plus aria-hidden="true" className="w-3.5 h-3.5" />
                        </button>
                    </div>
                    <button
                        onClick={switchMode}
                        aria-label={mode === '2d' ? 'Show 3D globe' : 'Show 2D map'}
                        title={mode === '2d' ? 'Show globe' : 'Show flat map'}
                    >
                        {mode === '2d' ? <Globe className="w-4 h-4" /> : <MapIcon className="w-4 h-4" />}
                        <span>{mode === '2d' ? '3D' : '2D'}</span>
                    </button>
                </div>
                <div className="atlas-footer">
                    {!plain && legend}
                    {surfaceColorLegend(look)?.map(item => (
                        <span className="atlas-key" key={item.label}>
                            <i aria-hidden="true" className="dot-matrix-legend-swatch" style={{ background: item.color }} />
                            {item.label}
                        </span>
                    ))}
                    <div className="atlas-sources">
                        <a href="https://www.geonames.org/" target="_blank" rel="noopener noreferrer">GeoNames</a>
                        {(placeKeys || shownRes >= 7) && look !== 'classic' && look !== 'street' && <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a>}
                        {surface && <a href={source[0]} target="_blank" rel="noopener noreferrer">{source[1]}</a>}
                    </div>
                </div>
            </>}
        </div>
    );
}

export type { DotMatrixGlobeProps };
