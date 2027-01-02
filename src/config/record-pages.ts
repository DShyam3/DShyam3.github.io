import type { RouteMeta } from './route-meta';

export interface RecordPage extends RouteMeta {
  /** A picture for the preview, in place of the site's own. */
  image?: string;
}

/** A page for each record with an address of its own, under its app's. The words are the ones the open page sets. */
export const recordPages = (
  rows: readonly { slug: string; title: string; line: string | null; picture: string | null }[],
  app: RouteMeta,
  taken: ReadonlySet<string>,
): RecordPage[] =>
  rows
    // An address is also a file name in a build: it has to look like one, and may not replace a fixed page or the app's own.
    .filter(({ slug }) => slug !== 'index' && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) && !taken.has(`${app.path}/${slug}`))
    .map(({ slug, title, line, picture }) => ({
      path: `${app.path}/${slug}`,
      title: `${title} · ${app.title}`,
      description: line?.trim() || app.description,
      ...(picture && /^https:\/\//i.test(picture) && { image: picture }),
    }));
