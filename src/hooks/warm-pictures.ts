import { ALL, filtersIn } from '@/collections/facets';
import type { CollectionConfig, CollectionRow } from '@/collections/types';
import type { BookRow } from '@/features/books/books';
import { onShelf } from '@/features/books/shelf-book';
import { storedImageUrl, type ImageCacheRow } from '@/lib/images/image-cache';
import { photoPreviewUrl } from '@/lib/storage';
import type { Task } from './site-queue';

/** About what a page shows before anybody scrolls far. The rest load as they come into view. */
const FIRST = 24;

/** The addresses of the pictures a collection's page opens on, as its cards will ask for them. */
export function firstPictures<T extends CollectionRow>(config: CollectionConfig<T>, rows: T[], copies: ImageCacheRow[]): string[] {
  const { image, cleanImage, imageIsContent } = config.card;
  if (!image) return [];
  const filters = filtersIn(config.facets, new URLSearchParams());
  const opensOn = (row: T) => config.facets.every((facet) => {
    const wanted = filters[facet.key];
    return wanted === ALL || facet.hiddenWhen?.(filters) || (facet.match ? facet.match(row, wanted) : String(row[facet.field]) === wanted);
  });
  // Books stands the one being read above its shelf, whatever the filters say.
  const led = config.path === '/books' ? rows.filter((row) => (row as { category?: string }).category === 'reading') : [];
  const paths = cleanImage && new Map(copies.map((copy) => [copy.source_url, copy.storage_path]));
  const found = new Set<string>();
  const opening = rows.filter(opensOn);
  if (config.sortOptions?.length) opening.sort(config.sortOptions[0].compare);
  for (const row of [...led, ...opening]) {
    // The shelf shows our own copy of a cover where there is one.
    const source = config.path === '/books' ? onShelf(row as unknown as BookRow).covers?.[0] : image(row);
    // Without its copy, a picture kept in our own bucket is left for its card to fetch and copy.
    const path = source && paths?.get(source);
    const shown = paths ? path && storedImageUrl(path) : source?.replace(/^http:/, 'https:');
    if (shown?.startsWith('https:')) found.add(imageIsContent ? photoPreviewUrl(shown) : shown);
    if (found.size === FIRST) break;
  }
  return [...found];
}

const asked = new Set<string>();

/**
 * Puts pictures in the browser's cache, six to a task, each once in this tab. The queue waits for a whole task, so a
 * site that does not answer is given up on after four seconds; its pictures load as usual when the page opens.
 */
export function pictureTasks(addresses: string[]): Task[] {
  const fresh = addresses.filter((src) => !asked.has(src));
  fresh.forEach((src) => asked.add(src));
  return Array.from({ length: Math.ceil(fresh.length / 6) }, (_, n): Task => () => new Promise<void>((done) => {
    const timer = setTimeout(done, 4_000);
    void Promise.all(fresh.slice(n * 6, n * 6 + 6).map((src) => new Promise<unknown>((settled) => {
      const image = new Image();
      image.onload = image.onerror = settled;
      image.fetchPriority = 'low';
      image.src = src;
    }))).then(() => { clearTimeout(timer); done(); });
  }));
}
