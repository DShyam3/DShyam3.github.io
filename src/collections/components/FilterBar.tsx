import type { ReactNode } from 'react';
import { Filter, Search, X } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useIsMobile } from '@/hooks/use-mobile';
import { ResponsivePopover } from '@/components/ui/responsive-popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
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
  /** The list is in another order than the one it starts in. */
  sorted?: boolean;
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
  sorted = false,
}: FilterBarProps<T>) {
  const isMobile = useIsMobile();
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

  // A phone has one row: with more than one control, they all go into Filters.
  const folded = isMobile && (extraFacets.length > 0 || Boolean(sortControl));
  const choice = folded && primaryFacet && !ignored(primaryFacet)
    ? primaryFacet.options.find((option) => option.key === filters[primaryFacet.key])?.label
    : undefined;
  const activeCount = activeFilterCount + (folded && sortControl && sorted ? 1 : 0);
  const filtersLabel = `${choice ?? 'Filters'}${activeCount > 0 ? ` (${activeCount})` : ''}`;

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
      <div key={facet.key} className={primary ? 'min-w-0 flex-[3] sm:w-[210px] sm:max-w-full sm:flex-none' : 'space-y-2'}>
        {!primary && <p className="text-sm font-medium">{label}</p>}
        <Select value={ignored(facet) ? '' : filters[facet.key] ?? ALL} onValueChange={(value) => setFilter(facet.key, value)}>
          <SelectTrigger aria-label={`${label} filter`} className="min-h-11 w-full text-sm leading-tight">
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
      {!folded && primaryFacet && facetSelect(primaryFacet, true)}
      {showSearch && (
        <div className="relative min-w-0 flex-[2] sm:min-w-[150px] sm:flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label={`Search ${config.noun.plural.toLowerCase()}`}
            placeholder="Search…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            autoComplete={config.adminOnly ? 'off' : undefined}
            className={cn('h-11 w-full pl-9', search ? 'pr-10' : 'pr-3')}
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
      {(extraFacets.length > 0 || folded) && (
        <ResponsivePopover
          trigger={
            <Button
              variant="outline"
              className="min-h-11 max-w-[60%] gap-2 whitespace-normal text-left leading-tight sm:max-w-none"
              aria-label={choice ? `${filtersLabel}, filters` : undefined}
            >
              <Filter className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 [overflow-wrap:anywhere]">{filtersLabel}</span>
            </Button>
          }
          title={`Filter ${config.noun.plural.toLowerCase()}`}
          label={`${config.noun.plural} filters`}
        >
          {folded && primaryFacet && facetSelect(primaryFacet)}
          {extraFacets.map((facet) => facetSelect(facet))}
          {folded && sortControl}
        </ResponsivePopover>
      )}
      {!folded && sortControl}
    </div>
  );
}
