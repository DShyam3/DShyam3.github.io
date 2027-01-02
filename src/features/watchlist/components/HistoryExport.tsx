import { useState } from 'react';
import { QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Download } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useAuth } from '@/contexts/AuthContext';
import { saveSheet } from '@/lib/download';
import type { Cell } from '@/lib/csv';
import { diaryQueryOptions } from '../diary-query';
import { diaryRows, scoreRows } from '../history-export';
import { watchlistLibraryQuery } from '../library-query';
import { notesQuery } from '../notes-query';
import { readOfflineEdits, withOfflineEdits, withQueuedRatings } from '../offline-edits';
import { rewatchesQuery, useOnline } from '../rewatch-query';
import { applyRatings, watchlistRatingsQuery } from '../ratings-query';

/**
 * Everything a file needs, straight from the database. A client of its own, as the page's may hold an older copy, and
 * one that fails without a connection instead of waiting for it.
 */
async function readAll(userId: string | null) {
  const client = new QueryClient({ defaultOptions: { queries: { networkMode: 'always' } } });
  // Changes made offline and not sent yet. Taken first, so one sent during the read is in both.
  const edits = readOfflineEdits(userId);
  const [library, ratings] = await Promise.all([client.fetchQuery(watchlistLibraryQuery), client.fetchQuery(watchlistRatingsQuery)]);
  return { client, items: applyRatings(withOfflineEdits(library.watchlist, edits), withQueuedRatings(ratings, edits)) };
}

/** Saves the diary or the scores. All of it is read first: a file with part of them would pass for the whole. */
export function HistoryExport() {
  const { isAdmin, ownerId } = useAuth();
  const online = useOnline();
  const [working, setWorking] = useState(false);
  if (!isAdmin) return null;

  const save = async (name: string, read: () => Promise<Cell[][]>) => {
    setWorking(true);
    try {
      const rows = await read();
      if (rows.length === 1) toast('Nothing to save yet');
      else saveSheet(rows, name);
    } catch {
      toast.error('Could not read everything, so no file was saved');
    } finally {
      setWorking(false);
    }
  };
  const diary = () => save('watch diary', async () => {
    const { client, items } = await readAll(ownerId);
    const [{ records }, rewatches] = await Promise.all([client.fetchQuery(diaryQueryOptions), client.fetchQuery(rewatchesQuery)]);
    return diaryRows(items, records, rewatches);
  });
  const scores = () => save('watch scores', async () => {
    const { client, items } = await readAll(ownerId);
    return scoreRows(items, await client.fetchQuery(notesQuery));
  });

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" disabled={working || !online}>{working ? 'Saving…' : 'Export'}</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem className="min-h-11 gap-2" onSelect={() => void diary()}><Download className="size-4" aria-hidden="true" />Diary</DropdownMenuItem>
        <DropdownMenuItem className="min-h-11 gap-2" onSelect={() => void scores()}><Download className="size-4" aria-hidden="true" />Scores and notes</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
