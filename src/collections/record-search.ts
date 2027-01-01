import { pageAddress, recordAddress } from './record-address';
import type { CollectionConfig, CollectionRow } from './types';

/** One collection and the rows already read for it. */
export interface RecordSearchSource {
  // Row types differ per collection, so the list of sources is heterogeneous.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  config: CollectionConfig<any>;
  rows: CollectionRow[] | undefined;
}

/** One thing the site search can find, whichever app it is in. */
export interface SearchEntry {
  /** Unique across apps. */
  key: string;
  title: string;
  subtitle?: string;
  /** The app it is in, as the result names it. */
  app: string;
  /** The address that opens it. */
  to: string;
  /** What the words are looked for in. */
  texts: string[];
}

/** Below this, a query matches too much to be useful. */
export const MIN_RECORD_QUERY_LENGTH = 2;

const wordsOf = (query: string) => query.trim().toLowerCase().split(/\s+/).filter(Boolean);

/** Whether the row's search fields, read together, hold every word of the query, in any order. */
export function matchesWords(row: CollectionRow, fields: readonly string[], query: string): boolean {
  const text = fields.map((field) => String(row[field] ?? '')).join(' ').toLowerCase();
  return wordsOf(query).every((word) => text.includes(word));
}

/**
 * What the search finds in one collection. It reads the columns the collection's own search box reads, never
 * a display fallback such as "Untitled". A collection with no search fields gives nothing, and so does a
 * private one: it is searched on its own page only.
 */
export function collectionEntries({ config, rows }: RecordSearchSource): SearchEntry[] {
  const fields = config.searchFields;
  if (config.adminOnly || !fields?.length) return [];
  return (rows ?? []).flatMap((row) => {
    const title = config.card.title(row)?.trim();
    return title ? [{
      key: `${config.path}:${row.id}`,
      title,
      subtitle: config.card.subtitle?.(row)?.trim() || undefined,
      app: config.title,
      to: config.page ? pageAddress(config.path, String(row.slug)) : recordAddress(config.path, row.id),
      texts: fields.map((field) => String(row[field] ?? '')),
    }] : [];
  });
}

/** The words around a match, so a result found in a note shows why it is there. */
function around(text: string, word: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  const at = Math.max(0, clean.toLowerCase().indexOf(word));
  const from = at <= 24 ? 0 : clean.indexOf(' ', at - 24) + 1;
  return `${from ? '…' : ''}${clean.slice(from, from + 90)}${clean.length > from + 90 ? '…' : ''}`;
}

/** One app's results. `total` counts the ones left out too. */
export interface SearchGroup {
  app: string;
  hits: SearchEntry[];
  total: number;
}

/**
 * Entries holding every word of the query, by app. Titles that start with it come first, then titles that
 * contain it, then matches found elsewhere, which show the words around the match. The app with the best
 * match leads. Apps share `limit` evenly, so a common word never fills the list from one of them.
 */
export function searchEntries(entries: SearchEntry[], query: string, limit = 20): SearchGroup[] {
  const normalized = query.trim().toLowerCase();
  if (normalized.length < MIN_RECORD_QUERY_LENGTH) return [];
  const words = wordsOf(query);

  const ranked: SearchEntry[][] = [[], [], []];
  for (const entry of entries) {
    const text = entry.texts.join(' ').toLowerCase();
    if (!words.every((word) => text.includes(word))) continue;
    const title = entry.title.toLowerCase();
    ranked[title.startsWith(normalized) ? 0 : title.includes(normalized) ? 1 : 2].push(entry);
  }

  const apps = new Map<string, SearchEntry[]>();
  for (const entry of ranked.flat()) {
    const found = apps.get(entry.app);
    if (found) found.push(entry);
    else apps.set(entry.app, [entry]);
  }
  const shown = new Set([...apps.values()].flatMap((found) => found.map((entry, place) => ({ entry, place })))
    .sort((a, b) => a.place - b.place).slice(0, limit).map(({ entry }) => entry));

  return [...apps].map(([app, found]) => ({
    app,
    total: found.length,
    hits: found.filter((entry) => shown.has(entry)).map((entry) => {
      const seen = `${entry.title} ${entry.subtitle ?? ''}`.toLowerCase();
      const unseen = words.find((word) => !seen.includes(word));
      const text = unseen && entry.texts.find((part) => part.toLowerCase().includes(unseen));
      return text ? { ...entry, subtitle: around(text, unseen) } : entry;
    }),
  }));
}
