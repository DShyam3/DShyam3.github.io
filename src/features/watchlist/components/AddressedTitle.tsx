import { useCallback, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { visibleLibraryFor } from '../library-state';
import { useWatchlist } from '../useWatchlist';
import { useSchedule } from '../useSchedule';
import { closeAddressTitle, hasLocalTitleInspector, parseTitleSlug } from '../useTitleInAddress';
import { WatchlistDetailDialog } from './WatchlistDetailDialog';
import { SmartScheduleDialog, scheduleReleaseDate } from './SmartScheduleDialog';
import { tmdbIdsOf } from '../title-ref';
import { EntryPreviewDialog } from './franchise/EntryPreviewDialog';
import { useAddToLibrary } from './franchise/useAddToLibrary';

export function AddressedTitle() {
  const { search } = useLocation();
  const slug = new URLSearchParams(search).get('title');
  return slug && !hasLocalTitleInspector(slug) ? <ResolvedTitle key={slug} slug={slug} /> : null;
}

function ResolvedTitle({ slug }: { slug: string }) {
  const navigate = useNavigate();
  const close = useCallback((open: boolean) => {
    if (!open) closeAddressTitle(slug, navigate);
  }, [slug, navigate]);
  const { isAdmin } = useAuth();
  const { watchlist, getAutoStatus, toggleEpisodeWatched, isEpisodeWatched, isSeasonWatched, syncSingleItem, syncing } = useWatchlist();
  const { isInSchedule, addToSchedule, removeFromScheduleByWatchlistId } = useSchedule();
  const { addToLibrary, isAdding } = useAddToLibrary();
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const address = parseTitleSlug(slug);
  if (!address) return null;
  const item = visibleLibraryFor(watchlist, isAdmin).find((row) =>
    row.category === address.category && (address.preview ? tmdbIdsOf(row).includes(Number(address.id)) : row.id === address.id));
  if (!item && address.preview) {
    const mediaType = address.category === 'Movies' ? 'movie' : 'tv';
    const entry = { key: slug, mediaType, tmdbId: Number(address.id), title: mediaType === 'movie' ? 'Film' : 'Series',
      releaseDate: null, poster: null, state: 'not-in-library', libraryId: null, progress: null } as const;
    return <EntryPreviewDialog fromAddress entry={entry} onOpenChange={close} adding={isAdding(slug)}
      onAddToLibrary={isAdmin ? addToLibrary : undefined}
      onSeenIt={isAdmin ? (selected, when) => addToLibrary(selected, { watched: true, watchedWhen: when }) : undefined} />;
  }
  if (!item) return null;
  return <>
    <WatchlistDetailDialog fromAddress open item={item} onOpenChange={close} status={getAutoStatus(item)}
      isScheduled={isInSchedule(item)} onSchedule={isAdmin ? () => setScheduleOpen(true) : undefined}
      onRemoveFromSchedule={isAdmin ? () => askDelete({ name: item.title, title: 'Remove from schedule',
        confirmLabel: 'Remove', description: 'The title stays in your library.',
        onConfirm: () => { void removeFromScheduleByWatchlistId(item); },
      }) : undefined}
      toggleEpisodeWatched={isAdmin ? toggleEpisodeWatched : undefined}
      isEpisodeWatched={isEpisodeWatched} isSeasonWatched={isSeasonWatched}
      onResync={isAdmin ? () => { void syncSingleItem(item); } : undefined} syncing={syncing} />
    {scheduleOpen && <SmartScheduleDialog open onOpenChange={setScheduleOpen} title={item.title}
      releaseDate={scheduleReleaseDate(item)} defaultMode={item.category === 'TV Shows' ? 'weekly' : 'date'}
      onAdd={(day, date, mode) => {
        void addToSchedule({ day, mode, scheduledDate: mode === 'date' ? date : undefined,
          watchlistItemId: item.id, category: item.category, title: item.title, image_url: item.image_url });
        setScheduleOpen(false);
      }} />}
    {deleteDialog}
  </>;
}
