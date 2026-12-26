import type { CollectionRow, FacetDef } from './types';

export const ALL = 'all';

/**
 * The option a facet starts on, and returns to when a resetsOthers facet
 * changes. One function so first render and reset cannot disagree.
 */
export function defaultFor<T extends CollectionRow>(facet: FacetDef<T>): string {
  return facet.defaultValue ?? (facet.includeAll === false ? facet.options[0]?.key : ALL);
}

/** The filters an address names. A facet it leaves out, or one no longer on offer, is on its default. */
export function filtersIn<T extends CollectionRow>(facets: FacetDef<T>[], params: URLSearchParams): Record<string, string> {
  return Object.fromEntries(
    facets.map((facet) => {
      const asked = params.get(facet.key);
      const known = asked === ALL || facet.options.some((option) => option.key === asked);
      return [facet.key, asked && known ? asked : defaultFor(facet)];
    }),
  );
}

/** The same filters as changes to the address, which leaves the defaults out. */
export function filtersOut<T extends CollectionRow>(facets: FacetDef<T>[], filters: Record<string, string>): Record<string, string | null> {
  return Object.fromEntries(
    facets.map((facet) => [facet.key, filters[facet.key] === defaultFor(facet) ? null : filters[facet.key]]),
  );
}

/**
 * The filters after picking `value` on facet `key`. A resetsOthers facet puts
 * every other facet back on its default.
 */
export function nextFilters<T extends CollectionRow>(
  facets: FacetDef<T>[],
  current: Record<string, string>,
  key: string,
  value: string,
): Record<string, string> {
  const changed = facets.find((facet) => facet.key === key);
  const next = { ...current, [key]: value };
  if (changed?.resetsOthers) {
    for (const facet of facets) {
      if (facet.key !== key) next[facet.key] = defaultFor(facet);
    }
  }
  return next;
}

/**
 * The filters an option's count is taken under: what picking it would give,
 * except for the option already selected, which counts what is on screen.
 * Picking it again changes nothing, and after a palette reveal the other
 * facets can sit off their defaults (Inventory's category on All with
 * Ownership on All), so resetting them would count a different list.
 */
export function countFilters<T extends CollectionRow>(
  facets: FacetDef<T>[],
  current: Record<string, string>,
  key: string,
  value: string,
): Record<string, string> {
  return current[key] === value ? current : nextFilters(facets, current, key, value);
}
