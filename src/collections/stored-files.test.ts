import { beforeEach, expect, it, vi } from 'vitest';
import { attachedPictures, displayPaths, removeUnusedFiles, storedPaths } from './stored-files';

const BASE = 'https://example.org/storage/v1/object/public/photos/';
const ID = '11111111-2222-4333-8444-555555555555';
const db = vi.hoisted(() => ({ remove: vi.fn(), or: vi.fn(), details: vi.fn(), of: vi.fn(), answer: {} as Record<string, unknown> }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    storage: { from: () => ({ remove: db.remove, getPublicUrl: (path: string) => ({ data: { publicUrl: `https://example.org/storage/v1/object/public/photos/${path}` } }) }) },
    from: (table: string) => ({ delete: () => ({ eq: db.details }), select: () => ({ eq: (key: string, id: string) => ({ overrideTypes: async () => db.of(table, key, id) }), or: (filter: string) => {
      db.or(table, filter);
      return { limit: async () => db.answer[table] ?? { data: [], error: null } };
    } }) }),
  },
}));
vi.mock('./registry', () => ({
  collections: [
    { table: 'photos', fields: [{ name: 'image_url', type: 'file' }, { name: 'caption', type: 'text' }] },
    { table: 'links', fields: [{ name: 'icon', type: 'image' }, { name: 'url', type: 'url' }] },
    { table: 'projects', fields: [], recordPictures: { table: 'project_pictures', field: 'image_url', key: 'project_id' } },
  ],
}));

beforeEach(() => {
  db.remove.mockReset().mockResolvedValue({ error: null });
  db.or.mockReset();
  db.details.mockReset().mockResolvedValue({ error: null });
  db.answer = {};
});

it('knows its own files, with the smaller copy of a gallery photo', () => {
  expect(storedPaths(`${BASE}${ID}.webp`)).toEqual([`${ID}.webp`]);
  expect(storedPaths(`${BASE}gallery/webp/${ID}.jpg`)).toEqual([`gallery/webp/${ID}.jpg`, `previews/${ID}.webp`]);
  expect(displayPaths(`${BASE}gallery/webp/${ID}.jpg`)).toEqual([`display/${ID}.jpg`, `display/${ID}.webp`]);
  expect(displayPaths(`${BASE}${ID}.webp`)).toEqual([]);
  expect(storedPaths('https://elsewhere.example/a.png')).toEqual([]);
  expect(storedPaths(null)).toEqual([]);
});

it('deletes a file no record names', async () => {
  await removeUnusedFiles([`${BASE}gallery/webp/${ID}.jpg`, 'https://elsewhere.example/a.png', null]);
  expect(db.or.mock.calls).toEqual([['photos', `image_url.ilike.*${ID}*`], ['links', `icon.ilike.*${ID}*,url.ilike.*${ID}*`], ['project_pictures', `image_url.ilike.*${ID}*`]]);
  expect(db.remove.mock.calls).toEqual([[[`gallery/webp/${ID}.jpg`, `previews/${ID}.webp`, `display/${ID}.jpg`, `display/${ID}.webp`]]]);
  expect(db.details.mock.calls).toEqual([['image_url', `${BASE}gallery/webp/${ID}.jpg`]]);
});

it('keeps a file another record names, one whose use cannot be checked, and one no form uploaded', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  db.answer.links = { data: [{ id: '1' }], error: null };
  await removeUnusedFiles([`${BASE}${ID}.webp`]);
  db.answer.links = { data: null, error: new Error('offline') };
  await removeUnusedFiles([`${BASE}${ID}.webp`]);
  db.answer = {};
  await removeUnusedFiles([`${BASE}logo.png`]);
  expect(db.remove).not.toHaveBeenCalled();
});

const kept = { recordPictures: { table: 'project_pictures', field: 'image_url', key: 'project_id' } };

it('reads the pictures that go with a record, and leaves their files when it cannot', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  db.of.mockReturnValueOnce({ data: [{ image_url: `${BASE}${ID}.webp` }], error: null });
  expect(await attachedPictures(kept, '7')).toEqual([`${BASE}${ID}.webp`]);
  expect(db.of.mock.calls).toEqual([['project_pictures', 'project_id', '7']]);
  db.of.mockReturnValueOnce({ data: null, error: new Error('offline') });
  expect(await attachedPictures(kept, '7')).toEqual([]);
  expect(await attachedPictures({}, '7')).toEqual([]);
});
