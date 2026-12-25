import { useEffect, useRef, useState, type RefObject } from 'react';
import { CardGrid } from '@/components/shared/CardGrid';
import { keepHeldInPlace, type DiscoveryItem, type HeldTile } from '@/features/watchlist/discovery';
import { discoveryKey } from '@/features/watchlist/discovery-key';
import { useKeepFocusInList } from '@/features/watchlist/keep-focus';
import type { LibraryType } from '@/features/watchlist/library-state';
import { SuggestionTile } from '@/features/watchlist/components/discovery/SuggestionTile';

export const tileKey = (item: DiscoveryItem) => discoveryKey(item.media, item.id);

/**
 * A grid of suggestion tiles. It stays mounted when `items` empties, so a
 * tile still offering its rating outlives the last of the others.
 */
export function TileGrid({ items, type = 'all', onDismiss, notSeenOf, fallbackRef }: {
  items: DiscoveryItem[];
  /** The tab: a held tile of the other media waits out of sight. */
  type?: LibraryType;
  onDismiss: (item: DiscoveryItem) => void;
  /** A tile's "Haven't seen it", for the tiles that ask whether you have (Likely seen's). */
  notSeenOf?: (item: DiscoveryItem) => (() => void) | undefined;
  /** Takes focus when the last tile leaves under it. */
  fallbackRef?: RefObject<HTMLElement | null>;
}) {
  // A tile logged with Seen it leaves `items` as its title joins the library;
  // it is held where it was while it offers the rating.
  const [held, setHeld] = useState<HeldTile<DiscoveryItem>[]>([]);
  const gridRef = useRef<HTMLDivElement>(null);
  // A held tile of the other media is let go on a tab change: hidden, its
  // tile would unmount and forget it was asking. Filtered here too for the
  // render before that lands.
  useEffect(() => {
    const ofType = (entry: HeldTile<DiscoveryItem>) => type === 'all' || entry.item.media === type;
    setHeld((current) => (current.every(ofType) ? current : current.filter(ofType)));
  }, [type]);
  const shown = keepHeldInPlace(items, held.filter((entry) => type === 'all' || entry.item.media === type), tileKey);
  const placeOf = (list: readonly DiscoveryItem[], key: string) => Math.max(0, list.findIndex((candidate) => tileKey(candidate) === key));
  const hold = (item: DiscoveryItem) => {
    const key = tileKey(item);
    const after = shown.slice(0, placeOf(shown, key)).map(tileKey);
    setHeld((current) => (current.some((entry) => tileKey(entry.item) === key) ? current : [...current, { item, after }]));
  };
  // A tile still in `items` (its save failed) stays on release, and keeps its focus.
  const release = (item: DiscoveryItem) => {
    const key = tileKey(item);
    setHeld((current) => (current.some((entry) => tileKey(entry.item) === key) ? current.filter((entry) => tileKey(entry.item) !== key) : current));
  };
  // A tile that leaves (answered, added, or released after Seen it) hands
  // focus to the tile now in its place. A held tile is no longer in `items`:
  // focus waits for the render it leaves in.
  const listed = new Set(items.map(tileKey));
  const onFocus = useKeepFocusInList(
    shown.map(tileKey),
    () => [...(gridRef.current?.querySelectorAll<HTMLElement>('article') ?? [])],
    { fallback: fallbackRef, leaving: (key) => !listed.has(key) },
  );
  if (shown.length === 0) return null;
  return (
    <div ref={gridRef} onFocus={onFocus}>
      <CardGrid className="discovery-grid">
        {shown.map((item) => (
          <SuggestionTile
            key={tileKey(item)}
            item={item}
            onDismiss={() => onDismiss(item)}
            onNotSeen={notSeenOf?.(item)}
            onHold={() => hold(item)}
            onRelease={() => release(item)}
          />
        ))}
      </CardGrid>
    </div>
  );
}
