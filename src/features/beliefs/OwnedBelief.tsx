import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Pencil, RotateCcw } from '@/components/ui/icons';
import { EntityFormDialog } from '@/collections/components/EntityFormDialog';
import type { CollectionConfig } from '@/collections/types';
import { CardDetailDialog } from '@/components/cards/CardDetailDialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { certaintyLabel, type BeliefRow } from './belief';
import { BeliefDetail } from './BeliefDetail';
import { BeliefEntry } from './BeliefBook';
import { GiveUp } from './GiveUp';
import { useFocusPageAfter } from './useFocusPageAfter';

export type SaveBelief = (id: string, updates: Partial<BeliefRow>) => Promise<unknown>;

interface OwnedBeliefProps {
  belief: BeliefRow;
  config: CollectionConfig<BeliefRow>;
  onUpdate: SaveBelief;
  onRemove: (id: string) => Promise<unknown>;
}

/** The owner's entry: a press opens it, and everything that changes it is in there. */
export function OwnedBelief({ belief, config, onUpdate, onRemove }: OwnedBeliefProps) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const entry = useRef<HTMLButtonElement>(null);
  const inUse = useRef(false);
  useLayoutEffect(() => { inUse.current = open; }, [open]);
  useFocusPageAfter(inUse);
  const queryClient = useQueryClient();
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const focusEntry = useCallback((event: Event) => {
    event.preventDefault();
    entry.current?.focus();
  }, []);

  const save = async (updates: Partial<BeliefRow>) => {
    setSaving(true);
    // The mutation reports a failure. It may have been saved all the same, so ask: the switch must not
    // say private over a public belief.
    await onUpdate(belief.id, updates).catch(() => queryClient.invalidateQueries({ queryKey: ['beliefs'] }));
    setSaving(false);
  };
  const switchId = `public-${belief.id}`;

  return (
    <li>
      <button
        ref={entry}
        type="button"
        aria-haspopup="dialog"
        className="block w-full text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [@media(hover:hover)_and_(pointer:fine)]:hover:bg-accent"
        onClick={() => setOpen(true)}
      >
        <BeliefEntry belief={belief} shortWhy />
      </button>

      <CardDetailDialog
        open={open}
        onOpenChange={setOpen}
        onCloseAutoFocus={focusEntry}
        title={belief.quote}
        subtitle={belief.author ?? undefined}
        badge={certaintyLabel(belief.certainty)}
        editAction={
          <EntityFormDialog
            mode="edit"
            config={config}
            item={belief}
            onSubmit={(values) => onUpdate(belief.id, values)}
            trigger={
              <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-foreground">
                <Pencil className="h-4 w-4" />
                Edit
              </Button>
            }
          />
        }
        onDelete={() =>
          askDelete({
            title: 'Delete this belief?',
            description: 'Its earlier versions go too.',
            onConfirm: () => onRemove(belief.id).then(() => setOpen(false), () => {}),
          })
        }
      >
        <BeliefDetail belief={belief} />
        {belief.retired_at ? (
          <Button variant="outline" className="min-h-11" disabled={saving} onClick={() => void save({ retired_at: null })}>
            <RotateCcw className="h-4 w-4" />
            I believe this again
          </Button>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <div className="flex min-h-11 items-center gap-3">
              <Switch
                id={switchId}
                checked={belief.is_public}
                disabled={saving}
                aria-describedby={`${switchId}-what`}
                onCheckedChange={(is_public) => void save({ is_public })}
              />
              <div>
                <Label htmlFor={switchId}>Public</Label>
                <p id={`${switchId}-what`} className="text-xs text-muted-foreground">With why and how sure, not dates or history</p>
              </div>
            </div>
            <GiveUp belief={belief} onUpdate={onUpdate} />
          </div>
        )}
      </CardDetailDialog>
      {deleteDialog}
    </li>
  );
}
