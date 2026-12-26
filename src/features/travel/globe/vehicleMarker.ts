import type { TravelTransportKind } from '@/features/travel/journal-types';

type AircraftSilhouette = 'quad' | 'wide' | 'narrow' | 'turboprop';

function classifyAircraft(vehicleType?: string | null): AircraftSilhouette {
  const name = (vehicleType ?? '').toLowerCase();
  if (/a38[08]|a34|747|b74|\b(388|34[2356]|74[48f])\b|il-?96|an-?124/.test(name)) return 'quad';
  if (/a35|a33|a300|a310|787|777|767|b78|b77|b76|\b(35[09k]|33[02389]|78[89x]|77[23wl]|76[234])\b|md-?11|dc-?10|l-?1011/.test(name)) return 'wide';
  if (/atr|\bat[47]\d\b|dash|q400|dhc|dh8|saab|beech|king air|cessna|pilatus|twin otter|fokker 50|do-?328/.test(name)) return 'turboprop';
  return 'narrow';
}

// North-facing silhouettes share a 24 × 24 viewBox in both Canvas and SVG.
const AIRCRAFT_PATHS: Record<AircraftSilhouette, string> = {
  quad:
    'M12 1.2 C13.1 1.2 13.7 3 13.7 5.5 V8 L15.7 9.3 V7.7 H17.3 V10.3 L18.8 11.3 V9.8 H20.2 V12.2 L23 14 V15.4 L13.7 13 V16 L13.2 18.4 L17.2 20.4 V21.8 L12.9 20.6 L12 22.4 L11.1 20.6 L6.8 21.8 V20.4 L10.8 18.4 L10.3 16 V13 L1 15.4 V14 L3.8 12.2 V9.8 H5.2 V11.3 L6.7 10.3 V7.7 H8.3 V9.3 L10.3 8 V5.5 C10.3 3 10.9 1.2 12 1.2 Z',
  wide:
    'M12 1 C12.9 1 13.4 2.8 13.4 5.2 V8 L16 9.7 V7.7 H17.9 V10.9 L23 14.1 V15.3 L13.4 12.9 V16 L13 18.7 L16.8 20.6 V21.9 L12.8 20.8 L12 22.6 L11.2 20.8 L7.2 21.9 V20.6 L11 18.7 L10.6 16 V12.9 L1 15.3 V14.1 L6.1 10.9 V7.7 H8 V9.7 L10.6 8 V5.2 C10.6 2.8 11.1 1 12 1 Z',
  narrow:
    'M12 1.8 C12.8 1.8 13.2 3.3 13.2 5.4 V8.6 L15.5 10 V8.4 H17 V10.9 L21.8 14 V15.4 L13.2 13 V16 L12.9 18.6 L16.2 20.3 V21.6 L12.7 20.6 L12 22 L11.3 20.6 L7.8 21.6 V20.3 L11.1 18.6 L10.8 16 V13 L2.2 15.4 V14 L7 10.9 V8.4 H8.5 V10 L10.8 8.6 V5.4 C10.8 3.3 11.2 1.8 12 1.8 Z',
  turboprop:
    'M12 2.2 C12.7 2.2 13.1 3.6 13.1 5.6 V9.4 H16 V7 H17.6 V9.4 L21.8 9.8 V12 L13.1 12.2 V18.8 L16.4 19.6 V21 L12.6 20.5 L12 21.8 L11.4 20.5 L7.6 21 V19.6 L10.9 18.8 V12.2 L2.2 12 V9.8 L6.4 9.4 V7 H8 V9.4 H10.9 V5.6 C10.9 3.6 11.3 2.2 12 2.2 Z',
};

const MARINE_SHIP_PATH = 'M12 1 L17 8 V22 H7 V8 Z';
const RAIL_CAPSULE_PATH = 'M12 2.5 C14.6 2.5 16 5.2 16 8.5 L16 19.5 C16 20.6 15.1 21.5 14 21.5 L10 21.5 C8.9 21.5 8 20.6 8 19.5 L8 8.5 C8 5.2 9.4 2.5 12 2.5 Z';
const ROAD_CHEVRON_PATH = 'M12 3 L19 20 L12 16.5 L5 20 Z';

export function vehicleMarker(kind: TravelTransportKind, vehicleType?: string | null): { path: string; scale: number } {
  if (kind === 'flight') {
    const family = classifyAircraft(vehicleType);
    return { path: AIRCRAFT_PATHS[family], scale: family === 'quad' ? 1.12 : family === 'wide' ? 1.04 : 0.94 };
  }
  if (kind === 'ferry') return { path: MARINE_SHIP_PATH, scale: 0.85 };
  if (kind === 'train') return { path: RAIL_CAPSULE_PATH, scale: 0.82 };
  return { path: ROAD_CHEVRON_PATH, scale: 0.8 };
}
