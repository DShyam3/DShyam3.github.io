import { ALL, filtersIn } from '@/collections/facets';
import type { CollectionConfig, CollectionRow } from '@/collections/types';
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
    const source = image(row);
    // Without its copy, a picture kept in our own bucket is left for its card to fetch and copy.
    const path = source && paths?.get(source);
    const shown = paths ? path && storedImageUrl(path) : source?.replace(/^http:/, 'https:');
    if (shown?.startsWith('https:')) found.add(imageIsContent ? photoPreviewUrl(shown) : shown);
    if (found.size === FIRST) break;
  }
  return [...found];
}

/** Fetches one picture into the browser's cache. One that hangs gives up its place in the queue. */
export const picture = (src: string): Task => () => new Promise<void>((done) => {
  const image = new Image();
  const timer = setTimeout(done, 10_000);
  image.onload = image.onerror = () => { clearTimeout(timer); done(); };
  image.fetchPriority = 'low';
  image.src = src;
});
