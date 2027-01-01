import { describe, expect, it } from 'vitest';
import { buildTravelArchive, parseTravelArchive, prepareArchiveRestore } from './journal-archive';
import { buildTravelBackup, validateTravelBackup } from './journal-import';
import { EMPTY_JOURNAL, type TravelMemory, type TravelTrip } from './journal-types';

const owner = '10000000-0000-4000-8000-000000000001';
const path = `${owner}/50000000-0000-4000-8000-000000000001.jpg`;
const photo: TravelMemory = { id: '40000000-0000-4000-8000-000000000001', owner_id: owner, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
  country_code: 'PT', city_key: 'PT:38,-9', city_name: 'Lisbon', kind: 'photo', title: 'View', body: '', category: '', link_url: null,
  trip_id: null, visit_id: null, photo_path: path, is_cover: true, is_public: false, sort_order: 0 };
const empty = { ...EMPTY_JOURNAL, spots: [], packing: [], purposes: [] };
const identity = { owner_id: owner, created_at: photo.created_at, updated_at: photo.updated_at };
const trip: TravelTrip = { ...identity, id: '20000000-0000-4000-8000-000000000001', title: 'Lisbon', status: 'planned',
  notes: '', is_public: false, start_date: '2026-05-01', end_date: '2026-05-10' };
const spot = { ...identity, id: '30000000-0000-4000-8000-000000000001', trip_id: trip.id, planned_date: trip.start_date,
  name: 'Café', city: 'Lisbon', category: 'food', link_url: 'https://maps.apple.com/?q=Cafe', lat: 38.72, lon: -9.14, visited: false };
const item = { ...identity, id: '60000000-0000-4000-8000-000000000001', trip_id: trip.id,
  label: 'Camera', inventory_id: '70000000-0000-4000-8000-000000000001', packed: true };
const purpose = { owner_id: owner, trip_id: trip.id, purpose: 'work' } as const;
const plan = { ...empty, trips: [trip], spots: [spot], packing: [item], purposes: [purpose] };
describe('portable travel archive', () => {
  it('exports the private planner in metadata and archives and remaps its owner', async () => {
    expect(validateTravelBackup(buildTravelBackup(plan))).toEqual({ version: 1, ...plan });
    const archive = parseTravelArchive(await buildTravelArchive(plan, async () => new Uint8Array()));
    expect(archive.archive_version).toBe(2);
    const owner_id = '10000000-0000-4000-8000-000000000002';
    const restored = await prepareArchiveRestore(archive, owner_id, async () => '');
    expect(restored.spots).toEqual([{ ...spot, owner_id }]);
    expect(restored.packing).toEqual([{ ...item, owner_id }]);
    expect(restored.purposes).toEqual([{ ...purpose, owner_id }]);
    expect(restored.trips[0].owner_id).toBe(owner_id);
  });
  it('reads legacy archives while rejecting planner data under the wrong version', async () => {
    const journal = { ...EMPTY_JOURNAL, version: 1 };
    const file = { archive_version: 1, journal, photos: {} };
    const restored = await prepareArchiveRestore(parseTravelArchive(JSON.stringify(file)), owner, async () => '');
    expect(restored).toEqual(journal);
    expect(() => parseTravelArchive(JSON.stringify({ ...file, archive_version: 2 }))).toThrow('version');
    expect(() => parseTravelArchive(JSON.stringify({ ...file, journal: { ...journal, ...plan } }))).toThrow('version');
  });
  it('rejects incomplete, invalid or mismatched planner records before any photo upload', () => {
    for (const patch of [
      { purposes: undefined }, { purposes: null }, { purposes: [purpose, purpose] },
      { purposes: [{ ...purpose, owner_id: trip.id }] }, { purposes: [{ ...purpose, trip_id: photo.id }] },
      { purposes: [{ ...purpose, purpose: 'other' }] },
      { packing: undefined }, { spots: null }, { spots: [spot, spot] }, { trips: [] },
      { packing: [{ ...item, owner_id: trip.id }] }, { packing: [{ ...item, label: ' ' }] },
      { packing: [item, { ...item, id: photo.id }] }, { packing: [{ ...item, packed: 1 }] },
      ...[{ lat: null }, { lat: 91 }, { lon: -181 }, { lon: '11' }, { id: 'bad' }, { name: ' ' },
        { category: 'other' }, { trip_id: null }, { planned_date: '2026-02-29' }, { link_url: 'https://bad.invalid/' }]
        .map(fields => ({ spots: [{ ...spot, ...fields }] })),
    ]) {
      expect(() => parseTravelArchive(JSON.stringify({ archive_version: 2, journal: { version: 1, ...plan, ...patch }, photos: {} }))).toThrow();
    }
  });
  it('keeps only the three private purpose fields and accepts personal trips', () => {
    const personal = { ...purpose, purpose: 'personal' };
    const file = { ...plan, purposes: [{ ...personal, extra: 'ignored' }] };
    expect(validateTravelBackup(buildTravelBackup(file)).purposes).toEqual([personal]);
  });
  it('round trips metadata and image bytes, remapping only the storage identity', async () => {
    const bytes = new Uint8Array([255, 216, 255, 217]);
    const text = await buildTravelArchive({ ...empty, memories: [photo] }, async () => bytes);
    const archive = parseTravelArchive(text);
    const newPath = `${owner}/50000000-0000-4000-8000-000000000002.jpg`;
    const restored = await prepareArchiveRestore(archive, owner, async input => { expect(input).toEqual(bytes); return newPath; });
    expect(restored.memories[0]).toEqual({ ...photo, photo_path: newPath });
  });
  it('refuses missing media and metadata-only files', async () => {
    const archive = JSON.parse(await buildTravelArchive({ ...empty, memories: [photo] }, async () => new Uint8Array([255, 216, 255, 217])));
    archive.photos = {};
    expect(() => parseTravelArchive(JSON.stringify(archive))).toThrow('manifest');
    expect(() => parseTravelArchive(JSON.stringify({ version: 1, ...EMPTY_JOURNAL }))).toThrow('complete');
  });
  it('stops scheduling transfers when a photo exceeds its encoded limit', async () => {
    const memories = Array.from({ length: 9 }, (_, index) => ({
      ...photo, id: photo.id.slice(0, -1) + index, photo_path: path.replace('1.jpg', index + '.jpg'),
    }));
    const oversized = new Uint8Array(9 * 1024 * 1024 + 1);
    oversized.set([255, 216, 255]);
    let downloads = 0;
    await expect(buildTravelArchive({ ...empty, memories }, async () => {
      downloads++;
      return downloads === 1 ? oversized : new Uint8Array([255, 216, 255, 217]);
    })).rejects.toThrow('Invalid photo');
    expect(downloads).toBe(4);
  });
  it('does not produce a partial export when a photo cannot be downloaded', async () => {
    await expect(buildTravelArchive({ ...empty, memories: [photo] }, async () => { throw new Error('unavailable'); })).rejects.toThrow('unavailable');
  });
});
