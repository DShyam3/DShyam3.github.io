import type { ReactNode } from 'react';
import { Filter, Search, X } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ResponsivePopover } from '@/components/ui/responsive-popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ALL } from '../facets';
import type { CollectionConfig, CollectionRow, FacetDef } from '../types';

interface FilterBarProps<T extends CollectionRow> {
  config: CollectionConfig<T>;
  filters: Record<string, string>;
  setFilter: (key: string, value: string) => void;
  countFor: (facetKey: string, optionKey: string) => number;
  search: string;
  setSearch: (value: string) => void;
  sortControl?: ReactNode;
}

/** Collection controls use the same compact rows as the watchlist library. */
export function FilterBar<T extends CollectionRow>({
  config,
  filters,
  setFilter,
  countFor,
  search,
  setSearch,
  sortControl,
}: FilterBarProps<T>) {
  const showSearch = Boolean(config.searchFields?.length);
  const ignored = (facet: FacetDef<T>) => Boolean(search.trim()) && facet.ignoredWhileSearching;
  // The first control stays, as the way back to one option; the rest have nothing to say during a search.
  const [primaryFacet, ...extraFacets] = config.facets.filter(
    (facet, index) => !facet.hiddenWhen?.(filters) && (index === 0 || !ignored(facet)),
  );
  const activeFilterCount = extraFacets.filter(
    (facet) => (filters[facet.key] ?? ALL) !== (facet.defaultValue ?? ALL),
  ).length;

  if (!primaryFacet && !showSearch && !sortControl) return null;

  const facetSelect = (facet: FacetDef<T>, primary = false) => {
    const all = { key: ALL, label: 'All' };
    // A facet without All still lists it while an address asks for it, or the
    // trigger would show a blank value.
    const options = ignored(facet)
      ? facet.options
      : facet.includeAll === false
      ? filters[facet.key] === ALL ? [...facet.options, all] : facet.options
      : facet.allLast ? [...facet.options, all] : [all, ...facet.options];
    const label = facet.label ?? facet.key.replace(/[_-]/g, ' ').replace(/^./, (letter) => letter.toUpperCase());

    return (
      <div key={facet.key} className={primary ? 'w-[210px] max-w-full shrink-0' : 'space-y-2'}>
        {!primary && <p className="text-sm font-medium">{label}</p>}
        <Select value={ignored(facet) ? '' : filters[facet.key] ?? ALL} onValueChange={(value) => setFilter(facet.key, value)}>
          <SelectTrigger aria-label={`${label} filter`} className="h-11 w-full text-sm">
            <SelectValue placeholder="All" />
          </SelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem key={option.key} value={option.key}>
                {option.label} ({countFor(facet.key, option.key)})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    );
  };

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      {primaryFacet && facetSelect(primaryFacet, true)}
      {showSearch && (
        <div className="relative min-w-[150px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label={`Search ${config.noun.plural.toLowerCase()}`}
            placeholder="Search…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            autoComplete={config.adminOnly ? 'off' : undefined}
            className="h-11 w-full pl-9 pr-10"
          />
          {search && (
            <Button
              variant="ghost"
              size="icon"
              className="group/clear absolute right-0 top-0 h-11 w-11 text-muted-foreground hover:bg-transparent focus-visible:ring-0 focus-visible:ring-offset-0"
              aria-label="Clear search"
              onClick={() => setSearch('')}
            >
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors group-hover/clear:bg-secondary group-hover/clear:text-secondary-foreground group-focus-visible/clear:ring-2 group-focus-visible/clear:ring-ring">
                <X className="h-4 w-4" />
              </span>
            </Button>
          )}
        </div>
      )}
      {extraFacets.length > 0 && (
        <ResponsivePopover
          trigger={
            <Button variant="outline" className="h-11 gap-2">
              <Filter className="h-4 w-4" />Filters{activeFilterCount > 0 && ` (${activeFilterCount})`}
            </Button>
          }
          title={`Filter ${config.noun.plural.toLowerCase()}`}
          label={`${config.noun.plural} filters`}
        >
          {extraFacets.map((facet) => facetSelect(facet))}
        </ResponsivePopover>
      )}
      {sortControl}
    </div>
  );
}
