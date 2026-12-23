import { readFileSignature } from '@/lib/file-signature';

export type PhotoPoint = { lat: number; lon: number };

export function photoPoint(gps: { latitude?: unknown; longitude?: unknown } | null | undefined): PhotoPoint | null {
  const lat = gps?.latitude;
  const lon = gps?.longitude;
  if (typeof lat !== 'number' || typeof lon !== 'number' || !(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return null;
  return { lat, lon };
}

/** Read one file at a time and retain only coordinates for the current map. */
export async function readPhotoLocations(files: File[], signal: AbortSignal, progress: (count: number) => void) {
  const { default: { gps } } = await import('exifr');
  const points: PhotoPoint[] = [];
  for (let i = 0; i < files.length; i++) {
    if (signal.aborted) break;
    const file = files[i];
    try {
      if (await readFileSignature(file, ['jpeg', 'heic', 'png'])) {
        const point = photoPoint(await gps(file));
        if (point) points.push(point);
      }
    } catch {
      // A damaged or unsupported photo counts as unmapped and cannot block the rest.
    }
    if (!signal.aborted && (i + 1) % 10 === 0) progress(i + 1);
  }
  return points;
}
