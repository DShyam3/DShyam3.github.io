import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { ABOUT_READ } from '@/hooks/useSiteContent';
import { supabaseTableQuery } from '@/hooks/useSupabaseTable';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { flushPublicQueryPersistence } from '@/lib/query-cache-persistence';
import { differs, useAskToDiscard } from '@/hooks/useAskToDiscard';
import { useSaveOnce } from './useSaveOnce';

interface AboutTextDialogProps {
  onClose: () => void;
  /** The `site_content` key of each paragraph. */
  keys: string[];
  /** Each paragraph as just read from the database. */
  saved: string[];
}

/** Edits the two About paragraphs. Mounted when opened, and saves only a paragraph that changed. */
export function AboutTextDialog({ onClose, keys, saved }: AboutTextDialogProps) {
  const [paragraphs, setParagraphs] = useState(saved);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const write = useMutation({
    mutationFn: async () => {
      const updated_at = new Date().toISOString();
      const changed = paragraphs
        .map((text, i) => ({ key: keys[i], section: 'about', content: text.trim(), updated_at }))
        .filter((row, i) => row.content !== saved[i].trim());
      if (changed.length === 0) return;
      const { error } = await supabase.from('site_content').upsert(changed, { onConflict: 'key' });
      if (error) throw error;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: supabaseTableQuery('site_content', ABOUT_READ).queryKey });
      // Or a reload right now would show the old words as fresh.
      await flushPublicQueryPersistence(queryClient);
    },
    onError: (error) => {
      console.error('[About] could not save the text:', error);
      toast({ title: 'Could not save your text', description: 'It is still here. Please try again.', variant: 'destructive' });
    },
  });
  const [saving, save] = useSaveOnce(true, async () => {
    await write.mutateAsync();
    onClose();
  });

  const [requestClose, discardDialog] = useAskToDiscard(saving, differs(paragraphs, saved), onClose);

  return (
    <>
    <Dialog open onOpenChange={(open) => { if (!open) requestClose(); }}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Edit About text</DialogTitle>
          <DialogDescription>Everyone who visits the site can read this.</DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="space-y-4 py-4">
          {['First paragraph, also on the Overview', 'Second paragraph'].map((label, i) => (
            <label key={label} className="block space-y-2 text-sm font-medium">
              <span>{label}</span>
              <Textarea
                value={paragraphs[i]}
                onChange={(e) => setParagraphs((old) => old.map((text, n) => (n === i ? e.target.value : text)))}
                className="min-h-[120px] font-normal"
                required
              />
            </label>
          ))}
          <DialogFooter>
            <Button type="submit" className="w-full rounded-lg" disabled={saving || paragraphs.some((text) => !text.trim())}>
              {saving ? 'Saving…' : 'Save Changes'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    {discardDialog}
    </>
  );
}
