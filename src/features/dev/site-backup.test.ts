import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { backUpSite, KEYS, LEFT_OUT } from './site-backup';
import { makeZip } from './zip';

interface Line { kind: string; name: string; items: number; bytes: number }
const server = vi.hoisted(() => ({
  lines: [] as Line[],
  rows: {} as Record<string, Record<string, unknown>[]>,
  files: {} as Record<string, Record<string, string>>,
  broken: new Set<string>(),
  stuck: new Set<string>(),
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: () => ({ abortSignal: async () => ({ data: server.lines, error: null }) }),
    from: (table: string) => {
      const query = {
        select: () => query,
        order: () => query,
        range: (from: number, to: number) => ({
          abortSignal: async () => server.broken.has(table)
            ? { data: null, error: { message: 'no' }, count: null }
            : { data: server.rows[table].slice(from, Math.min(to + 1, from + 1000)), error: null, count: server.rows[table].length },
        }),
      };
      return query;
    },
    storage: {
      from: (bucket: string) => ({
        list: async (folder: string) => ({
          data: bucket === 'book-covers' ? [] : Object.keys(server.files[bucket]).filter((path) => (path.split('/').slice(0, -1).join('/')) === folder)
            .map((path) => ({ id: path, name: path.split('/').pop(), metadata: { size: 1 }, updated_at: '2026-01-01' }))
            .concat(folder === '' && Object.keys(server.files[bucket]).some((path) => path.startsWith('sub/')) ? [{ id: '', name: 'sub', metadata: { size: 0 }, updated_at: '' }] : []),
          error: null,
        }),
        download: (path: string) => server.stuck.has(path) ? new Promise(() => {}) : Promise.resolve(server.broken.has(path) ? { data: null, error: new Error('gone') } : { data: new Blob([server.files[bucket][path]]), error: null }),
      }),
    },
  },
}));

const unzip = async (zip: Blob) => {
  const at = mkdtempSync(join(tmpdir(), 'backup-'));
  writeFileSync(join(at, 'b.zip'), new Uint8Array(await zip.arrayBuffer()));
  return JSON.parse(execFileSync('python3', ['-I', '-c', 'import json,sys,zipfile\nz=zipfile.ZipFile(sys.argv[1])\nassert z.testzip() is None\nprint(json.dumps({n:z.read(n).decode() for n in z.namelist()}))', join(at, 'b.zip')], { maxBuffer: 1e8 }).toString()) as Record<string, string>;
};
const table = (name: string, items: number) => ({ kind: 'table', name, items, bytes: 1 });
const run = () => backUpSite(new AbortController().signal, () => {}, new Date(2026, 0, 2, 3, 4));

beforeEach(() => {
  server.broken.clear();
  server.stuck.clear();
  server.lines = [{ kind: 'database', name: 'database', items: 0, bytes: 1 }, table('books', 2500), table('finance_truelayer_connection', 5),
    { kind: 'bucket', name: 'photos', items: 2, bytes: 1 }, { kind: 'bucket', name: 'book-covers', items: 1, bytes: 1 }];
  server.rows = { books: Array.from({ length: 2500 }, (_, id) => ({ id, title: `Café ${id}`, cover_path: id ? null : 'a.jpg' })) };
  server.files = { photos: { 'one.jpg': '1', 'sub/two é.jpg': '22' }, 'book-covers': { 'a.jpg': 'cover' } };
});

afterEach(() => { vi.useRealTimers(); });

describe('backUpSite', () => {
  it('puts every row and every file in one zip another program can open', async () => {
    const backup = await run();
    const files = await unzip(backup.zip);
    expect(backup).toMatchObject({ name: 'site-backup-2026-01-02.zip', rows: 2500, files: 3, missing: [] });
    expect(JSON.parse(files['data/books.json'])).toEqual(server.rows.books);
    expect(files).toMatchObject({ 'files/photos/one.jpg': '1', 'files/photos/sub/two é.jpg': '22', 'files/book-covers/a.jpg': 'cover' });
    expect(Object.keys(files)).not.toContain('data/finance_truelayer_connection.json');
  });

  it('names what it could not copy instead of leaving it out in silence', async () => {
    server.lines.push(table('links', 1), table('recipes', 4));
    server.rows.recipes = [{ id: 1 }]; // The database counts four, and one is all the owner is shown.
    server.broken.add('links').add('one.jpg');
    const backup = await run();
    expect(backup.missing.sort()).toEqual(['data/links.json', 'data/recipes.json (1 of 4 rows)', 'files/photos/one.jpg']);
    expect(JSON.parse((await unzip(backup.zip))['data/recipes.json'])).toEqual([{ id: 1 }]);
    expect((await unzip(backup.zip))['README.txt']).toContain('  files/photos/one.jpg');
  });

  it('says when a folder holds more than it was shown, and leaves the calendar behind its secret address alone', async () => {
    server.lines.find((line) => line.name === 'photos')!.items = 3;
    server.lines.push({ kind: 'bucket', name: 'calendar-feeds', items: 1, bytes: 1 });
    server.files['calendar-feeds'] = { 'secret.ics': 'x' };
    const backup = await run();
    expect(backup).toMatchObject({ files: 3, missing: ['files/photos/ (2 of 3 files)'] });
    expect(Object.keys(await unzip(backup.zip)).join()).not.toContain('secret');
  });

  it('gives up on a file that never arrives and keeps the rest', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    server.stuck.add('one.jpg');
    const made = run();
    for (let i = 0; i < 40; i++) { await new Promise((resolve) => setImmediate(resolve)); await vi.advanceTimersByTimeAsync(5_000); }
    expect(await made).toMatchObject({ files: 2, missing: ['files/photos/one.jpg'] });
  });

  it('knows how to tell the rows of every table apart', () => {
    const schemas = readdirSync('supabase/schemas').map((file) => readFileSync(join('supabase/schemas', file), 'utf8')).join('\n');
    const created = [...schemas.matchAll(/CREATE TABLE (?:IF NOT EXISTS )?"?(?:public)?"?\.?"?(\w+)"?\s*\(([\s\S]*?)\n\);/g)];
    expect(created.length).toBeGreaterThan(80);
    for (const [, name, body] of created) {
      if (LEFT_OUT[name]) continue;
      const altered = schemas.match(new RegExp(`ALTER TABLE (?:ONLY )?"?public"?\\."?${name}"?\\s+ADD CONSTRAINT \\S+ PRIMARY KEY \\(([^)]*)\\)`))?.[1];
      const inline = body.match(/PRIMARY KEY \(([^)]*)\)/)?.[1] ?? body.match(/^\s*"?(\w+)"? [^\n]*PRIMARY KEY/m)?.[1];
      expect({ [name]: (altered ?? inline)?.replace(/["\s]/g, '').split(',').sort() }).toEqual({ [name]: [...(KEYS[name] ?? ['id'])].sort() });
    }
  });
});

it('writes an empty file and an empty zip that still open', async () => {
  expect(await unzip(await makeZip([{ name: 'empty.json', bytes: new Uint8Array() }]))).toEqual({ 'empty.json': '' });
  expect(await unzip(await makeZip([]))).toEqual({});
});
