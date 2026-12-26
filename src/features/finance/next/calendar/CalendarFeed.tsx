import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { PillCardContent } from '@/components/ui/pill-card';
import { Sheet, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { feedAddress, startFeed, stopFeeds } from '../../calendar-feed-storage';
import { LINK } from '../ui';
import { useCalendarFeed } from './useCalendarFeed';

const NOTE = 'text-sm text-muted-foreground';

/** Puts bills and paydays in Apple or Google Calendar: names and dates, never an amount. */
export function CalendarFeed() {
  const { isAdmin } = useAuth();
  const [open, setOpen] = useState(false);
  if (!isAdmin) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={LINK}>Add to your calendar</button>
      <Sheet open={open} onOpenChange={setOpen}>
        <PillCardContent>
          <SheetHeader>
            <SheetTitle>In your calendar app</SheetTitle>
            <SheetDescription>Bills, paydays and expected payments for the next year. Names and dates only, never an amount.</SheetDescription>
          </SheetHeader>
          <Settings />
        </PillCardContent>
      </Sheet>
    </>
  );
}

function Settings() {
  const { profileId, paths, failed, ready, write, queryKey } = useCalendarFeed();
  const client = useQueryClient();
  const { toast } = useToast();
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const [busy, setBusy] = useState(false);

  const run = async (work: () => Promise<void>, done: string) => {
    setBusy(true);
    try {
      await work();
      toast({ title: done });
    } catch {
      toast({ title: 'Could not confirm the change', description: 'Check what this shows now before trying again.', variant: 'destructive' });
    }
    // A change that failed may still have gone through, or in part.
    await client.invalidateQueries({ queryKey });
    setBusy(false);
  };
  const start = (done: string) => run(() => startFeed(profileId!, write()), done);

  if (failed) return <p role="alert" className={NOTE}>This did not load. Close it and try again.</p>;
  if (!paths) return <p role="status" className={NOTE}>Loading…</p>;
  if (paths.length === 0) {
    return (
      <>
        <p className={NOTE}>This makes a private link for your calendar app. Anyone who has the link can read the names and dates, so keep it to yourself. A repeat you have not saved as a bill is left out unless it is a well-known company.</p>
        <Button disabled={busy || !ready} onClick={() => void start('Calendar link made')}>{busy ? 'Making the link' : 'Make the link'}</Button>
        {!ready && <p className={NOTE}>Some of Finance has not loaded, so the link would miss things. Try again in a moment.</p>}
      </>
    );
  }

  const address = feedAddress(paths[0]!);
  const webcal = address.replace(/^https?:/, 'webcal:');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      toast({ title: 'Link copied' });
    } catch {
      toast({ title: 'Could not copy the link', variant: 'destructive' });
    }
  };
  return (
    <>
      <div className="flex flex-col gap-2">
        <Button asChild><a href={webcal}>Add to Apple Calendar</a></Button>
        <Button asChild variant="outline">
          <a href={`https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcal)}`} target="_blank" rel="noopener noreferrer">Add to Google Calendar</a>
        </Button>
        <Button variant="outline" onClick={() => void copy()}>Copy the link</Button>
      </div>
      <p className={NOTE}>Google Calendar has to be added on a computer, and can take a day to show a change. The calendar is brought up to date whenever you open Finance here.</p>
      {paths.length > 1 && <p role="alert" className="text-sm text-destructive">An older link still works. Replace the link to stop it.</p>}
      <div className="flex flex-wrap gap-2 border-t border-border pt-4">
        <Button variant="ghost" disabled={busy || !ready} onClick={() => askDelete({
          title: 'Replace the link?',
          description: 'The old link stops working within a few minutes. Add the new one to each calendar app.',
          confirmLabel: 'Replace',
          onConfirm: () => start('Calendar link replaced'),
        })}>Replace the link</Button>
        <Button variant="ghost" disabled={busy} className="text-destructive" onClick={() => askDelete({
          title: 'Stop the link?',
          description: 'Your calendar apps stop getting changes. Remove the calendar there too, as they may keep what they have.',
          confirmLabel: 'Stop',
          onConfirm: () => run(() => stopFeeds(profileId!), 'Calendar link stopped'),
        })}>Stop the link</Button>
      </div>
      {deleteDialog}
    </>
  );
}
