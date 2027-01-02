import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { formatDayMonth } from '@/lib/format-date';
import { epochDayToIso, todayEpochDay } from '@/lib/motion/date-range-math';
import { pressedTooSoon } from '@/lib/pressed-too-soon';
import { questionsToAsk, type Question } from './did-it-happen';
import { TravelStaySuggestion } from './TravelStaySuggestion';
import { OpenName } from './OpenName';
import type { CityIdentity, TravelItinerary, TravelTrip } from './journal-types';
import { travelJournalQuery, type JournalController } from './useTravelJournal';

/** Put off until the page is reloaded. */
const later = new Set<string>();
const FAILED = 'Could not save this record. Please try again.';
const BUTTON = 'aria-disabled:opacity-50 [@media(pointer:coarse)]:min-h-11';

/** Asks the owner, one at a time, whether a planned trip or journey whose date has passed took place. */
export function TravelDidItHappen({ journal, onOpenTrip, onOpenItem, onOpenCity, onOpenCountry }: {
  journal: JournalController;
  onOpenTrip: (id: string) => void;
  onOpenItem: (item: TravelItinerary) => void;
  onOpenCity: (city: CityIdentity) => void;
  onOpenCountry: (code: string) => void;
}) {
  const { session } = useAuth();
  const client = useQueryClient();
  const { toast } = useToast();
  const [failedId, setFailedId] = useState('');
  const [, setPutOff] = useState(0);
  const queue = questionsToAsk(journal.data.trips, journal.data.itinerary, epochDayToIso(todayEpochDay()))
    .filter(question => !later.has(question.row.id));
  const question = queue[0];
  if (!question) return <TravelStaySuggestion journal={journal} onOpenCity={onOpenCity} onOpenCountry={onOpenCountry} />;
  const { row } = question;
  const dates = [...new Set([row.start_date, row.end_date])].filter(Boolean).map(date => formatDayMonth(date, { withYear: true })).join(' – ');

  /** The same draft the editor builds, with only the status changed. */
  function saveStatus({ table, row }: Question, status: TravelTrip['status']) {
    if (table === 'trips') {
      const { title, start_date, end_date, notes, is_public } = row;
      return journal.save('trips', { title, start_date, end_date, notes, status, is_public }, row);
    }
    const { trip_id, kind, title, start_date, end_date, start_time, end_time, time_zone, arrival_time_zone, origin, destination,
      origin_lat, origin_lon, dest_lat, dest_lon, notes, source_key, source_name, is_public } = row;
    return journal.save('itinerary', { trip_id, kind, title, start_date, end_date, start_time, end_time, time_zone, arrival_time_zone, origin, destination,
      origin_lat, origin_lon, dest_lat, dest_lon, notes, source_key, source_name, status, is_public }, row);
  }

  /** The card goes with its last question, so the page it stood on takes the focus. */
  const pageUnder = (pressed: HTMLElement) => (queue.length === 1 ? pressed.closest('section')?.parentElement : null);

  async function answer(asked: Question, status: 'completed' | 'cancelled', pressed: HTMLElement) {
    if (journal.busy || pressedTooSoon()) return;
    const page = pageUnder(pressed);
    setFailedId('');
    try {
      await saveStatus(asked, status);
    } catch {
      setFailedId(asked.row.id);
      // It may have been changed on another device: read it again, or no press here can ever save.
      void journal.refresh();
      return;
    }
    page?.focus({ preventScroll: true });
    // Undo needs the row with its new `updated_at`, which only the cache holds.
    const saved = client.getQueryData(travelJournalQuery(session?.user.id, true).queryKey)?.[asked.table]
      .find((item: TravelTrip | TravelItinerary) => item.id === asked.row.id);
    toast({
      title: `${asked.row.title} ${status === 'completed' ? 'happened' : 'cancelled'}`,
      action: saved && {
        label: 'Undo',
        onClick: () => void saveStatus({ table: asked.table, row: saved } as Question, 'planned')
          .catch(() => {
            toast({ title: FAILED, variant: 'destructive' });
            void journal.refresh();
          }),
      },
    });
  }

  return <section aria-label="Did this happen?" className="space-y-4 rounded-2xl bg-card p-4 shadow-card sm:p-6">
    <div className="space-y-1" aria-live="polite">
      <p className="text-sm text-muted-foreground">Did this happen?</p>
      <OpenName className="block text-base font-bold" onOpen={() => (question.table === 'trips' ? onOpenTrip(question.row.id) : onOpenItem(question.row))}>{row.title}</OpenName>
      <p className="text-xs text-muted-foreground">{dates}</p>
    </div>
    {failedId === row.id && <p role="alert" className="text-sm text-destructive">{FAILED}</p>}
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" className={BUTTON} aria-disabled={journal.busy} onClick={event => void answer(question, 'completed', event.currentTarget)}>Yes</Button>
      <Button size="sm" variant="outline" className={BUTTON} aria-disabled={journal.busy} onClick={event => void answer(question, 'cancelled', event.currentTarget)}>No</Button>
      <Button size="sm" variant="ghost" className={BUTTON} aria-disabled={journal.busy} onClick={event => {
        if (journal.busy || pressedTooSoon()) return;
        pageUnder(event.currentTarget)?.focus({ preventScroll: true });
        later.add(row.id);
        setPutOff(count => count + 1);
      }}>Later</Button>
      {queue.length > 1 && <span className="ml-auto text-xs text-muted-foreground">{queue.length - 1} more</span>}
    </div>
  </section>;
}
