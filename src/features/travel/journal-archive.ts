import { buildTravelBackup, validateTravelBackup, type PlannerRows, type TravelBackup } from './journal-import';
import type { TravelJournal } from './journal-types';

export const MAX_ARCHIVE_BYTES = 60 * 1024 * 1024;
export interface TravelArchive { archive_version: 1 | 2; journal: TravelBackup; photos: Record<string, string> }
const photoPaths = (journal: TravelJournal) => [...new Set(journal.memories.flatMap(row => row.photo_path ? [row.photo_path] : []))];

function encode(bytes: Uint8Array): string {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 8192) binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  return btoa(binary);
}
function validateJpeg(bytes: Uint8Array) {
  if (bytes.length < 4 || bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255) throw new Error('Invalid photo in backup.');
  return bytes;
}

export function decodeArchivePhoto(value: string): Uint8Array {
  if (value.length > 12 * 1024 * 1024 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) throw new Error('Invalid photo in backup.');
  return validateJpeg(Uint8Array.from(atob(value), character => character.charCodeAt(0)));
}

const PHOTO_TRANSFER_CONCURRENCY = 4;

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const runWorker = async () => {
    while (nextIndex < items.length) {
      const current = nextIndex++;
      try {
        results[current] = await worker(items[current], current);
      } catch (error) {
        nextIndex = items.length;
        throw error;
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, () => runWorker()),
  );
  return results;
}

/** Transport is injected so portability and link preservation can be tested without storage. */
export async function buildTravelArchive(journal: TravelJournal & PlannerRows, download: (path: string) => Promise<Uint8Array>): Promise<string> {
  const metadata = validateTravelBackup(buildTravelBackup(journal));
  if (!metadata.spots) throw new Error('Missing planner data.');
  const paths = photoPaths(journal);
  const archive: TravelArchive = { archive_version: 2, journal: metadata, photos: {} };
  const encoder = new TextEncoder();
  let size = encoder.encode(JSON.stringify(archive)).length;
  const checkBudget = () => {
    if (size > MAX_ARCHIVE_BYTES) throw new Error('This archive exceeds 60 MB. Export metadata and download photos separately.');
  };
  checkBudget();
  const downloaded = await mapWithConcurrency(paths, PHOTO_TRANSFER_CONCURRENCY, async (path, index) => {
    const bytes = validateJpeg(await download(path));
    const encodedLength = 4 * Math.ceil(bytes.length / 3);
    if (encodedLength > 12 * 1024 * 1024) throw new Error('Invalid photo in backup.');
    // JSON key, colon, quoted base64 and a comma after the first entry.
    size += encoder.encode(JSON.stringify(path)).length + 3 + encodedLength + (index ? 1 : 0);
    checkBudget();
    return [path, encode(bytes)] as const;
  });
  archive.photos = Object.fromEntries(downloaded);
  return JSON.stringify(archive);
}

export function parseTravelArchive(text: string): TravelArchive {
  if (new TextEncoder().encode(text).length > MAX_ARCHIVE_BYTES) throw new Error('Choose an archive smaller than 60 MB.');
  const source = JSON.parse(text);
  if (![1, 2].includes(source?.archive_version) || !source.photos || typeof source.photos !== 'object' || Array.isArray(source.photos)) throw new Error('Choose a complete travel archive with photos.');
  const journal = validateTravelBackup(JSON.stringify(source.journal));
  if ((source.archive_version === 2) !== !!journal.spots) throw new Error('Planner data does not match the archive version.');
  const photos: Record<string, string> = {};
  const paths = photoPaths(journal);
  if (Object.keys(source.photos).length !== paths.length) throw new Error('Photo manifest does not match the journal.');
  for (const path of paths) {
    const encoded: unknown = source.photos[path];
    if (typeof encoded !== 'string') throw new Error('A photo is missing from this backup.');
    decodeArchivePhoto(encoded);
    photos[path] = encoded;
  }
  return { archive_version: source.archive_version, journal, photos };
}

/** Re-upload derivatives, remap paths, and retain stable record IDs/relationships. */
export async function prepareArchiveRestore(archive: TravelArchive, ownerId: string, upload: (bytes: Uint8Array) => Promise<string>): Promise<TravelBackup> {
  const entries = Object.entries(archive.photos);
  const uploaded = await mapWithConcurrency(entries, PHOTO_TRANSFER_CONCURRENCY, async ([path, bytes]) => {
    const newPath = await upload(decodeArchivePhoto(bytes));
    return [path, newPath] as const;
  });
  const paths = new Map<string, string>(uploaded);
  const journal = {
    version: 1 as const,
    trips: archive.journal.trips.map(row => ({ ...row, owner_id: ownerId })),
    visits: archive.journal.visits.map(row => ({ ...row, owner_id: ownerId })),
    itinerary: archive.journal.itinerary.map(row => ({ ...row, owner_id: ownerId })),
    memories: archive.journal.memories.map(row => ({ ...row, owner_id: ownerId, photo_path: row.photo_path ? paths.get(row.photo_path)! : null })),
  };
  if (!archive.journal.spots) return journal;
  return {
    ...journal,
    spots: archive.journal.spots.map(row => ({ ...row, owner_id: ownerId })),
    packing: archive.journal.packing.map(row => ({ ...row, owner_id: ownerId })),
    purposes: archive.journal.purposes.map(row => ({ ...row, owner_id: ownerId })),
  };
}
