import { thoughtAddress } from '@/features/thoughts/piece';
import { resolveRouteMeta, type RouteMeta } from './route-meta';

export interface PublishedPage extends RouteMeta {
  /** A picture for the preview, in place of the site's own. */
  image?: string;
}

interface Row { slug: string; title: string; line: string | null; picture: string | null }

// The tables whose records have an address of their own. Each title matches what the open page sets.
const SOURCES = [
  { table: 'thoughts', line: 'excerpt', picture: 'image_url', address: thoughtAddress, app: 'Thoughts' },
  { table: 'projects', line: 'summary', picture: 'image', address: ({ slug }: { slug: string }) => `/projects/${slug}`, app: 'Projects' },
];

/**
 * The pieces and projects a visitor can open, for the build to write a file for each.
 * Read as a visitor, so the tables' own rules keep drafts out.
 */
export async function publishedPages(url: string, key: string, get: typeof fetch = fetch): Promise<PublishedPage[]> {
  const lists = await Promise.all(SOURCES.map(async ({ table, line, picture, address, app }) => {
    const answer = await get(
      `${url}/rest/v1/${table}?select=slug,title,line:${line},picture:${picture}&order=slug`,
      { headers: { apikey: key }, signal: AbortSignal.timeout(15_000) },
    );
    if (!answer.ok) throw new Error(`${table} answered ${answer.status}`);
    return (await answer.json() as Row[])
      // The address becomes a file name.
      .filter((row) => /^[a-z0-9-]+$/.test(row.slug))
      .map((row): PublishedPage => {
        const path = address(row);
        return {
          path,
          title: `${row.title} · ${app}`,
          description: row.line || resolveRouteMeta(path).description,
          ...(row.picture && /^https:\/\//i.test(row.picture) && { image: row.picture }),
        };
      });
  }));
  return lists.flat();
}
