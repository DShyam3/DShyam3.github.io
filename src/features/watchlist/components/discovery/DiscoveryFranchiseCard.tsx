import { useState } from 'react';
import type { OrderEntryView } from '@/features/watchlist/franchise';
import type { DiscoveryFranchiseGroup } from '@/features/watchlist/useDiscoveryFranchises';
import type { WatchedWhen } from '@/features/watchlist/watched-when';
import { EntryList } from '@/features/watchlist/components/franchise/EntryList';
import { FranchiseCard } from '@/features/watchlist/components/franchise/FranchiseCard';

export function DiscoveryFranchiseCard({
  group,
  onOpen,
  onAddToLibrary,
  onSeenIt,
  onNotSeen,
  notSeen,
  onDismiss,
  onToggleStopped,
  isAdding,
}: {
  group: DiscoveryFranchiseGroup;
  onOpen: (entry: OrderEntryView) => void;
  onAddToLibrary?: (entry: OrderEntryView) => void;
  onSeenIt?: (entry: OrderEntryView, when: WatchedWhen) => void;
  onNotSeen?: (entry: OrderEntryView) => void;
  notSeen?: ReadonlySet<string>;
  onDismiss: (entry: OrderEntryView) => void;
  onToggleStopped?: (entry: OrderEntryView) => void;
  isAdding: (key: string) => boolean;
}) {
  const [open, setOpen] = useState(false);
  const { view } = group;
  return (
    <FranchiseCard
      name={group.name}
      summary={[
        `${view.watched} of ${view.total} watched`,
        group.missingCount > 0 ? `${group.missingCount} not in library` : null,
        group.hasGap ? 'Gap in series' : null,
      ].filter(Boolean).join(' · ')}
      nextUp={view.nextUp?.title}
      strip={view.entries.map((e) => ({
        key: e.key,
        poster: e.poster,
        mediaType: e.mediaType,
        watched: e.state === 'watched',
      }))}
      open={open}
      onToggle={() => setOpen((v) => !v)}
    >
      <EntryList
        view={view}
        onOpen={onOpen}
        onAddToLibrary={onAddToLibrary}
        onSeenIt={onSeenIt}
        onNotSeen={onNotSeen}
        notSeen={notSeen}
        onDismiss={onDismiss}
        onToggleStopped={onToggleStopped}
        isAdding={isAdding}
      />
    </FranchiseCard>
  );
}
