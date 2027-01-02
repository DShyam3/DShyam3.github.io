import { useMemo, useCallback, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { flushPublicQueryPersistence } from '@/lib/query-cache-persistence';
import { putInAddress, useChoice, useSearchText } from '@/hooks/useChoice';
import { supabaseTableQuery, useSupabaseTable, type TableReadOptions } from '@/hooks/useSupabaseTable';
import type { CollectionConfig, CollectionRow, OwnerDetails, SeveralAdds } from './types';
import { attachedPictures, pictureFields, removeUnusedFiles } from './stored-files';
import { matchesWords } from './record-search';
import { ALL, applyFacets, countFilters, filtersIn, filtersOut, nextFilters, searchFilters } from './facets';
import { groupRows } from './group-rows';


/** The read a collection's page makes. One function, so the warm-up asks for the same key. */
function collectionRead<T extends CollectionRow>(config: CollectionConfig<T>): TableReadOptions {
  return {
    columns: config.columns,
    collection: true,
    ...(config.sortColumn
      ? {
          orderBy: {
            column: config.sortColumn,
            ascending: config.sortAscending ?? false,
          },
        }
      : {}),
  };
}

/** A collection's rows as query options, for fetching them before its page mounts. */
export const collectionQuery = <T extends CollectionRow>(config: CollectionConfig<T>) =>
  supabaseTableQuery<T>(config.table, collectionRead(config));

/**
 * Data + filtering for one collection, driven entirely by its config.
 *
 * Replaces the near-identical useBooks / useLinks / useArticles / useRecipes /
 * useInspirations / usePhotos / useBeliefs hooks, which differed only in the
 * noun. The facet model also covers the watchlist's six filters, so that page
 * does not need its own copy either.
 */
export function useCollection<T extends CollectionRow>(config: CollectionConfig<T>, details?: OwnerDetails<T>) {
  const { data: stored, loading, error, refresh, addItem, updateItem, removeItem } = useSupabaseTable<T>(
    config.table,
    collectionRead(config),
  );

  const attach = details?.attach;
  const data = useMemo(() => attach?.(stored) ?? stored, [attach, stored]);

  // One entry per facet, read from the address. Most start at ALL (no filter); a facet that opts out
  // of the All option starts on its declared default, or its first option.
  const navigate = useNavigate();
  const { search: address } = useLocation();
  const filters = useMemo(() => filtersIn(config.facets, new URLSearchParams(address)), [config.facets, address]);
  // A private page's search words stay out of the address: the browser's history keeps it past sign-out, and
  // the visit counter reads it.
  const inAddress = useSearchText();
  const onPage = useState('');
  const [search, setSearch] = config.adminOnly ? onPage : inAddress;

  // What the list and its controls are under; `filters` stays what the address names.
  const applied = useMemo(() => searchFilters(config.facets, filters, search), [config.facets, filters, search]);

  const setFilter = useCallback(
    (key: string, value: string) => {
      if (search && config.facets.find((facet) => facet.key === key)?.ignoredWhileSearching) setSearch('');
      putInAddress(navigate, filtersOut(config.facets, nextFilters(config.facets, filters, key, value)));
    },
    [config.facets, filters, navigate, search, setSearch],
  );

  const searched = useMemo(() => {
    const fields = config.searchFields;
    if (!fields?.length || !search.trim()) return data;
    return data.filter((item) => matchesWords(item, fields, search));
  }, [data, search, config.searchFields]);

  const faceted = useMemo(() => applyFacets(config.facets, searched, applied), [config.facets, searched, applied]);

  const sortOptions = useMemo(
    () => (config.sortOptions ?? []).filter(({ has }) => !has || faceted.some(has)),
    [config.sortOptions, faceted],
  );
  const [sortKey, setSortKey] = useChoice('sort', sortOptions.map((option) => option.key), sortOptions[0]?.key ?? '');
  const sortOption = sortOptions.find((o) => o.key === sortKey);

  const items = useMemo(
    () => (sortOption ? [...faceted].sort(sortOption.compare) : faceted),
    [faceted, sortOption],
  );

  /**
   * The grid split into labelled sections, or null when this collection does
   * not group (or the current filters do not call for it).
   */
  const groups = useMemo(() => {
    const spec = config.groupBy;
    const defined = spec?.groupsFor(applied);
    if (!spec || !defined) return null;

    return groupRows(items, spec.field, defined, spec.ungroupedLabel);
  }, [items, config.groupBy, applied]);

  /**
   * How many items an option would show if selected. Counts respect the search
   * box and the *other* facets, so the numbers match what a click produces.
   */
  const countFor = useCallback(
    (facetKey: string, optionKey: string) => {
      const facet = config.facets.find((f) => f.key === facetKey);
      if (!facet) return 0;
      // Picking from an ignored facet ends the search, so its counts are taken without one.
      const endsSearch = Boolean(search.trim()) && facet.ignoredWhileSearching;
      const candidateFilters = endsSearch
        ? nextFilters(config.facets, filters, facetKey, optionKey)
        : countFilters(config.facets, applied, facetKey, optionKey);
      const pool = applyFacets(config.facets, endsSearch ? data : searched, candidateFilters, facetKey);
      if (optionKey === ALL) return pool.length;
      if (facet.match) {
        return pool.filter((item) => facet.match!(item, optionKey)).length;
      }
      return pool.filter((item) => String(item[facet.field]) === optionKey).length;
    },
    [config.facets, data, search, searched, filters, applied],
  );

  const queryClient = useQueryClient();
  const several: SeveralAdds = {
    add: async (values) => {
      const { error } = await (supabase as unknown as SupabaseClient).from(config.table).insert(values);
      if (error) throw error;
    },
    recorded: async (field, url) => {
      const { data, error } = await (supabase as unknown as SupabaseClient).from(config.table).select('id').eq(field, url).limit(1);
      if (error) throw error;
      return data.length > 0;
    },
    done: async () => {
      await refresh();
      await flushPublicQueryPersistence(queryClient);
    },
  };

  const picturesOf = (id: string) => {
    const row = data.find((item) => item.id === id);
    return pictureFields(config).flatMap((field) => (row?.[field] ? [String(row[field])] : []));
  };

  return {
    items,
    groups,
    all: data,
    /** The rows as the table holds them, without any owner's details. */
    stored,
    loading,
    error,
    refresh,
    sortKey,
    setSortKey,
    sortOptions,
    filters: applied,
    setFilter,
    search,
    setSearch,
    countFor,
    addItem: details?.add ?? addItem,
    several,
    updateItem: async (id: string, updates: Partial<T>) => {
      const before = picturesOf(id);
      const save = (changes: Partial<T>) => updateItem({ id, updates: changes });
      const saved = await (details ? details.update(id, updates, save) : save(updates));
      void removeUnusedFiles(before.filter((url) => !pictureFields(config).some((field) => saved[field] === url)));
      return saved;
    },
    removeItem: async (id: string) => {
      // Read first: they go with the record.
      const before = [...picturesOf(id), ...await attachedPictures(config, id)];
      await removeItem(id);
      void removeUnusedFiles(before);
    },
  };
}
