import { existsSync } from 'node:fs';
import { describe, it, expect, vi } from 'vitest';
import { DiamondGem } from '@/components/ui/icons';
import { collections } from '@/collections/registry';
import { resolveRouteMeta } from '@/config/route-meta';
import {
  CORE_APP_MANIFESTS,
  hasRoute,
  isAppActive,
  resolveAppByPath,
} from './manifests';
import { definePortableApp } from './types';
import { ALL_APP_MANIFESTS } from './useActiveApp';

// The collections are read here, and one of them loads the database client.
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

describe('app manifests registry', () => {
  it('declares unique ids, basePaths, names, and brand-agnostic descriptions', () => {
    const ids = new Set<string>();
    const paths = new Set<string>();

    for (const app of CORE_APP_MANIFESTS) {
      expect(app.id.trim().length).toBeGreaterThan(0);
      expect(app.basePath.startsWith('/')).toBe(true);
      expect(app.name.trim().length).toBeGreaterThan(0);
      expect(app.tagline.trim().length).toBeGreaterThan(0);
      expect(app.description.trim().length).toBeGreaterThan(20);

      expect(ids.has(app.id)).toBe(false);
      expect(paths.has(app.basePath)).toBe(false);
      ids.add(app.id);
      paths.add(app.basePath);

      if (app.basePath !== '/') {
        expect(app.description.toLowerCase()).not.toContain('dhyan');
      }
    }
  });

  it('gives every app its own code folder, feature list and plan', () => {
    const missing = ALL_APP_MANIFESTS.flatMap(({ id }) =>
      [`src/features/${id}`, `docs/${id}/FEATURES.md`, `docs/${id}/PLAN.md`]).filter((path) => !existsSync(path));
    expect(missing).toEqual([]);
  });

  it('resolves exact, nested, trailing-slash, and mixed-case paths', () => {
    expect(resolveAppByPath('/')?.id).toBe('about');
    expect(resolveAppByPath('/watchlist')?.id).toBe('watchlist');
    expect(resolveAppByPath('/watchlist/diary')?.id).toBe('watchlist');
    expect(resolveAppByPath('/Finance/budget/')?.id).toBe('finance');
    expect(resolveAppByPath('/Books/')?.id).toBe('books');
    expect(resolveAppByPath('/unknown-app')).toBeUndefined();
  });

  it('opens one page per record where the list has them', () => {
    // The manifest says so for the router and the collection for the card; the two have to agree.
    expect(CORE_APP_MANIFESTS.filter((app) => app.recordPages).map((app) => app.basePath).sort())
      .toEqual(collections.filter((config) => config.page).map((config) => config.path).sort());
    const thoughts = CORE_APP_MANIFESTS.find((a) => a.id === 'thoughts')!;
    expect(hasRoute(thoughts, '/thoughts/an-invented-piece')).toBe(true);
    expect(hasRoute(thoughts, '/thoughts/money-hub')).toBe(true);
    expect(hasRoute(thoughts, '/thoughts/a/b')).toBe(false);
    expect(hasRoute(CORE_APP_MANIFESTS.find((a) => a.id === 'books')!, '/books/a-title')).toBe(false);
    expect(resolveRouteMeta('/projects/an-invented-thing')).toMatchObject({ title: 'Projects', path: '/projects/an-invented-thing' });
    expect(resolveRouteMeta('/projects/an-invented-thing').noindex).toBeUndefined();
    expect(resolveRouteMeta('/thoughts/money-hub').title).toBe('Money Hub · Thoughts');
    expect(resolveRouteMeta('/books/a-title').title).toBe('Page Not Found');
  });

  it('distinguishes root Hub from nested app paths in isAppActive', () => {
    const hub = CORE_APP_MANIFESTS.find((a) => a.id === 'about')!;
    const watchlist = CORE_APP_MANIFESTS.find((a) => a.id === 'watchlist')!;

    expect(isAppActive(hub, '/')).toBe(true);
    expect(isAppActive(hub, '/books')).toBe(false);
    expect(isAppActive(watchlist, '/watchlist')).toBe(true);
    expect(isAppActive(watchlist, '/watchlist/library')).toBe(true);
    expect(isAppActive(watchlist, '/watchlists')).toBe(false);
  });

  it('defaults portable drop-in apps to wrapInShell: true and resolves them seamlessly', () => {
    const portable = definePortableApp({
      id: 'sandbox',
      basePath: '/sandbox',
      name: 'Sandbox',
      tagline: 'Portable Test App',
      description: 'Standalone portable app mounted automatically into the suite.',
      icon: DiamondGem,
      group: 'app',
      accentHsl: '205 82% 58%',
      element: null,
    });

    expect(portable.wrapInShell).toBe(true);
    expect(resolveAppByPath('/sandbox/item', [...CORE_APP_MANIFESTS, portable])?.id).toBe('sandbox');
  });
});
