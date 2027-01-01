import { useState } from 'react';
import { Check } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { nextEpisodeToWatch } from '@/features/watchlist/library-state';
import { useWatchlist, type WatchlistItem } from '@/features/watchlist/useWatchlist';
import { displayTitle } from '@/features/watchlist/watchlist-utils';
import { useToast } from '@/hooks/use-toast';

/** Shared by every button: the next episode, or another show's card, takes a pressed one's place at once, so a double press must not mark both. */
let lastPress = -Infinity;
const AGAIN_AFTER_MS = 700;

/**
 * Marks the next episode of a series watched, for the owner, with a way back. `only` hides it unless that is the
 * episode it would mark, so a later one in a calendar cannot mark an earlier one.
 */
export function MarkNextEpisode({ item, only, icon }: { item: WatchlistItem; only?: { season: number; episode: number }; icon?: boolean }) {
  const { isAdmin } = useAuth();
  const { isEpisodeWatched, toggleEpisodeWatched } = useWatchlist();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  if (!isAdmin || item.category !== 'TV Shows') return null;
  const next = nextEpisodeToWatch(item, new Date(), (season, episode) => isEpisodeWatched(item.id, season, episode.episode_number));
  if (!next || (only && (only.season !== next.season || only.episode !== next.episode.episode_number))) return null;
  const { season, episode: { episode_number: episode } } = next;
  const code = `S${season}E${episode}`;
  const title = displayTitle(item.title, item.year);

  const mark = async () => {
    if (performance.now() - lastPress < AGAIN_AFTER_MS) return;
    lastPress = performance.now();
    setBusy(true);
    window.setTimeout(() => setBusy(false), AGAIN_AFTER_MS);
    if (await toggleEpisodeWatched(item.id, season, episode, true)) {
      toast({ title: `${title} ${code} watched`, action: { label: 'Undo', onClick: () => void toggleEpisodeWatched(item.id, season, episode, false) } });
    }
  };

  // Not `disabled` while it saves: that would drop keyboard focus.
  return icon ? (
    <Button type="button" variant="ghost" size="icon" aria-disabled={busy} aria-label={`Mark ${title} ${code} watched`} title={`Mark ${code} watched`} onClick={() => void mark()} className="h-9 w-9 shrink-0 rounded-full text-muted-foreground hover:text-foreground aria-disabled:opacity-50">
      <Check className="h-4 w-4" aria-hidden="true" />
    </Button>
  ) : (
    <Button type="button" variant="link" size="sm" aria-disabled={busy} aria-label={`Mark ${title} ${code} watched`} onClick={() => void mark()} className="px-0 text-xs aria-disabled:opacity-50">
      <Check className="h-3.5 w-3.5" aria-hidden="true" />Mark watched
    </Button>
  );
}
