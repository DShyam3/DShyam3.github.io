import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { collectionQuery } from '@/collections/useCollection';
import { useJobs } from '@/features/dev/useDevHealth';
import { inventoryCollection } from '@/features/inventory/inventory';
import type { InventoryRow } from '@/features/inventory/types';
import { usePrivateDetails } from '@/features/inventory/usePrivateDetails';
import { linkChecksQuery } from '@/features/links/LinkCheckStatus';
import { linksCollection } from '@/features/links/links';
import type { CheckedLink } from '@/features/links/link-check';
import { travelJournalQuery } from '@/features/travel/useTravelJournal';
import { useAuth } from '@/contexts/AuthContext';
import { toDos } from './to-do';

/** Read for the owner only: most of it is readable by no one else. */
export function useToDos() {
  const { session } = useAuth();
  const journal = useQuery(travelJournalQuery(session?.user.id, true));
  const stored = useQuery(collectionQuery(inventoryCollection));
  const details = usePrivateDetails();
  const links = useQuery(collectionQuery(linksCollection));
  const checks = useQuery(linkChecksQuery);
  const jobs = useJobs(true, false);
  const { attach, ready } = details;

  const rows = useMemo(() => toDos({
    journal: journal.data,
    items: ready && stored.data ? attach(stored.data as InventoryRow[]) : undefined,
    links: links.data as CheckedLink[] | undefined,
    checks: checks.data,
    jobs: jobs.data,
  }, new Date()), [journal.data, ready, stored.data, attach, links.data, checks.data, jobs.data]);

  // Offline a list waits without failing, for ever as far as this page can tell.
  const offline = !navigator.onLine;
  const missing = (query: { isError: boolean; data: unknown }) => !query.data && (query.isError || offline);
  // Said by name: silence from a list that did not load would read as nothing to do.
  const parts = [
    { name: 'Travel', failed: missing(journal), retry: () => void journal.refetch() },
    { name: 'Inventory', failed: details.failed || missing(stored) || (offline && !ready), retry: () => { details.retry(); void stored.refetch(); } },
    { name: 'Links', failed: missing(links) || missing(checks), retry: () => { void links.refetch(); void checks.refetch(); } },
    { name: 'Dev Status', failed: jobs.data === undefined && (jobs.isError || offline), retry: () => void jobs.refetch() },
  ];
  const failed = parts.filter((part) => part.failed);
  return {
    rows,
    journal: journal.data,
    loading: !offline && (journal.isPending || stored.isPending || (!ready && !details.failed) || links.isPending || checks.isPending || jobs.isPending),
    failed: failed.map((part) => part.name),
    retry: () => failed.forEach((part) => part.retry()),
  };
}
