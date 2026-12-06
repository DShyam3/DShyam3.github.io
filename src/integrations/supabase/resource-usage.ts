/** Classifies browser resource-timing entries (image, tile, script loads) into usage samples. */

export interface ResourceEntryLike {
  name: string;
  initiatorType: string;
  duration: number;
  responseStatus?: number;
}

export interface ResourceUsage {
  provider: string;
  endpoint: string;
  statusCode: number | null;
  durationMs: number;
}

const CODE_RECORDED_HOSTS = new Set(['openlibrary.org', 'www.googleapis.com']);
const SCRIPTED = new Set(['fetch', 'xmlhttprequest', 'beacon']);
const TILE_HOSTS = new Set([
  'tile.openstreetmap.org',
  'gibs.earthdata.nasa.gov',
  'services.arcgisonline.com',
]);

function providerFor(host: string, path: string): string {
  if (host === 'image.tmdb.org') return 'tmdb_images';
  if (TILE_HOSTS.has(host) || (host === 's3.amazonaws.com' && path.startsWith('/elevation-tiles-prod/')) || host.endsWith('.tile.opentopomap.org') || host === 'tile.opentopomap.org') return 'map_tiles';
  if (host === 'flagcdn.com') return 'flagcdn';
  if (host === 'covers.openlibrary.org') return 'open_library_covers';
  if (host === 'umami.is' || host.endsWith('.umami.is')) return 'umami';
  return 'other_hosts';
}

export function classifyResourceEntry(
  entry: ResourceEntryLike,
  origins: { site: string; supabase: string },
): ResourceUsage | null {
  let url: URL;
  try {
    url = new URL(entry.name);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.origin === origins.site || url.origin === origins.supabase) return null;
  if (SCRIPTED.has(entry.initiatorType) && CODE_RECORDED_HOSTS.has(url.hostname)) return null;

  const status = entry.responseStatus ?? 0;
  return {
    provider: providerFor(url.hostname, url.pathname),
    endpoint: url.hostname,
    statusCode: status > 0 ? status : null,
    durationMs: Math.max(0, Math.round(entry.duration)),
  };
}
