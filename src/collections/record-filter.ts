import { ALL, applyFacets, defaultFor, filtersIn, searchFilters } from './facets';
import { matchesWords } from './record-search';
import type { CollectionConfig, CollectionRow } from './types';

type Listed<T extends CollectionRow> = Pick<CollectionConfig<T>, 'path' | 'adminOnly' | 'facets' | 'searchFields'>;

/**
 * The address of a list showing only what shares `value`: through the facet keyed `from`, else through the
 * search box if `from` is a column it reads. A default that would hide a match is put on All. Null when the
 * list cannot be narrowed that way.
 */
export function filterAddress<T extends CollectionRow>(config: Listed<T>, from: string, value: string): string | null {
  const facet = config.facets.find((one) => one.key === from);
  // A private page's search words stay out of the address (useCollection).
  if (facet ? !facet.options.some((option) => option.key === value)
    : config.adminOnly || !(config.searchFields as string[] | undefined)?.includes(from)) return null;
  const params = new URLSearchParams(facet ? { [from]: value } : { q: value });
  const filters = filtersIn(config.facets, params);
  for (const other of config.facets) {
    // A search already covers every option of an ignoredWhileSearching facet.
    if (other === facet || defaultFor(other) === ALL || other.hiddenWhen?.(filters)) continue;
    if (facet || !other.ignoredWhileSearching) params.set(other.key, ALL);
  }
  return `${config.path}?${params}`;
}

/** The rows the list shows at one of those addresses. */
export function rowsAt<T extends CollectionRow>(config: Listed<T>, rows: T[], address: string): T[] {
  const params = new URLSearchParams(address.slice(address.indexOf('?')));
  const words = params.get('q') ?? '';
  const searched = words ? rows.filter((row) => matchesWords(row, config.searchFields ?? [], words)) : rows;
  return applyFacets(config.facets, searched, searchFilters(config.facets, filtersIn(config.facets, params), words));
}
