import { useEffect, useId, useMemo, useRef } from 'react';
import { useWorkspaceInspector } from '@/contexts/WorkspaceInspectorContext';
import type { OrderEntryView, OrderView } from '@/features/watchlist/franchise';
import { tmdbIdsOf } from '@/features/watchlist/title-ref';
import type { WatchlistItem } from '@/features/watchlist/watchlist-types';
import type { FranchiseRatingInput } from '@/features/watchlist/rating-heatmap';
import { FranchiseRatingHeatmap } from '../RatingHeatmap';

export interface FranchiseRatingsTarget {
  key: string;
  name: string;
  kindLabel: string;
  view: OrderView;
}

/**
 * Docks a franchise's rating heatmap and Top 3 / Bottom 3 into the workspace
 * inspector (third column on desktop, bottom drawer on smaller screens).
 */
export function FranchiseRatingsInspector({
  target,
  watchlist,
  onClose,
  onOpenEntry,
}: {
  target: FranchiseRatingsTarget | null;
  watchlist: readonly WatchlistItem[];
  onClose: () => void;
  onOpenEntry: (entry: OrderEntryView) => void;
}) {
  const { claimDockedDetail, updateDockedDetail, releaseDockedDetail } = useWorkspaceInspector();
  const instanceId = useId();
  const wasOpenRef = useRef(false);

  const ratingEntries = useMemo((): FranchiseRatingInput[] => {
    if (!target) return [];
    const byKey = new Map<string, WatchlistItem>();
    for (const item of watchlist) {
      const media = item.category === 'Movies' ? 'movie' : 'tv';
      for (const id of tmdbIdsOf(item)) byKey.set(`${media}:${id}`, item);
    }
    return target.view.entries.map((entry, idx) => {
      const lib = byKey.get(entry.key);
      return {
        key: entry.key,
        index: idx + 1,
        title: entry.title,
        year: entry.releaseDate?.slice(0, 4) ?? null,
        watched: entry.state === 'watched',
        imdb_rating: lib?.imdb_rating ?? null,
        rt_score: lib?.rt_score ?? null,
        metascore: lib?.metascore ?? null,
        tmdb_rating: lib?.tmdb_rating ?? null,
        personal_rating: lib?.personal_rating ?? null,
      };
    });
  }, [target, watchlist]);

  const entryByKey = useMemo(
    () => new Map((target?.view.entries ?? []).map((entry) => [entry.key, entry])),
    [target],
  );

  useEffect(() => {
    if (!target) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        releaseDockedDetail(instanceId);
      }
      return;
    }
    const dock = wasOpenRef.current ? updateDockedDetail : claimDockedDetail;
    wasOpenRef.current = true;
    dock(instanceId, {
      id: `franchise-ratings-${target.key}-${instanceId}`,
      eyebrow: `${target.kindLabel} Ratings`,
      title: target.name,
      onClose,
      onReplaced: onClose,
      node: (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>{target.kindLabel}</span>
            <span className="font-mono tabular-nums">
              {target.view.watched} of {target.view.total} watched
            </span>
          </div>
          <FranchiseRatingHeatmap
            entries={ratingEntries}
            onOpenEntry={(key) => {
              const entry = entryByKey.get(key);
              if (entry) onOpenEntry(entry);
            }}
          />
        </div>
      ),
    });
  }, [target, ratingEntries, entryByKey, instanceId, claimDockedDetail, updateDockedDetail, releaseDockedDetail, onClose, onOpenEntry]);

  useEffect(() => {
    return () => {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        releaseDockedDetail(instanceId);
      }
    };
  }, [instanceId, releaseDockedDetail]);

  return null;
}
