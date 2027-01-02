import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { formatDayMonth } from '@/lib/format-date';
import { pressedTooSoon } from '@/lib/pressed-too-soon';
import { staysFromFlights, type StaySuggestion } from './flight-stays';
import { countryName } from './journal-flights';
import type { CityIdentity } from './journal-types';
import { OpenName } from './OpenName';
import { useAirportCoords } from './travel-routes';
import { travelJournalQuery, useTravelImportDeclined, type JournalController } from './useTravelJournal';
import { visitedCitiesQuery } from './useVisitedCities';

/** Put off until the page is reloaded. */
const later = new Set<string>();
const FAILED = 'Could not save this record. Please try again.';
const BUTTON = 'aria-disabled:opacity-50 [@media(pointer:coarse)]:min-h-11';

/** Asks the owner, one at a time, whether a night between two flights was a visit. */
export function TravelStaySuggestion({ journal, onOpenCity, onOpenCountry }: {
  journal: JournalController;
  onOpenCity: (city: CityIdentity) => void;
  onOpenCountry: (code: string) => void;
}) {
  const { session } = useAuth();
  const client = useQueryClient();
  const { toast } = useToast();
  const [failedKey, setFailedKey] = useState('');
  const [declining, setDeclining] = useState(false);
  const [, setPutOff] = useState(0);
  const enabled = journal.data.itinerary.filter(row => row.kind === 'flight' && row.status === 'completed').length >= 2;
  const airports = useAirportCoords(enabled);
  const { data: cities } = useQuery({ ...visitedCitiesQuery, enabled });
  const declined = useTravelImportDeclined(enabled);
  if (!enabled || !airports || !cities || !declined.keys || declined.failed) return null;
  const queue = staysFromFlights({ itinerary: journal.data.itinerary, visits: journal.data.visits, cities, airports, declined: declined.keys })
    .filter(stay => !later.has(stay.key));
  const stay = queue[0];
  if (!stay) return null;
  const busy = journal.busy || declining;

  /** The card goes with its last question, so the page it stood on takes the focus. */
  const pageUnder = (pressed: HTMLElement) => (queue.length === 1 ? pressed.closest('section')?.parentElement : null);
  const undoFailed = () => {
    toast({ title: FAILED, variant: 'destructive' });
    void journal.refresh();
  };
  const reread = () => client.invalidateQueries({ queryKey: ['travel-import-declined'] });

  async function confirm({ key, trip_id, country_code, city_key, city_name, start_date, end_date }: StaySuggestion & { city_key: string }, pressed: HTMLElement) {
    if (busy || pressedTooSoon()) return;
    const page = pageUnder(pressed);
    setFailedKey('');
    let id: string;
    try {
      id = await journal.save('visits', { trip_id, country_code, city_key, city_name, start_date, end_date, status: 'confirmed', notes: '', is_public: false });
    } catch {
      setFailedKey(key);
      void journal.refresh();
      return;
    }
    page?.focus({ preventScroll: true });
    // Removal needs the row's `updated_at`, which only the cache holds.
    const saved = client.getQueryData(travelJournalQuery(session?.user.id, true).queryKey)?.visits.find(visit => visit.id === id);
    toast({
      title: `${city_name} added as a visit`,
      action: saved && { label: 'Undo', onClick: () => void journal.remove('visits', saved).catch(undoFailed) },
    });
  }

  async function decline({ key, city_name }: StaySuggestion, pressed: HTMLElement) {
    const owner_id = session?.user.id;
    if (!owner_id || busy || pressedTooSoon()) return;
    const page = pageUnder(pressed);
    setFailedKey('');
    setDeclining(true);
    const { error } = await supabase.from('travel_import_declined').insert({ owner_id, source_key: key });
    // It may already be there from another device: read the list again either way.
    await reread();
    setDeclining(false);
    if (error) {
      setFailedKey(key);
      return;
    }
    page?.focus({ preventScroll: true });
    toast({
      title: `${city_name} will not be suggested for these dates`,
      action: {
        label: 'Undo',
        onClick: () => void supabase.from('travel_import_declined').delete().eq('owner_id', owner_id).eq('source_key', key)
          .then(result => (result.error ? undoFailed() : void reread())),
      },
    });
  }

  const { city_key, city_name, country_code } = stay;
  return <section aria-label="Did you stay here?" className="space-y-4 rounded-2xl bg-card p-4 shadow-card sm:p-6">
    <div className="space-y-1 break-words" aria-live="polite">
      <p className="text-sm text-muted-foreground">Did you stay here?</p>
      <p className="text-base font-bold">{city_key ? <OpenName onOpen={() => onOpenCity({ city_key, city_name, country_code })}>{city_name}</OpenName> : city_name}, <OpenName onOpen={() => onOpenCountry(country_code)}>{countryName(country_code)}</OpenName></p>
      <p className="text-xs text-muted-foreground">
        {formatDayMonth(stay.start_date, { withYear: true })} – {formatDayMonth(stay.end_date, { withYear: true })} · {stay.nights} {stay.nights === 1 ? 'night' : 'nights'}
      </p>
      <p className="text-xs text-muted-foreground">From your flights.</p>
    </div>
    {failedKey === stay.key && <p role="alert" className="text-sm text-destructive">{FAILED}</p>}
    <div className="flex flex-wrap items-center gap-2">
      {city_key
        ? <Button size="sm" className={BUTTON} aria-disabled={busy} onClick={event => void confirm({ ...stay, city_key }, event.currentTarget)}>Yes</Button>
        : <Button size="sm" className={`${BUTTON} h-auto min-h-9 max-w-full whitespace-normal break-words`} onClick={() => onOpenCountry(country_code)}>Add {city_name} to your map</Button>}
      <Button size="sm" variant="outline" className={BUTTON} aria-disabled={busy} onClick={event => void decline(stay, event.currentTarget)}>No</Button>
      <Button size="sm" variant="ghost" className={BUTTON} aria-disabled={busy} onClick={event => {
        if (busy || pressedTooSoon()) return;
        pageUnder(event.currentTarget)?.focus({ preventScroll: true });
        later.add(stay.key);
        setPutOff(count => count + 1);
      }}>Later</Button>
      {queue.length > 1 && <span className="ml-auto text-xs text-muted-foreground">{queue.length - 1} more</span>}
    </div>
  </section>;
}
