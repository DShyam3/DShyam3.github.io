import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Link } from 'react-router-dom';
import {
  useWorkspaceInspector,
  type DockedInspectorDetail,
  type InspectorMetadataRow,
  type WorkspaceInspectorTarget,
} from '@/contexts/WorkspaceInspectorContext';
import { DialogOverlay } from '@/components/ui/dialog';
import {
  Drawer,
  DrawerContent,
  DrawerTitle,
} from '@/components/ui/drawer';
import { SFArrowUpRight, SFXmark } from '@/components/ui/sf-symbols';
import { cn } from '@/lib/utils';
import { useReturnFocus } from './useReturnFocus';

function getRowToneClass(tone?: InspectorMetadataRow['tone']): string {
  switch (tone) {
    case 'accent':
      return 'text-primary';
    case 'amber':
      return 'text-[hsl(var(--peach))]';
    case 'sky':
      return 'text-[hsl(var(--sky))]';
    default:
      return 'text-foreground';
  }
}

function DockedDetailHeader({
  eyebrow,
  onClose,
}: {
  eyebrow: string;
  onClose: () => void;
}) {
  return (
    <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/50 bg-popover/95 px-4 py-3 backdrop-blur-md">
      <p className="readout-label truncate text-primary">
        {eyebrow}
      </p>
      <button
        type="button"
        data-vaul-no-drag=""
        onClick={onClose}
        aria-label="Clear selection"
        className="t-press inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border/60 bg-background/60 text-muted-foreground transition-colors hover:text-foreground"
      >
        <SFXmark className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

function DockedDetailBody({ detail }: { detail: DockedInspectorDetail }) {
  return (
    /* The panel no longer scrolls sideways, so a long URL or word in a
       record has to wrap rather than run off under the edge. break-word,
       not anywhere: it is inherited, and anywhere would lower the
       min-content of every flex item below, splitting short pills such as
       an episode's "Not released" mid-word. */
    /* Keyed by record: one dialog moving to another title must not carry
       over state from the last one held inside the node. */
    <div key={detail.id} className="space-y-4 break-words">{detail.node}</div>
  );
}

interface InspectorBodyProps {
  target: WorkspaceInspectorTarget;
  onNavigate?: () => void;
  onClose?: () => void;
}

function InspectorBody({ target, onNavigate, onClose }: InspectorBodyProps) {
  const hasActions = Boolean(target.primaryAction?.to || target.secondaryAction?.to);
  return (
    <>
      <div className="space-y-4">
        <div className="space-y-2 border-b border-border/50 pb-3">
          <div className="flex items-start justify-between gap-2">
            <p className="readout-label text-primary">
              {target.eyebrow}
            </p>
            {onClose ? (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close inspector"
                className="t-press -mt-1 -mr-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border/60 bg-background/60 text-muted-foreground hover:text-foreground transition-colors"
              >
                <SFXmark className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>
          <h2 className="font-semibold text-base text-foreground leading-snug">
            {target.title}
          </h2>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {target.summary}
          </p>
        </div>

        {target.rows.length > 0 ? (
          <div className="space-y-2">
            <p className="readout-label">
              Readout
            </p>
            <dl className="divide-y divide-border/40 rounded-xl border border-border/50 bg-background/45 px-3 py-1">
              {target.rows.map((row) => (
                <div
                  key={row.label}
                  className="flex items-baseline justify-between gap-3 py-2 text-xs"
                >
                  <dt className="text-muted-foreground shrink-0">{row.label}</dt>
                  <dd
                    className={cn(
                      'tabular-nums text-right font-medium truncate',
                      getRowToneClass(row.tone),
                    )}
                  >
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        ) : null}
      </div>

      {hasActions ? (
        <div className="mt-4 pt-3 border-t border-border/50">
          <div className="grid grid-cols-2 gap-2">
            {target.primaryAction?.to ? (
              <Link
                to={target.primaryAction.to}
                onClick={onNavigate}
                className={cn(
                  't-press inline-flex items-center justify-center gap-2 rounded-xl border border-primary/40 bg-primary/15 px-3 py-2 text-xs font-medium text-foreground hover:bg-primary/25 transition-colors text-center',
                  !target.secondaryAction?.to && 'col-span-2',
                )}
              >
                <span className="truncate">{target.primaryAction.label}</span>
                <SFArrowUpRight className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
              </Link>
            ) : null}
            {target.secondaryAction?.to ? (
              <Link
                to={target.secondaryAction.to}
                onClick={onNavigate}
                className={cn(
                  't-press inline-flex items-center justify-center gap-2 rounded-xl border border-border/60 bg-background/60 px-3 py-2 text-xs text-muted-foreground hover:text-foreground hover:border-border transition-colors text-center',
                  !target.primaryAction?.to && 'col-span-2',
                )}
              >
                <span className="truncate">{target.secondaryAction.label}</span>
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}

export function WorkspaceInspector() {
  const {
    target,
    resetTarget,
    dockedDetail,
    dismissDockedDetail,
    inspectorSheetOpen,
    selectionOpener,
    commandOpen,
  } = useWorkspaceInspector();

  const hasSelection = Boolean(target) || Boolean(dockedDetail);
  const dialogOpen = hasSelection && !inspectorSheetOpen;
  const returnFocus = useReturnFocus();

  const handleClose = () => {
    if (dockedDetail) {
      dismissDockedDetail();
    } else {
      resetTarget();
    }
  };

  // Both scrollers below pin `overflow-x-hidden`. `overflow-y-auto` alone
  // turns the x axis to auto as well, so a single stray pixel let a phone drag
  // every card's detail sideways.
  return (
    <>
      {/* Tablet & desktop: centered pop-up card that hugs its content height
          (no 3rd column reflow, no dead vertical space on compact records).
          A detail with `stableSize` is pinned to the top instead, so it grows
          only downward. It closes at once, as the shared dialogs do: a fade
          out left focus on a live control that Enter could press. */}
      <DialogPrimitive.Root
        open={dialogOpen}
        onOpenChange={(open) => {
          if (!open && !commandOpen) handleClose();
        }}
      >
        <DialogPrimitive.Portal>
          <DialogOverlay className="bg-background/75" />
          <DialogPrimitive.Content
            aria-describedby={undefined}
            onOpenAutoFocus={() => returnFocus.remember(selectionOpener)}
            onCloseAutoFocus={returnFocus.restore}
            onEscapeKeyDown={(event) => {
              if (commandOpen) event.preventDefault();
            }}
            className={cn(
              'fixed left-1/2 z-50 flex max-h-[88dvh] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 flex-col overflow-hidden rounded-2xl border border-border/75 bg-popover shadow-2xl duration-150 focus:outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95',
              dockedDetail?.stableSize ? 'top-[6dvh] h-[88dvh] origin-top' : 'top-1/2 -translate-y-1/2',
            )}
          >
            <DialogPrimitive.Title className="sr-only">
              {dockedDetail?.title ?? target?.title ?? 'Inspector'}
            </DialogPrimitive.Title>
            {dockedDetail ? (
              <DockedDetailHeader eyebrow={dockedDetail.eyebrow} onClose={dismissDockedDetail} />
            ) : null}
            <div className="app-scroll card-scroll flex min-h-0 flex-1 flex-col justify-between overflow-y-auto overflow-x-hidden p-4">
              {dockedDetail ? (
                <DockedDetailBody detail={dockedDetail} />
              ) : target ? (
                <InspectorBody target={target} onNavigate={resetTarget} onClose={resetTarget} />
              ) : null}
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>

      {/* Phones (< 768px): swipeable Vaul bottom drawer. Kept mounted across
          open -> close so Vaul's usePositionFixed restores document.body
          scroll cleanly on iOS Safari. */}
      <Drawer
        open={inspectorSheetOpen}
        autoFocus
        onOpenChange={(open) => {
          if (!open) handleClose();
        }}
      >
        <DrawerContent
          aria-describedby={undefined}
          overlayClassName="bg-background/75"
          onOpenAutoFocus={() => returnFocus.remember(selectionOpener)}
          onCloseAutoFocus={returnFocus.restore}
          className={cn(
            'inset-x-2 bottom-0 z-50 mx-auto max-w-lg rounded-t-2xl border border-border/75 bg-popover/95 shadow-2xl focus:outline-none sm:inset-x-4',
            dockedDetail?.stableSize ? 'h-[86dvh]' : 'max-h-[86dvh]',
          )}
        >
          <DrawerTitle className="sr-only">
            {dockedDetail?.title ?? target?.title ?? 'Inspector'}
          </DrawerTitle>
          {dockedDetail ? (
            <DockedDetailHeader eyebrow={dockedDetail.eyebrow} onClose={dismissDockedDetail} />
          ) : null}
          <div className="app-scroll card-scroll flex min-h-0 flex-1 flex-col justify-between overflow-y-auto overflow-x-hidden p-4">
            {dockedDetail ? (
              <DockedDetailBody detail={dockedDetail} />
            ) : target ? (
              <InspectorBody target={target} onNavigate={resetTarget} onClose={resetTarget} />
            ) : null}
          </div>
        </DrawerContent>
      </Drawer>
    </>
  );
}
