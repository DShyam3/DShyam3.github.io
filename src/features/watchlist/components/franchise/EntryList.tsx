import { useId, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  CircleOff,
  EyeOff,
  Film,
  Loader2,
  Pencil,
  Play,
  Plus,
  Trash2,
  Tv,
  X,
} from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { franchiseStarted, type EntryState, type OrderEntryView, type OrderView } from '@/features/watchlist/franchise';
import { SegmentedControl } from '@/components/shared/SegmentedControl';
import { WatchedWhenMenu } from '@/features/watchlist/components/WatchedWhenMenu';
import { useDismissedKeys } from '@/features/watchlist/useDismissedSuggestions';
import type { WatchedWhen } from '@/features/watchlist/watched-when';

/** Prefix for a TMDB poster path, as stored on an order entry. */
export const POSTER_BASE: string = import.meta.env.VITE_TMDB_IMAGE_BASE_URL ?? '';

/** Admin edits on a saved order, addressed by position in the list. */
export interface EntryEdits {
  /** Disables every control while a change to the order is in flight. */
  busy?: boolean;
  onMove: (from: number, to: number) => void;
  onRemove: (index: number) => void;
  /** Resolves to an error message, or null once saved. */
  onNote: (index: number, note: string) => Promise<string | null>;
}

export function stateLabel(entry: OrderEntryView): string {
  if (entry.stopped) return 'Stopped watching';
  switch (entry.state) {
    case 'watched':
      return 'Watched';
    case 'in-progress':
      return `In progress ${entry.progress?.watched ?? 0}/${entry.progress?.aired ?? 0}`;
    case 'unwatched':
      return 'Not started';
    default:
      return 'Not in library';
  }
}

const CHIP: Record<EntryState, string> = {
  watched: 'border border-positive/30 bg-positive/10 text-positive',
  'in-progress': 'border border-primary/30 bg-primary/10 text-primary',
  unwatched: 'border border-border text-foreground',
  'not-in-library': 'border border-dashed border-border text-muted-foreground',
};

export function Poster({ src, mediaType, className }: { src: string | null; mediaType: 'movie' | 'tv'; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const Icon = mediaType === 'tv' ? Tv : Film;
  return (
    <span data-section="watchlist" className={cn('block aspect-[2/3] shrink-0 overflow-hidden rounded bg-muted', className)}>
      {src && src !== failed ? (
        <img src={src} alt="" loading="lazy" onError={() => setFailed(src)} className="h-full w-full object-contain" />
      ) : (
        <span className="missing-art flex h-full w-full items-center justify-center">
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
      )}
    </span>
  );
}

function NoteEditor({ initial, onSave, onCancel }: { initial: string; onSave: (note: string) => Promise<string | null>; onCancel: () => void }) {
  const id = useId();
  const [draft, setDraft] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={async (event) => {
        event.preventDefault();
        setSaving(true);
        setError(null);
        try {
          const failure = await onSave(draft);
          if (failure) setError(failure);
        } finally {
          setSaving(false);
        }
      }}
    >
      <label className="sr-only" htmlFor={id}>Note</label>
      <Input
        id={id}
        value={draft}
        maxLength={200}
        onChange={(event) => setDraft(event.target.value)}
        placeholder="Why it sits here"
        className="min-w-0 flex-1 basis-48"
        autoFocus
      />
      <Button type="submit" disabled={saving}>Save</Button>
      <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
      {error && <p role="alert" className="basis-full text-sm text-destructive">{error}</p>}
    </form>
  );
}

/**
 * The full list of an order or a film series: position, poster, title, kind,
 * state and note. An in-library title opens its details. Admin controls appear
 * only when the matching callback is given. A title marked "Not interested"
 * (see `DismissedContext`) stays in place with its poster dimmed and says so.
 */
