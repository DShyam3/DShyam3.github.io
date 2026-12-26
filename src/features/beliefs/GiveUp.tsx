import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { givenUp, type BeliefRow } from './belief';
import type { SaveBelief } from './OwnedBelief';

/** "I no longer believe this", with room for what changed. It is kept, not deleted. */
export function GiveUp({ belief, onUpdate }: { belief: BeliefRow; onUpdate: SaveBelief }) {
  const noteId = useId();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      await onUpdate(belief.id, { ...givenUp(), change_note: note.trim() || null });
      setOpen(false);
    } catch {
      // The mutation reports the failure, and the note stays here to try again.
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!saving) setOpen(next); }}>
      <DialogTrigger asChild>
        <Button variant="outline" className="min-h-11">I no longer believe this</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif">No longer believed</DialogTitle>
          <DialogDescription>{belief.is_public ? 'Kept, and private again.' : 'Kept with its history.'}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor={noteId}>What changed your mind?</Label>
          <Textarea id={noteId} rows={3} value={note} disabled={saving} onChange={(event) => setNote(event.target.value)} />
        </div>
        <Button className="min-h-11 w-full" disabled={saving} aria-busy={saving} onClick={() => void save()}>
          {saving ? 'Saving…' : 'Save'}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
