import { useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { loadFineMapSurface, loadMapSurface } from './loadMapSurface';

export const MAP_SURFACES = {
    classic: 'Classic',
    topographic: 'Topographic',
    bathymetry: 'Ocean floor',
    satellite: 'Satellite mosaic',
    street: 'Street map',
    night: 'Night lights',
    recon: 'Tactical recon',
    military: 'Military staff',
    tabletop: 'Tabletop realms',
} as const;

export type MapSurface = keyof typeof MAP_SURFACES;
const STORAGE_KEY = 'travel-map-surface';

function isSurface(value: string | null): value is MapSurface {
    return value !== null && Object.prototype.hasOwnProperty.call(MAP_SURFACES, value);
}

/** Integer shader mode id (`u_styleMode`) passed to `HEX_VERTEX` and `HEX_FRAGMENT`. */
export function surfaceStyleId(look: MapSurface, isDark: boolean): number {
    switch (look) {
        case 'classic':
            return isDark ? 8 : 7;
        case 'topographic':
            return 1;
        case 'satellite':
            return 2;
        case 'street':
            return 3;
        case 'night':
            return 4;
        case 'recon':
            return 5;
        case 'military':
            return 6;
        case 'tabletop':
            return 9;
        case 'bathymetry':
            return 10;
    }
}

/** Whether a surface samples its slippy-tile atlas per-fragment inside each hex. */
export function isPerPixelTileSurface(look: MapSurface): boolean {
    return (
        look === 'classic' ||
        look === 'bathymetry' ||
        look === 'street' ||
        look === 'night' ||
        look === 'recon' ||
        look === 'military'
    );
}

/** Ocean disc / projection background colours for each surface mode. */
export function surfaceOceanColors(look: MapSurface, isDark = false): { ocean: string; oceanEdge: string } {
    switch (look) {
        case 'classic':
            return isDark
                ? { ocean: '#08223a', oceanEdge: '#041424' }
                : { ocean: '#6b8e88', oceanEdge: '#486863' };
        case 'night':
            return { ocean: '#040914', oceanEdge: '#02040a' };
        case 'recon':
            return { ocean: '#0d061c', oceanEdge: '#05020b' };
        case 'military':
            return { ocean: '#b9d3df', oceanEdge: '#96b8c8' };
        case 'tabletop':
            return { ocean: '#1d5c82', oceanEdge: '#113c57' };
        case 'bathymetry':
            return { ocean: '#2b2827', oceanEdge: '#151314' };
        default:
            return { ocean: '#254e67', oceanEdge: '#17364d' };
    }
}

/** Country border / visited-city accent colour (`[r, g, b]` in 0..1 and CSS hex) per surface. */
export function surfaceAccentColor(look: MapSurface | undefined, isDark: boolean, fallbackCss: string): {
    rgb: readonly [number, number, number];
    css: string;
} {
    switch (look) {
        case 'night':
            return { rgb: [56 / 255, 226 / 255, 248 / 255], css: '#38e2f8' };
        case 'recon':
            return { rgb: [1, 94 / 255, 36 / 255], css: '#ff5e24' };
        case 'military':
            return { rgb: [214 / 255, 34 / 255, 34 / 255], css: '#d62222' };
        case 'tabletop':
            return { rgb: [1, 196 / 255, 46 / 255], css: '#ffc42e' };
        case 'topographic':
        case 'bathymetry':
        case 'satellite':
        case 'street':
            return { rgb: [1, 87 / 255, 31 / 255], css: '#ff571f' };
        case 'classic':
        default:
            return isDark
                ? { rgb: [1, 146 / 255, 48 / 255], css: '#ff9230' }
                : { rgb: [176 / 255, 42 / 255, 32 / 255], css: fallbackCss };
    }
}

function readSurface(): MapSurface {
    try {
        const stored = window.localStorage.getItem(STORAGE_KEY);
        if (stored === 'vintage' || stored === 'blueprint') return 'classic';
        if (isSurface(stored)) return stored;
    } catch {
        // Storage can be unavailable in private browsing.
    }
    return 'classic';
}

export interface SurfaceLegendItem {
    label: string;
    color: string;
}

/** Optional colour key shown beneath the appearance selector for colour-coded terrain modes. */
export function surfaceColorLegend(look: MapSurface): readonly SurfaceLegendItem[] | null {
    switch (look) {
        case 'topographic':
            return [
                { label: 'Lowland', color: '#9eae83' },
                { label: 'Hills', color: '#d6d09b' },
                { label: '1,000 m', color: '#d7ad79' },
                { label: '2,500 m', color: '#b58c6a' },
                { label: 'Peaks', color: '#f3ede0' },
            ];
        case 'bathymetry':
            return [
                { label: 'Trench', color: '#1f1c1d' },
                { label: 'Abyssal', color: '#3a3634' },
                { label: 'Ridge', color: '#655c52' },
                { label: 'Shelf', color: '#b9a788' },
                { label: 'Peaks', color: '#e8e0d0' },
            ];
        case 'tabletop':
            return [
                { label: 'Forest', color: '#296b3d' },
                { label: 'Meadow', color: '#75b552' },
                { label: 'Dunes', color: '#e6c275' },
                { label: 'Stone', color: '#8f9499' },
                { label: 'Snow', color: '#ebf5fc' },
            ];
        case 'night':
            return [
                { label: 'Unlit', color: '#091121' },
                { label: 'Towns', color: '#ff9e2e' },
                { label: 'Metros', color: '#fff2bf' },
            ];
        case 'recon':
            return [
                { label: 'Terrain', color: '#211245' },
                { label: 'Canopy', color: '#2e856b' },
                { label: 'Thermal', color: '#ff5e24' },
            ];
        default:
            return null;
    }
}

export function useMapSurface(showFine: boolean) {
    const [look, setLook] = useState(readSurface);
    const usesSatBase = look === 'satellite' || look === 'night' || look === 'recon' || look === 'tabletop';
    const baseLook: 'topographic' | 'satellite' = usesSatBase ? 'satellite' : 'topographic';
    const query = useQuery({
        queryKey: ['travel', 'map-surface', baseLook],
        queryFn: () => loadMapSurface(baseLook),
        placeholderData: keepPreviousData,
        staleTime: Infinity,
        structuralSharing: false,
        retry: false,
    });

    const visibleBaseLook: 'topographic' | 'satellite' = query.data?.look ?? baseLook;
    const fine = useQuery({
        queryKey: ['travel', 'map-surface-detail', visibleBaseLook],
        queryFn: () => loadFineMapSurface(visibleBaseLook),
        enabled: showFine,
        staleTime: Infinity,
        structuralSharing: false,
        retry: false,
    });
    const surface = useMemo(() => {
        const current = query.data;
        if (!current) return undefined;
        return { ...current, look, fineImages: showFine ? fine.data : undefined };
    }, [query.data, fine.data, look, showFine]);

    function chooseLook(value: string) {
        if (!isSurface(value)) return;
        setLook(value);
        try {
            window.localStorage.setItem(STORAGE_KEY, value);
        } catch {
            // Keep the choice for this visit.
        }
    }

    return {
        look, chooseLook, surface,
        loading: query.isFetching,
        failed: query.isError,
        detailFailed: showFine && !query.isError && fine.isError,
        retry: query.isError ? query.refetch : fine.refetch,
    };
}
