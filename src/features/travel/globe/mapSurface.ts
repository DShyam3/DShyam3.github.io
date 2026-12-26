import { useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { loadFineMapSurface, loadMapSurface } from './loadMapSurface';

export const MAP_SURFACES = {
    classic: 'Classic',
    topographic: 'Topographic',
    satellite: 'Satellite',
    street: 'Street',
    tabletop: 'Tabletop',
    survey: 'Survey',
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
        case 'survey':
            return 6;
        case 'tabletop':
            return 9;
    }
}

/** Whether a surface samples its slippy-tile atlas per-fragment inside each hex. */
export function isPerPixelTileSurface(look: MapSurface): boolean {
    return look === 'classic' || look === 'street' || look === 'survey';
}

/** Ocean disc / projection background colours for each surface mode. */
export function surfaceOceanColors(look: MapSurface, isDark = false): { ocean: string; oceanEdge: string } {
    switch (look) {
        case 'classic':
            return isDark
                ? { ocean: '#234844', oceanEdge: '#102a2b' }
                : { ocean: '#6b8e88', oceanEdge: '#486863' };
        case 'survey':
            // Fixed print colours in both themes. Mix the light sky pigment into card stock.
            return { ocean: 'rgb(172 185 194)', oceanEdge: 'rgb(142 161 180)' };
        case 'tabletop':
            return { ocean: '#1d5c82', oceanEdge: '#113c57' };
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
        case 'survey':
            return { rgb: [154 / 255, 29 / 255, 40 / 255], css: 'hsl(355 68% 36%)' };
        case 'tabletop':
            return { rgb: [1, 196 / 255, 46 / 255], css: '#ffc42e' };
        case 'topographic':
        case 'satellite':
        case 'street':
            return { rgb: [1, 87 / 255, 31 / 255], css: '#ff571f' };
        case 'classic':
        default:
            return isDark
                ? { rgb: [1, 207 / 255, 130 / 255], css: '#ffcf82' }
                : { rgb: [176 / 255, 42 / 255, 32 / 255], css: look ? '#b02a20' : fallbackCss };
    }
}

export function readSurface(): MapSurface {
    try {
        const stored = window.localStorage.getItem(STORAGE_KEY);
        if (stored === 'night') return 'satellite';
        if (stored === 'recon' || stored === 'military') return 'survey';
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
        case 'tabletop':
            return [
                { label: 'Forest', color: '#296b3d' },
                { label: 'Meadow', color: '#75b552' },
                { label: 'Dunes', color: '#e6c275' },
                { label: 'Stone', color: '#8f9499' },
                { label: 'Snow', color: '#ebf5fc' },
            ];
        default:
            return null;
    }
}

export function useMapSurface(showFine: boolean) {
    const [look, setLook] = useState(readSurface);
    const usesSatBase = look === 'satellite' || look === 'tabletop';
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
