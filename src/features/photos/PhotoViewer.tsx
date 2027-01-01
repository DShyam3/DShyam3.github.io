import { useEffect, useRef, useState, type PointerEvent } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, X } from '@/components/ui/icons';
import { Dialog, DialogOverlay, DialogPortal, DialogTitle } from '@/components/ui/dialog';
import { openRecord } from '@/collections/record-address';
import { useWorkspaceInspector } from '@/contexts/WorkspaceInspectorContext';
import { photoDisplayUrl, photoPreviewUrl } from '@/lib/storage';
import { cn } from '@/lib/utils';
import type { PhotoRow } from './photos';
import { neighbours, swipeOf } from './viewing';

const BUTTON = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/20';

/** An opened photo over the whole screen. The address names which one, so moving replaces it. */
export function PhotoViewer({ photo, shown, canEdit, onClose }: {
  photo: PhotoRow;
  /** The photos the page is showing, in its order. */
  shown: PhotoRow[];
  canEdit: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const { previous, next, at, of } = neighbours(shown, photo.id);
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const start = useRef<{ id: number; x: number; y: number } | null>(null);
  // A zoomed page needs one finger to pan it, so swiping stands aside.
  const [zoomed, setZoomed] = useState(() => (window.visualViewport?.scale ?? 1) > 1.01);

  // Turning a phone swaps the details from a drawer to a pop-up, which would then lie over this. Put it back on top.
  const { inspectorSheetOpen } = useWorkspaceInspector();
  const [under, setUnder] = useState(inspectorSheetOpen);
  useEffect(() => setUnder(inspectorSheetOpen), [inspectorSheetOpen]);

  useEffect(() => {
    const view = window.visualViewport;
    const read = () => setZoomed((view?.scale ?? 1) > 1.01);
    view?.addEventListener('resize', read);
    return () => view?.removeEventListener('resize', read);
  }, []);

  const before = previous?.image_url;
  const after = next?.image_url;
  useEffect(() => {
    for (const url of [after, before]) if (url) new Image().src = photoDisplayUrl(url);
  }, [before, after]);

  const move = (to: PhotoRow | undefined) => { if (to) openRecord(navigate, to.id); };

  const dragged = (event: PointerEvent) => {
    const from = start.current;
    return from && from.id === event.pointerId ? { x: event.clientX - from.x, y: event.clientY - from.y } : null;
  };
  const drop = () => { start.current = null; setDrag(null); };

  // One axis at a time, and heavier where there is nothing to reach.
  let offset = { x: 0, y: 0 };
  if (drag) {
    if (Math.abs(drag.x) > Math.abs(drag.y)) offset = { x: (drag.x < 0 ? next : previous) ? drag.x : drag.x / 3, y: 0 };
    else offset = { x: 0, y: Math.max(0, drag.y) };
  }

  return (
    <Dialog key={String(under)} open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogPortal>
        <DialogOverlay className="bg-black/95" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            document.querySelector<HTMLElement>('[data-view-picture]')?.focus({ preventScroll: true });
          }}
          onKeyDown={(event) => {
            if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
            if (event.key === 'ArrowLeft') move(previous);
            if (event.key === 'ArrowRight') move(next);
          }}
          className="fixed inset-0 z-50 flex h-[100dvh] flex-col gap-2 bg-black pb-[max(0.5rem,env(safe-area-inset-bottom))] pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] pt-[max(0.5rem,env(safe-area-inset-top))] text-white duration-200 focus:outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 motion-reduce:animate-none"
        >
          <div className="flex justify-end">
            <DialogPrimitive.Close aria-label="Close full screen" className={BUTTON}>
              <X className="h-5 w-5" aria-hidden="true" />
            </DialogPrimitive.Close>
          </div>

          <div
            className={cn('relative min-h-0 flex-1 select-none', zoomed ? 'touch-auto' : 'touch-pinch-zoom')}
            onPointerDown={(event) => {
              if (event.pointerType === 'mouse' || zoomed) return;
              // A second finger is a pinch, not a swipe.
              if (!event.isPrimary) return drop();
              // The phone's own swipe back starts at the edge.
              if (event.clientX < 24 || event.clientX > window.innerWidth - 24) return;
              start.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              const by = dragged(event);
              if (by) setDrag(by);
            }}
            onPointerUp={(event) => {
              const by = dragged(event);
              if (!by) return;
              drop();
              const asked = swipeOf(by.x, by.y);
              if (asked === 'close') onClose();
              else if (asked) move(asked === 'next' ? next : previous);
            }}
            onPointerCancel={drop}
          >
            <div
              // Keyed, so the next photo starts in the middle rather than sliding back from where the last was let go.
              key={photo.id}
              className={cn('absolute inset-0', !drag && 'transition-transform duration-200 ease-out motion-reduce:transition-none')}
              style={{ transform: `translate3d(${offset.x}px, ${offset.y}px, 0)` }}
            >
              <Picture url={photo.image_url} alt={photo.caption ?? 'Untitled'} canEdit={canEdit} />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="w-11 shrink-0">
              {previous && (
                <button type="button" aria-label="Previous photo" className={BUTTON} onClick={() => move(previous)}>
                  <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                </button>
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-1 text-center">
              <DialogTitle className={cn('line-clamp-2 text-xs font-normal leading-normal tracking-normal', !photo.caption && 'sr-only')}>
                {photo.caption ?? 'Untitled'}
              </DialogTitle>
              <p aria-live="polite" aria-atomic="true" className="text-xs tabular-nums text-white/70">{at + 1} of {of}</p>
            </div>
            <div className="w-11 shrink-0">
              {next && (
                <button type="button" aria-label="Next photo" className={BUTTON} onClick={() => move(next)}>
                  <ChevronRight className="h-5 w-5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  );
}

/** The wall's smaller copy, under the 2048px one until that arrives. Neither is drawn larger than it is. */
function Picture({ url, alt, canEdit }: { url: string; alt: string; canEdit: boolean }) {
  const [src, setSrc] = useState(() => photoDisplayUrl(url));
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);
  const fit = 'absolute inset-0 h-full w-full object-scale-down no-outline';

  if (failed) {
    return (
      <p className="flex h-full items-center justify-center px-4 text-center text-sm">
        Image no longer loads.{canEdit && ' Edit to replace it.'}
      </p>
    );
  }

  return (
    <>
      {!loaded && !previewFailed && (
        <img src={photoPreviewUrl(url)} alt="" draggable={false} className={fit} onError={() => setPreviewFailed(true)} />
      )}
      <img
        src={src}
        alt={alt}
        draggable={false}
        className={fit}
        onLoad={() => setLoaded(true)}
        // A photo stored before display copies, or one that moves, has only its original.
        onError={() => (src === url ? setFailed(true) : setSrc(url))}
      />
    </>
  );
}
