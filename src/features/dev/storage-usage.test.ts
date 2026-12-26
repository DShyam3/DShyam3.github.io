import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { appForTable, formatBytes, summariseStorage } from './storage-usage';

describe('appForTable', () => {
  it('gives every table in the schema an app', () => {
    const tables = readdirSync('supabase/schemas').flatMap((file) =>
      [...readFileSync(`supabase/schemas/${file}`, 'utf8').matchAll(/CREATE TABLE (?:IF NOT EXISTS )?(?:"public"\.|public\.)"?([a-z0-9_]+)/g)]
        .map((match) => match[1]));
    expect(tables.length).toBeGreaterThan(50);
    expect(tables.filter((table) => appForTable(table) === 'Site and shared').sort())
      .toEqual(['admin_users', 'image_cache', 'site_content']);
  });
});

describe('summariseStorage', () => {
  it('adds tables up by app and files by bucket, largest first', () => {
    const summary = summariseStorage([
      { kind: 'database', name: 'database', items: null, bytes: 5000 },
      { kind: 'table', name: 'books', items: 2, bytes: 100 },
      { kind: 'table', name: 'finance_goals', items: 1, bytes: 300 },
      { kind: 'table', name: 'finance_debts', items: 4, bytes: 200 },
      { kind: 'bucket', name: 'a', items: 1, bytes: 10 },
      { kind: 'bucket', name: 'b', items: 1, bytes: 20 },
    ]);
    expect(summary.databaseBytes).toBe(5000);
    expect(summary.fileBytes).toBe(30);
    expect(summary.apps).toEqual([{ app: 'Finance', rows: 5, bytes: 500 }, { app: 'Books', rows: 2, bytes: 100 }]);
    expect(summary.buckets.map((bucket) => bucket.name)).toEqual(['b', 'a']);
  });

  it('writes sizes', () => {
    expect([formatBytes(500), formatBytes(2048), formatBytes(3 * 1024 ** 2), formatBytes(2 * 1024 ** 3)])
      .toEqual(['500 B', '2 KB', '3.0 MB', '2.00 GB']);
  });
});
