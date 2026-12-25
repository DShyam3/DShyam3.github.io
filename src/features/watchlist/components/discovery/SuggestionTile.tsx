import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { DiscoveryItem } from '@/features/watchlist/discovery';
import { useTMDB } from '@/features/watchlist/useTMDB';
import { useWatchlist } from '@/features/watchlist/useWatchlist';
import type { WatchedWhen } from '@/features/watchlist/watched-when';
import { PersonalRating } from '@/features/watchlist/components/PersonalRating';
import { PosterCard } from '@/features/watchlist/components/PosterCard';
import { SuggestionActions, metaLine, titleOf, useAddSuggestion } from '@/features/watchlist/components/discovery/SuggestionActions';
import { SuggestionInspector } from '@/features/watchlist/components/discovery/SuggestionInspector';

export function SuggestionTile({ item, onDismiss, onNotSeen, onHold, onRelease }: {
  item: DiscoveryItem;
  onDismiss: () => void;
  onNotSeen?: () => void;
  /** Keeps the tile in its place once its title joins the library, until `onRelease`. */
  onHold: () => void;
  onRelease: () => void;
}) {
  const { getPosterUrl } = useTMDB();
  const { watchlist, setPersonalRating, ratingsStatus } = useWatchlist();
  const actions = useAddSuggestion(item);
  const [open, setOpen] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  // Logged with Seen it: the tile offers the rating in place of its actions,
  // and goes once rated or skipped. `title` is the library's, for finding
  // the row the way the add matched it.
  const [logged, setLogged] = useState<{ title: string; focus: boolean } | null>(null);
  const posterRef = useRef<HTMLButtonElement>(null);
  const title = titleOf(item);
  const poster = item.poster_path && !imageFailed ? getPosterUrl(item.poster_path) : null;
  const openDetail = () => { setOpen(true); if (!actions.detail) void actions.loadDetail(); };
  const category = item.media === 'movie' ? 'Movies' : 'TV Shows';
  const libraryItem = logged
    ? watchlist.find((row) => row.category === category && (row.tmdb_id === item.id || row.title.toLowerCase() === logged.title.toLowerCase()))
    : undefined;
  // Only once the scores are in: until then an unrated title may only look
  // unrated, and a save onto a failed read would leave every other title
  // looking unrated too.
  const offer = !!logged && ratingsStatus === 'ready' && !!libraryItem && libraryItem.personal_rating == null;
  const prompt = item.media === 'movie' ? 'Watched — rate it?' : 'Seen it — rate the show?';
  const letGo = () => { setLogged(null); onRelease(); };
  // Nothing to offer for good: the scores failed to load, or the title
  // already has one (a library row found by its title).
  useEffect(() => {
    if (logged && (ratingsStatus === 'failed' || libraryItem?.personal_rating != null)) letGo();
  });
  const seen = async (when: WatchedWhen) => {
    // The Seen it menu's item, drawn outside the tile, holds focus until the save lands.
    const picked = document.activeElement;
    onHold();
    setOpen(false);
    const stored = await actions.add(true, when);
    if (stored === null) { onRelease(); return; }
    // Rate takes focus only from a control this tile is about to take away,
    // never from somewhere the owner has moved on to.
    const active = document.activeElement;
    setLogged({
      title: stored,
      focus: !active || active === document.body || active === picked || !!posterRef.current?.closest('article')?.contains(active),
    });
  };
  return (
    <>
      <PosterCard
        title={title}
        poster={poster}
        onOpen={openDetail}
        cardRef={posterRef}
        subtitle={metaLine(item)}
        meta={
          <>
            {/* A wildcard is labelled like a franchise release: it is not a seed's suggestion. */}
            {offer ? (
              <span className="truncate text-xs font-medium text-primary">{prompt}</span>
            ) : item.kind === 'recommendation' && !item.wildcard ? (
              <span className="truncate text-xs text-muted-foreground" title={item.reason}>
                {item.shortReason ?? item.reason}
              </span>
            ) : item.shortReason ? (
              <span className="truncate text-xs font-medium text-primary" title={item.reason}>
                {item.shortReason}
              </span>
            ) : <span />}
            {actions.pending ? (
              <span role="status" className="truncate text-xs text-muted-foreground">Adding…</span>
            ) : actions.error && !open ? (
              <span role="alert" className="truncate text-xs text-destructive">{actions.error}</span>
            ) : null}
          </>
        }
        footer={logged ? (
          // One row, the height of the actions it replaces; the prompt is in the meta line.
          <div className="flex shrink-0 items-center gap-1 border-t px-2 py-2">
            {offer && libraryItem ? (
              <PersonalRating
                label={`Your rating of ${title}`}
                value={libraryItem.personal_rating}
                onChange={async (rating) => { await setPersonalRating(libraryItem, rating); letGo(); }}
                prompt={prompt}
                showLabel={false}
                onSkip={letGo}
                autoFocus={logged.focus}
              />
            ) : (
              <>
                <span role="status" className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                  {ratingsStatus === 'loading' ? 'Loading your ratings…' : 'Saving…'}
                </span>
                <Button type="button" variant="ghost" size="sm" className="min-h-11 text-xs" onClick={letGo} aria-label={`Skip rating ${title}`}>
                  Skip
                </Button>
              </>
            )}
          </div>
        ) : (
          <SuggestionActions item={item} onDismiss={onDismiss} onSeen={(when) => { void seen(when); }} onNotSeen={onNotSeen} actions={actions} layout="tile" />
        )}
      />
      {open && (
        <SuggestionInspector
          item={item}
          title={title}
          poster={poster}
          actions={actions}
          logged={Boolean(logged)}
          onClose={() => setOpen(false)}
          onPosterError={() => setImageFailed(true)}
          onDismiss={() => { setOpen(false); onDismiss(); }}
          onSeen={(when) => { void seen(when); }}
          onNotSeen={onNotSeen && (() => { setOpen(false); onNotSeen(); })}
        />
      )}
    </>
  );
}
