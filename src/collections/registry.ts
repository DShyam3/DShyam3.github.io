import { articlesCollection } from '@/features/articles/articles';
import { beliefsCollection } from '@/features/beliefs/beliefs';
import { booksCollection } from '@/features/books/books';
import { inspirationsCollection } from '@/features/inspiration/inspirations';
import { inventoryCollection } from '@/features/inventory/inventory';
import { linksCollection } from '@/features/links/links';
import { photosCollection } from '@/features/photos/photos';
import { projectsCollection } from '@/features/projects/projects';
import { recipesCollection } from '@/features/recipes/recipes';
import { thoughtsCollection } from '@/features/thoughts/thoughts';
import type { CollectionConfig, CollectionRow } from './types';

/**
 * Every collection the site has, in nav order.
 *
 * This exists to be read. It is the one place that answers "what does this
 * site list?" without opening the router or the nav component, and each entry
 * points at the single file that defines that collection end to end.
 *
 * Adding a collection: write `src/features/<app>/<name>.tsx`, add it here, add a
 * manifest and route in `src/apps/`, and add the schema file in `supabase/schemas/`.
 *
 * The pages import their own config directly. The registry is read by Home,
 * the command palette and `useSiteWarmup`, which prefetches every collection listed here -- so a
 * collection left out of this list loads cold on its first visit.
 */
/* eslint-disable @typescript-eslint/no-explicit-any -- the registry holds
   configs with different row and search-result types. */
export const collections: CollectionConfig<any, any>[] = [
  projectsCollection,
  linksCollection,
  booksCollection,
  articlesCollection,
  inspirationsCollection,
  recipesCollection,
  photosCollection,
  inventoryCollection,
  beliefsCollection,
  thoughtsCollection,
];

export function collectionByPath(
  path: string,
): CollectionConfig<CollectionRow, any> | undefined {
  return collections.find((c) => c.path === path);
}
