import { useState, type ReactNode } from 'react';
import { Check, EyeOff, Plus, X } from '@/components/ui/icons';
import { Button, type ButtonProps } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useAuth } from '@/contexts/AuthContext';
import { discoveryDate, type DiscoveryItem } from '@/features/watchlist/discovery';
import { discoveryAddPayload } from '@/features/watchlist/discovery-add';
import { useTMDB } from '@/features/watchlist/useTMDB';
import { useWatchlist } from '@/features/watchlist/useWatchlist';
import type { WatchedWhen } from '@/features/watchlist/watched-when';
import { WatchedWhenMenu } from '@/features/watchlist/components/WatchedWhenMenu';

type Detail = NonNullable<Awaited<ReturnType<ReturnType<typeof useTMDB>['getMovieDetails']>>>;

export const titleOf = (item: DiscoveryItem) => item.title || item.name || 'Untitled';
const mediaLabel = (item: DiscoveryItem) => (item.media === 'movie' ? 'Film' : 'Series');

/** "2014 · Film" for the back catalogue, "Thu 27 Nov · Film" (with year if another year) for what is coming. */
export function metaLine(item: DiscoveryItem): string {
  const date = discoveryDate(item);
  if (!date) return mediaLabel(item);
  if (item.kind === 'upcoming') {
    const parsed = new Date(`${date.slice(0, 10)}T12:00:00`);
    const includeYear = parsed.getFullYear() !== new Date().getFullYear();
    const when = parsed.toLocaleDateString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      ...(includeYear && { year: 'numeric' }),
    });
    return `${when} · ${mediaLabel(item)}`;
  }
  return `${date.slice(0, 4)} · ${mediaLabel(item)}`;
}

/**
 * Add, or add as already seen. Details come from TMDB first, the same way the
 * library's own add search builds a row.
 */
export function useAddSuggestion(item: DiscoveryItem) {
  const { addWatchlistItem } = useWatchlist();
  const { getMovieDetails } = useTMDB();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [detail, setDetail] = useState<Detail | null>(null);
  const fetchDetail = async () => {
    const data = detail ?? await getMovieDetails(item.id, item.media);
    if (!data) throw new Error('Unavailable');
    setDetail(data);
    return data;
  };
  const run = async <T,>(action: () => Promise<T>, failure: string): Promise<T | undefined> => {
    setPending(true); setError('');
    try { return await action(); } catch { setError(failure); return undefined; } finally { setPending(false); }
  };
  /**
   * The title as the library stores it once it is there (added, or already
   * there under that title); null if the add failed or the same add is
   * already in flight.
   */
  const add = async (watched: boolean, watchedWhen?: WatchedWhen): Promise<string | null> => (await run(async () => {
    const data = await fetchDetail();
    const payload = discoveryAddPayload(item, data, watched);
    // The library refresh removes this suggestion once the save succeeds.
    return (await addWatchlistItem(payload, { watchedWhen, seasons: data.seasons })) ? payload.title : null;
  }, 'Could not add this title. Please try again.')) ?? null;
  const loadDetail = () => run(async () => { await fetchDetail(); }, 'Could not load details. Try again.');
  return { pending, error, detail, add, loadDetail };
}

export function SuggestionActions({ item, onDismiss, onSeen, onNotSeen, actions, layout }: {
  item: DiscoveryItem;
  onDismiss: () => void;
  onSeen: (when: WatchedWhen) => void;
  /** Only on Likely seen tiles, which ask whether you have seen it. */
  onNotSeen?: () => void;
  actions: ReturnType<typeof useAddSuggestion>;
  layout: 'tile' | 'row';
}) {
  const { isAdmin } = useAuth();
  const title = titleOf(item);
  // Only a released title can already have been seen; recommendations can
  // be dated in the future too.
  const date = discoveryDate(item).slice(0, 10);
  const released = item.kind !== 'upcoming' && (!date || date <= new Date().toLocaleDateString('en-CA'));
  // Seen it asks when, as Mark as watched does: a title seen years ago must
  // not land in the Diary as watched today.
  const seenIt = (children: ReactNode, style: { size: ButtonProps['size']; className: string; label?: string }) => (
    <WatchedWhenMenu
      releaseDate={date || undefined}
      releaseText={item.media === 'tv' ? 'On each episode\'s air date' : undefined}
      disabled={actions.pending}
      onPick={onSeen}
      variant="outline"
      {...style}
    >
      {children}
    </WatchedWhenMenu>
  );
  if (layout === 'row') {
    return (
      <div className="flex flex-wrap gap-2">
        {isAdmin && <Button onClick={() => { void actions.add(false); }} disabled={actions.pending}><Plus className="h-4 w-4" />Add to watchlist</Button>}
        {isAdmin && released && seenIt(<><Check className="h-4 w-4" />Seen it</>, { size: 'default', className: 'min-h-11 text-sm' })}
        {onNotSeen && <Button variant="outline" onClick={onNotSeen} disabled={actions.pending}><EyeOff className="h-4 w-4" />Haven’t seen it</Button>}
        <Button variant="ghost" onClick={onDismiss} disabled={actions.pending}><X className="h-4 w-4" />Not interested</Button>
      </div>
    );
  }
  // Under the card's text, never over the artwork (DESIGN_SYSTEM.md); aligned
  // footer bar matching Library's schedule action row, with 44px touch targets.
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-1 border-t px-2 py-2">
      {isAdmin && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="outline" size="icon" className="h-11 w-11" onClick={() => { void actions.add(false); }} disabled={actions.pending} aria-label={`Add ${title} to watchlist`}>
              <Plus className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Add to watchlist</TooltipContent>
        </Tooltip>
      )}
      {isAdmin && released && seenIt(<Check className="h-4 w-4" />, { size: 'icon', className: 'h-11 w-11', label: `Add ${title} as already watched` })}
      {onNotSeen && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon" className="h-11 w-11 text-muted-foreground" onClick={onNotSeen} disabled={actions.pending} aria-label={`Haven’t seen it — ${title}`}>
              <EyeOff className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Haven’t seen it</TooltipContent>
        </Tooltip>
      )}
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="icon" className="h-11 w-11 text-muted-foreground" onClick={onDismiss} disabled={actions.pending} aria-label={`Not interested in ${title}`}>
            <X className="h-4 w-4" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Not interested · Show fewer like this</TooltipContent>
      </Tooltip>
    </div>
  );
}
