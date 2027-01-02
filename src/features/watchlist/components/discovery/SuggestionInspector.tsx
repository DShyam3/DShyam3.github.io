import { useEffect, useId, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useWorkspaceInspector } from '@/contexts/WorkspaceInspectorContext';
import type { DiscoveryItem } from '@/features/watchlist/discovery';
import { previewSlug, useTitleInAddress } from '@/features/watchlist/useTitleInAddress';
import type { WatchedWhen } from '@/features/watchlist/watched-when';
import { SuggestionActions, metaLine, type useAddSuggestion } from '@/features/watchlist/components/discovery/SuggestionActions';
import { TmdbPreviewBody } from '@/features/watchlist/components/franchise/EntryPreviewDialog';

/** Mounted only while a suggestion tile is open so closed tiles don't subscribe to the inspector context. */
export function SuggestionInspector({
  item,
  title,
  poster,
  actions,
  logged,
  onClose,
  onPosterError,
  onDismiss,
  onSeen,
  onNotSeen,
}: {
  item: DiscoveryItem;
  title: string;
  poster: string | null;
  actions: ReturnType<typeof useAddSuggestion>;
  logged: boolean;
  onClose: () => void;
  onPosterError: () => void;
  onDismiss: () => void;
  onSeen: (when: WatchedWhen) => void;
  onNotSeen?: () => void;
}) {
  const instanceId = useId();
  const { isAdmin } = useAuth();
  const { claimDockedDetail, updateDockedDetail, releaseDockedDetail } = useWorkspaceInspector();
  useTitleInAddress(previewSlug(item.media, item.id), instanceId, true, onClose);
  const claimedRef = useRef(false);
  const isTVShow = item.media === 'tv';

  useEffect(() => {
    const dock = claimedRef.current ? updateDockedDetail : claimDockedDetail;
    claimedRef.current = true;
    const reason =
      item.kind === 'recommendation'
        ? { text: isAdmin && item.detailReason ? item.detailReason : item.reason, emphasize: false }
        : item.kind === 'upcoming' && item.shortReason
          ? { text: item.reason, emphasize: true }
          : null;
    dock(instanceId, {
      id: `discover-${item.media}-${item.id}-${instanceId}`,
      eyebrow: isTVShow ? 'TV Series Inspector' : 'Movie Inspector',
      title,
      onClose,
      onReplaced: onClose,
      node: (
        <TmdbPreviewBody
          title={title}
          mediaType={item.media}
          tmdbId={item.id}
          poster={actions.detail?.poster || poster}
          metaText={metaLine(item)}
          detail={actions.detail}
          fallbackOverview={item.overview}
          loading={actions.pending}
          reason={reason}
          errorMessage={actions.error || null}
          onPosterError={onPosterError}
          actions={
            !logged ? (
              <SuggestionActions
                item={item}
                onDismiss={onDismiss}
                onSeen={onSeen}
                onNotSeen={onNotSeen}
                actions={actions}
                layout="row"
              />
            ) : null
          }
        />
      ),
    });
  }, [
    instanceId,
    isAdmin,
    item,
    isTVShow,
    title,
    poster,
    actions,
    logged,
    onClose,
    onPosterError,
    onDismiss,
    onSeen,
    onNotSeen,
    claimDockedDetail,
    updateDockedDetail,
  ]);

  useEffect(() => {
    return () => {
      claimedRef.current = false;
      releaseDockedDetail(instanceId);
    };
  }, [instanceId, releaseDockedDetail]);

  return null;
}
