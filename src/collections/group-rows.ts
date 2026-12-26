import type { CollectionRow } from './types';

/**
 * Splits rows into the sections a collection defines, in that order, leaving
 * out empty ones. A row no section claims -- no value, or one that belongs to
 * another category -- goes in a last section, so grouping never hides a row.
 */
export function groupRows<T extends CollectionRow>(
  items: T[],
  field: keyof T & string,
  defined: { key: string; label: string }[],
  ungroupedLabel = 'Uncategorized',
): { key: string; label: string; items: T[] }[] {
  const claimed = new Set<unknown>(defined.map((group) => group.key));
  return [
    ...defined.map((group) => ({ ...group, items: items.filter((item) => item[field] === group.key) })),
    { key: '__ungrouped', label: ungroupedLabel, items: items.filter((item) => !claimed.has(item[field])) },
  ].filter((group) => group.items.length > 0);
}