export function EntryList({
  view,
  onOpen,
  onAddToLibrary,
  onSeenIt,
  onNotSeen,
  notSeen,
  onDismiss,
  onToggleStopped,
  isAdding,
  edits,
  noun = 'order',
}: {
  view: OrderView;
  onOpen: (entry: OrderEntryView) => void;
  onAddToLibrary?: (entry: OrderEntryView) => void;
  onSeenIt?: (entry: OrderEntryView, when: WatchedWhen) => void;
  /** "Haven’t seen it" (a Not seen answer) on a saved film not yet watched; `notSeen` holds the keys already answered. */
  onNotSeen?: (entry: OrderEntryView) => void;
  notSeen?: ReadonlySet<string>;
  onDismiss?: (entry: OrderEntryView) => void;
  onToggleStopped?: (entry: OrderEntryView) => void;
  isAdding?: (key: string) => boolean;
  edits?: EntryEdits;
  noun?: 'order' | 'list';
}) {
  const [editing, setEditing] = useState<number | null>(null);
  const [filterMode, setFilterMode] = useState<'all' | 'remaining'>('all');
  const dismissed = useDismissedKeys();
  const todayIso = new Date().toLocaleDateString('en-CA');
  // Not seen asks only where unseenFilmCount does: a franchise only saved is still to watch.
  const started = franchiseStarted(view);

  if (view.entries.length === 0) {
    return <p className="text-sm text-muted-foreground">Nothing in this {noun} yet.</p>;
  }

  const remainingCount = view.total - view.watched;
  const canFilterRemaining = !edits && view.entries.length >= 4 && view.watched > 0 && remainingCount > 0;
  const effectiveFilter = canFilterRemaining ? filterMode : 'all';

  const indexedEntries = view.entries
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) => effectiveFilter === 'all' || entry.state !== 'watched');

  return (
    <div className="space-y-4">
      {canFilterRemaining ? (
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            Showing {indexedEntries.length} of {view.total} entries
          </span>
          <SegmentedControl
            label="Filter franchise entries"
            options={[
              { key: 'all' as const, label: `All (${view.total})` },
              { key: 'remaining' as const, label: `Remaining (${remainingCount})` },
            ]}
            value={effectiveFilter}
            onChange={setFilterMode}
          />
        </div>
      ) : null}

      <ol
        className={cn(
          edits
            ? 'divide-y divide-border/50'
            : 'grid grid-cols-1 gap-x-6 lg:grid-cols-2',
        )}
      >
        {indexedEntries.map(({ entry, index: i }) => {
          const year = entry.releaseDate?.slice(0, 4);
          const adding = isAdding?.(entry.key) ?? false;
          const releaseDate = entry.releaseDate?.slice(0, 10);
          const released = !releaseDate || releaseDate <= todayIso;
          // Once in the library a title is the library's, whatever was dismissed.
          const notInterested = entry.state === 'not-in-library' && dismissed.has(entry.key);
          const isNextUp = view.nextUp?.key === entry.key;
          // A film already saved may have been seen and not logged.
          const seenItForLibraryFilm = entry.mediaType === 'movie' && entry.state === 'unwatched' && !entry.stopped && !!releaseDate && released;
          const askNotSeen = !!onNotSeen && seenItForLibraryFilm && started && !notSeen?.has(entry.key);

          return (
            <li
              key={entry.key}
              className={cn(
                'flex items-start gap-3 py-3 transition-colors',
                !edits && 'border-b border-border/40',
                isNextUp && 'rounded-sm bg-primary/10 px-2 -mx-2',
              )}
            >
              <span className="w-6 shrink-0 pt-2 text-right font-mono text-xs tabular-nums text-muted-foreground">
                {String(i + 1).padStart(2, '0')}
              </span>
              <button
                type="button"
                onClick={() => onOpen(entry)}
                aria-label={`${entry.title} — open details`}
                className="shrink-0 self-start rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <Poster
                  src={entry.poster}
                  mediaType={entry.mediaType}
                  className={cn(
                    'w-10 sm:w-11 transition-opacity',
                    notInterested ? 'opacity-55' : 'hover:opacity-85',
                  )}
                />
              </button>
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => onOpen(entry)}
                      aria-label={`${entry.title} — open details`}
                      className="block max-w-full break-words rounded text-left text-sm sm:text-base font-medium leading-snug text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                    >
                      {entry.title}
                    </button>
                    <p className="font-mono text-xs text-muted-foreground">
                      {entry.mediaType === 'tv' ? 'Series' : 'Film'}
                      {year ? ` · ${year}` : ' · TBA'}
                      {!released ? ' · Unreleased' : ''}
                    </p>
                  </div>

                  <span
                    className={cn(
                      'inline-flex shrink-0 items-center gap-1 rounded-full px-2 min-h-5 font-mono text-xs font-medium',
                      entry.stopped
                        ? 'border border-border/70 bg-muted/60 text-muted-foreground'
                        : CHIP[entry.state],
                    )}
                  >
                    {entry.state === 'watched' && <Check className="h-3 w-3" aria-hidden="true" />}
                    {notInterested ? 'Not interested' : stateLabel(entry)}
                  </span>
                </div>

                {editing === i && edits ? (
                  <NoteEditor
                    initial={entry.note ?? ''}
                    onCancel={() => setEditing(null)}
                    onSave={async (note) => {
                      const failure = await edits.onNote(i, note);
                      if (!failure) setEditing(null);
                      return failure;
                    }}
                  />
                ) : (
                  entry.note && <p className="break-words text-xs sm:text-sm text-muted-foreground">{entry.note}</p>
                )}

                {(edits || ((onAddToLibrary || onSeenIt || onDismiss) && entry.state === 'not-in-library') || ((onSeenIt || askNotSeen) && seenItForLibraryFilm) || (onToggleStopped && entry.mediaType === 'tv' && entry.libraryId && entry.state !== 'watched')) && (
                  <div className="flex flex-wrap items-center gap-2">
                    {onToggleStopped && entry.mediaType === 'tv' && entry.libraryId && entry.state !== 'watched' && (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={adding}
                        onClick={() => onToggleStopped(entry)}
                        className="min-h-10"
                      >
                        {adding ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : entry.stopped ? (
                          <Play className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <CircleOff className="h-4 w-4" aria-hidden="true" />
                        )}
                        {entry.stopped ? 'Resume watching' : 'Stopped watching'}
                      </Button>
                    )}
                    {onAddToLibrary && entry.state === 'not-in-library' && (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={adding}
                        onClick={() => onAddToLibrary(entry)}
                        className="min-h-10"
                      >
                        {adding ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
                        {adding ? 'Adding…' : 'Add to library'}
                      </Button>
                    )}
                    {onSeenIt && (entry.state === 'not-in-library' || seenItForLibraryFilm) && released && (
                      <WatchedWhenMenu
                        releaseDate={releaseDate || undefined}
                        releaseText={entry.mediaType === 'tv' ? "On each episode's air date" : undefined}
                        disabled={adding}
                        onPick={(when) => onSeenIt(entry, when)}
                        variant="outline"
                        size="default"
                        className="min-h-10 text-sm"
                      >
                        <Check className="h-4 w-4" aria-hidden="true" />
                        Seen it
                      </WatchedWhenMenu>
                    )}
                    {askNotSeen && (
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={adding}
                        onClick={() => onNotSeen?.(entry)}
                        className="min-h-10 text-muted-foreground"
                      >
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                        Haven’t seen it
                      </Button>
                    )}
                    {onDismiss && entry.state === 'not-in-library' && !notInterested && (
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={adding}
                        onClick={() => onDismiss(entry)}
                        className="min-h-10 text-muted-foreground"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                        Not interested
                      </Button>
                    )}
                    {edits && (
                      <>
                        <Button type="button" variant="ghost" size="icon" disabled={edits.busy || i === 0} onClick={() => edits.onMove(i, i - 1)} aria-label={`Move ${entry.title} up`}>
                          <ArrowUp className="h-4 w-4" />
                        </Button>
                        <Button type="button" variant="ghost" size="icon" disabled={edits.busy || i === view.entries.length - 1} onClick={() => edits.onMove(i, i + 1)} aria-label={`Move ${entry.title} down`}>
                          <ArrowDown className="h-4 w-4" />
                        </Button>
                        <Button type="button" variant="ghost" size="icon" disabled={edits.busy} onClick={() => setEditing(i)} aria-label={`Edit note for ${entry.title}`}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button type="button" variant="ghost" size="icon" disabled={edits.busy} onClick={() => edits.onRemove(i)} aria-label={`Remove ${entry.title} from this order`}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
