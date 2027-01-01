import { useMemo } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { collectionEntries, MIN_RECORD_QUERY_LENGTH, searchEntries } from '@/collections/record-search';
import { collections } from '@/collections/registry';
import type { CollectionRow } from '@/collections/types';
import { collectionQuery } from '@/collections/useCollection';
import { useAuth } from '@/contexts/AuthContext';
import { travelEntries } from '@/features/travel/travel-search';
import { travelJournalQuery } from '@/features/travel/useTravelJournal';
import { visitedCitiesQuery } from '@/features/travel/useVisitedCities';
import { visitedCountriesQuery } from '@/features/travel/useVisitedCountries';
import { watchlistLibraryQuery } from '@/features/watchlist/library-query';
import { titleDetailsQuery } from '@/features/watchlist/title-details-query';
import { titleEntries } from '@/features/watchlist/title-search';

/**
 * Finds records across every app this visitor can open. Beliefs is never searched, not even for its owner,
 * and Finance keeps its own search. What is already loaded is used as it is; the rest is read once asked for.
 */
export function useSiteSearch(query: string, open: boolean, links: readonly { to: string }[]) {
  const { isAdmin, isAuthLoading, session } = useAuth();
  const searching = open && query.trim().length >= MIN_RECORD_QUERY_LENGTH;
  const enabled = searching && !isAuthLoading;
  const searchable = useMemo(
    () => collections.filter((config) => !config.adminOnly && config.searchFields?.length && links.some((link) => link.to === config.path)),
    [links],
  );
  const lists = useQueries({
    queries: searchable.map((config) => ({ ...collectionQuery<CollectionRow>(config), enabled })),
    // Kept between renders while no row changes, so the entries below are too.
    combine: (results) => ({
      rows: results.map((result) => result.data),
      isPending: results.some((result) => result.isPending),
      isLoading: results.some((result) => result.isLoading),
      isError: results.some((result) => result.isError),
    }),
  });
  const countries = useQuery({ ...visitedCountriesQuery, enabled });
  const cities = useQuery({ ...visitedCitiesQuery, enabled });
  const journal = useQuery({ ...travelJournalQuery(session?.user.id, isAdmin), enabled });
  // Watchlist owns this copy and writes edits into it, so a search reads it only when there is none.
  const library = useQuery({ ...watchlistLibraryQuery, staleTime: Infinity, enabled });
  // Every cast list is a long read, so it is used when Watchlist has loaded it and never asked for here.
  const { data: details } = useQuery({ ...titleDetailsQuery, enabled: false });

  const entries = useMemo(() => (searching ? [
    ...searchable.flatMap((config, index) => collectionEntries({ config, rows: lists.rows[index] })),
    ...travelEntries(countries.data, cities.data, journal.data),
    ...titleEntries(library.data?.watchlist, details, isAdmin),
  ] : []), [searching, searchable, lists.rows, countries.data, cities.data, journal.data, library.data, details, isAdmin]);
  const groups = useMemo(() => searchEntries(entries, query), [entries, query]);
  const reads = [lists, countries, cities, journal, library];
  return {
    searching,
    groups,
    /** Something has still to be read, or is waiting for a connection: too soon to say nothing matches. */
    pending: searching && reads.some((read) => read.isPending && !read.isError),
    /** Being read now, so more results may yet land. */
    loading: searching && reads.some((read) => read.isLoading),
    failed: searching && reads.some((read) => read.isError),
  };
}
