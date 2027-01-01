import { useState } from 'react';
import { History } from '@/components/ui/icons';
import { EntityFormDialog } from '@/collections/components/EntityFormDialog';
import type { CollectionConfig } from '@/collections/types';
import { useCollection } from '@/collections/useCollection';
import { ActionButton } from '@/components/shared/ActionButton';
import { Button } from '@/components/ui/button';
import { Dialog, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { PillCardContent } from '@/components/ui/pill-card';
import { formatDateLong } from '@/lib/format-date';
import { asWritten, type BeliefRow } from './belief';
import { GiveUp } from './GiveUp';
import { lookAgain } from './look-again';

/** Up to three older beliefs to look at again. Nothing at all while none is due, unless it was opened on this visit. */
export function LookAgain({ config }: { config: CollectionConfig<BeliefRow> }) {
  const { all, updateItem } = useCollection(config);
  const [open, setOpen] = useState(false);
  // Its button stays after the last answer, to give the focus back to.
  const [opened, setOpened] = useState(false);
  const [saving, setSaving] = useState(false);
  const due = lookAgain(all);
  if (!due.length && !opened) return null;

  const looked = () => ({ reviewed_at: new Date().toISOString() });
  const stillTrue = async (id: string) => {
    setSaving(true);
    try {
      await updateItem(id, looked());
    } catch {
      // The mutation reports the failure, and the belief stays in the list.
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); setOpened(true); }}>
      <DialogTrigger asChild>
        <ActionButton icon={History} label={due.length ? `Look again (${due.length})` : 'Look again'} />
      </DialogTrigger>
      <PillCardContent>
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">Look again</DialogTitle>
          <DialogDescription>
            {due.length ? 'Do these still hold?' : 'That is all for now.'}
          </DialogDescription>
        </DialogHeader>
        {due.length > 0 && (
          <ul className="space-y-4">
            {due.map((belief) => (
              <li key={belief.id} className="space-y-4 rounded-xl bg-well p-4">
                <p className="whitespace-pre-wrap font-serif text-base leading-relaxed [overflow-wrap:anywhere]">{asWritten(belief)}</p>
                <p className="text-xs text-muted-foreground">
                  {belief.reviewed_at
                    ? `Last looked at ${formatDateLong(belief.reviewed_at)}`
                    : `Added ${formatDateLong(belief.created_at)}`}
                  {belief.is_public && ' · Public'}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button className="min-h-11" disabled={saving} onClick={() => void stillTrue(belief.id)}>Still true</Button>
                  <EntityFormDialog
                    mode="edit"
                    config={config}
                    item={belief}
                    onSubmit={(values) => updateItem(belief.id, { ...values, ...looked() })}
                    trigger={<Button variant="outline" className="min-h-11" disabled={saving}>Change it</Button>}
                  />
                  <GiveUp belief={belief} onUpdate={updateItem} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </PillCardContent>
    </Dialog>
  );
}
