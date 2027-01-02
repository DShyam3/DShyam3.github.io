import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { NotOwner } from '@/components/layout/NotOwner';
import { PageLoader } from '@/components/layout/PageLoader';
import { useAuth } from '@/contexts/AuthContext';
import { EntryPreviewDialog } from '@/features/watchlist/components/franchise/EntryPreviewDialog';
import { NewOrderForm } from '@/features/watchlist/components/franchise/NewOrderForm';
import { OrderCard } from '@/features/watchlist/components/franchise/OrderCard';
import { useAddToLibrary } from '@/features/watchlist/components/franchise/useAddToLibrary';
import { useOrderActions } from '@/features/watchlist/components/franchise/useOrderActions';
import { SectionFailure } from '@/features/watchlist/components/SectionFailure';
import { WatchlistDetailDialog } from '@/features/watchlist/components/WatchlistDetailDialog';
import { LibrarySubNav, WatchlistNav } from '@/features/watchlist/components/WatchlistNav';
import { buildOrderView, libraryLookup, type OrderEntryView } from '@/features/watchlist/franchise';
import { useWatchlist } from '@/features/watchlist/useWatchlist';
import { createOrder, listsQuery } from '@/features/watchlist/viewing-orders-query';

/** The owner's own lists, such as "Comfort rewatches". Nobody else can read them. */
export default function WatchlistLists() {
  const { isAdmin, isAuthLoading } = useAuth();
  if (isAuthLoading) return <PageLoader />;
  return isAdmin ? <Lists /> : <NotOwner />;
}

function Lists() {
  const { watchlist, loading: libraryLoading, getAutoStatus, isEpisodeWatched, isSeasonWatched, toggleEpisodeWatched } = useWatchlist();
  const { addToLibrary, toggleStopped, isAdding } = useAddToLibrary();
  const { run, busyOrders, actionsFor, deleteDialog } = useOrderActions('list');
  const lists = useQuery(listsQuery);
  const [selectedKey, setSelectedKey] = useState<{ id: string; category: 'Movies' | 'TV Shows' } | null>(null);
  const [preview, setPreview] = useState<OrderEntryView | null>(null);

  const lookup = useMemo(() => libraryLookup(watchlist, new Date()), [watchlist]);
  const items = useMemo(
    () => (lists.data ?? []).map((list) => ({ list, view: buildOrderView(list.entries, lookup) })),
    [lists.data, lookup],
  );
  const selected = selectedKey && watchlist.find((item) => item.category === selectedKey.category && item.id === selectedKey.id);
  // Lists are not kept on the device, so without a connection there is nothing to wait for.
  const offline = !lists.data && lists.fetchStatus === 'paused';
  const loading = !offline && (libraryLoading || lists.isPending);

  const openEntry = (entry: OrderEntryView) => {
    if (entry.libraryId) setSelectedKey({ id: entry.libraryId, category: entry.mediaType === 'movie' ? 'Movies' : 'TV Shows' });
    else setPreview(entry);
  };

  const create = async (name: string) =>
    items.some(({ list }) => list.name.trim().toLowerCase() === name.trim().toLowerCase())
      ? 'You already have a list with this name'
      : run(() => createOrder({ name, kind: 'list' }), 'Could not create the list');

  const toolbar = (
    <div className="watchlist-toolbar flex min-w-0 flex-wrap items-center justify-start gap-x-3 gap-y-2 py-2">
      <WatchlistNav current="library" />
      <LibrarySubNav current="lists" />
      <div className="ml-auto">
        <NewOrderForm noun="list" example="Comfort rewatches" onCreate={create} />
      </div>
    </div>
  );

  return (
    <AppShell title="Watchlist" subtitle="Lists" toolbar={toolbar}>
      <div className="space-y-4 pb-8 pt-4">
        {loading && <p role="status" className="text-sm text-muted-foreground">Loading your lists…</p>}
        {offline && <SectionFailure>Your lists need a connection</SectionFailure>}
        {lists.isError && <SectionFailure>Could not load your lists</SectionFailure>}
        {!loading && !offline && !lists.isError && items.length === 0 && (
          <p className="text-sm text-muted-foreground">No lists yet. Make one here, or from any title you open.</p>
        )}
        {!loading && items.length > 0 && (
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 lg:grid-flow-dense lg:gap-6">
            {items.map(({ list, view }) => (
              <OrderCard
                key={list.id}
                order={list}
                view={view}
                actions={actionsFor(list)}
                busy={busyOrders.has(list.id)}
                onOpen={openEntry}
                onAddToLibrary={(entry) => void addToLibrary(entry)}
                onSeenIt={(entry, when) => void addToLibrary(entry, { watched: true, watchedWhen: when })}
                onToggleStopped={(entry) => void toggleStopped(entry)}
                isAdding={isAdding}
              />
            ))}
          </div>
        )}
      </div>
      {deleteDialog}
      {selected && (
        <WatchlistDetailDialog
          open
          onOpenChange={(open) => { if (!open) setSelectedKey(null); }}
          item={selected}
          status={getAutoStatus(selected)}
          toggleEpisodeWatched={toggleEpisodeWatched}
          isEpisodeWatched={isEpisodeWatched}
          isSeasonWatched={isSeasonWatched}
        />
      )}
      {preview && (
        <EntryPreviewDialog
          entry={preview}
          onOpenChange={(open) => { if (!open) setPreview(null); }}
          onAddToLibrary={(entry) => addToLibrary(entry)}
          onSeenIt={(entry, when) => addToLibrary(entry, { watched: true, watchedWhen: when })}
          adding={isAdding(preview.key)}
        />
      )}
    </AppShell>
  );
}
