import { useCallback, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ChevronRight, MapPin, Plus, Search, Trash2 } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatDayMonth } from '@/lib/format-date';
import { useChoice, useShown } from '@/hooks/useChoice';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { TravelDidItHappen } from './TravelDidItHappen';
import { DaysAway } from './DaysAway';
import { TravelJournalEditor, type JournalEdit } from './TravelJournalEditor';
import { ItineraryLog, ItineraryRows } from './TravelItineraryList';
import type { CityIdentity, TravelItinerary, TravelTrip } from './journal-types';
import { compareItineraryStart } from './journal-summary';
import type { JournalController } from './useTravelJournal';
import { useTravelPhoto } from './journal-media';
import { TripHero } from './TripHero';
import { OpenName } from './OpenName';
import { countryName } from './journal-flights';
import { tripHeroLine, tripHeroPhoto } from './trip-hero';
import { leadTrip } from './lead-trip';
import { toISODate } from '@/lib/finance/dates';
import './TravelJournalWorkspace.css';

// A list this short is read at a glance: no search box, and nothing held back.
const HANDFUL = 5;

interface Props {
  owner: string | null;
  journal: JournalController;
  isAdmin: boolean;
  cities?: CityIdentity[];
  onSelectCity?: (city: CityIdentity) => void;
  /** The item whose detail is open in the inspector. */
  selectedItemId: string | null;
  onSelectItem: (item: TravelItinerary) => void;
  onOpenCountry: (code: string) => void;
}

function dateRange({ start_date, end_date }: Pick<TravelTrip, 'start_date' | 'end_date'>) {
  const start = formatDayMonth(start_date, { withYear: true }) || 'Dates not recorded';
  return end_date ? `${start} – ${formatDayMonth(end_date, { withYear: true })}` : start;
}

export function TravelJournalWorkspace({ owner, journal, isAdmin, cities = [], onSelectCity, selectedItemId, onSelectItem, onOpenCountry }: Props) {
  const [query, setQuery] = useState('');
  const [logOpen, setLogOpen] = useState<boolean | null>(null);
  const heading = useRef<HTMLHeadingElement | null>(null);
  const refocus = useRef(false);
  // A picture that fails swaps one heading for the other, and focus must go with it.
  const headingRef = useCallback((node: HTMLHeadingElement | null) => {
    if (!node && heading.current && document.activeElement === heading.current) refocus.current = true;
    heading.current = node;
    if (node && refocus.current) {
      refocus.current = false;
      node.focus();
    }
  }, []);
  const [shown, setShown] = useShown('shown', HANDFUL);
  const [edit, setEdit] = useState<JournalEdit | null>(null);
  const [error, setError] = useState('');
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const { trips, visits, memories, itinerary } = journal.data;
  const [selectedId, setSelectedId] = useChoice<string>('trip', trips.map(item => item.id), '');
  const trip = trips.find(item => item.id === selectedId);
  const photoPath = trip ? tripHeroPhoto(memories, trip.id) : null;
  const photo = useTravelPhoto(photoPath);
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  const hero = Boolean(photoPath && photoPath !== failedPhoto && (photo.loading || photo.url));
  const availableCities = useMemo(() => [...new Map([...cities, ...visits, ...memories].map(city => [city.city_key, { country_code: city.country_code, city_key: city.city_key, city_name: city.city_name }])).values()], [cities, visits, memories]);
  const searchable = trips.length > HANDFUL || itinerary.filter(item => !item.trip_id).length > HANDFUL;
  const needle = searchable ? query.trim().toLocaleLowerCase() : '';
  const matches = (...values: (string | null)[]) => values.some(value => value?.toLocaleLowerCase().includes(needle));
  const related = new Set<string>();
  if (needle) {
    for (const visit of visits) if (visit.trip_id && matches(visit.city_name, visit.notes)) related.add(visit.trip_id);
    for (const memory of memories) if (memory.trip_id && matches(memory.city_name, memory.title, memory.body, memory.category)) related.add(memory.trip_id);
    for (const item of itinerary) if (item.trip_id && matches(item.title, item.origin, item.destination, item.notes)) related.add(item.trip_id);
  }
  const filtered = trips.filter(item => !needle || related.has(item.id) || matches(item.title, item.notes))
    .sort((a, b) => (b.start_date ?? '').localeCompare(a.start_date ?? '') || a.title.localeCompare(b.title));
  const lead = needle ? null : leadTrip(trips, toISODate(new Date()));
  const rest = filtered.filter(item => item.id !== lead?.trip.id);
  const rows = needle ? rest : rest.slice(0, shown);
  const openTrip = (id: string) => {
    setSelectedId(id);
    requestAnimationFrame(() => heading.current?.focus());
  };
  const visibility = (item: TravelTrip) => isAdmin ? (item.is_public ? ' · Published' : ' · Private') : '';
  const tripVisits = visits.filter(visit => visit.trip_id === trip?.id).sort((a, b) => (a.start_date ?? '9999').localeCompare(b.start_date ?? '9999'));
  const tripItems = itinerary.filter(item => item.trip_id === trip?.id).sort(compareItineraryStart);
  const unassigned = itinerary.filter(item => !item.trip_id && (!needle || matches(item.title, item.origin, item.destination))).sort(compareItineraryStart);

  function removeTrip(item: TravelTrip) {
    askDelete({ name: item.title, returnFocusTo: () => heading.current, description: 'Removing this trip deletes its packing list. Detach its saved places, visits, memories and itinerary items first.', onConfirm: async () => { try { await journal.remove('trips', item); setSelectedId(''); } catch { setError('Could not remove this trip. Check for linked records, then try again.'); } } });
  }

  const back = trip && <Button size="sm" variant={hero ? 'secondary' : 'ghost'} className="min-h-11" onClick={() => {
        setSelectedId('');
        requestAnimationFrame(() => (document.getElementById(`trip-${trip.id}`) ?? heading.current)?.focus());
      }}><ArrowLeft aria-hidden="true" />All trips</Button>;
  const editTrip = trip && isAdmin && <Button size="sm" variant="outline" className="min-h-11" disabled={journal.busy} onClick={() => setEdit({ table: 'trips', row: trip })}>Edit trip</Button>;

  const hasResults = filtered.length > 0 || unassigned.length > 0;

  return <section tabIndex={-1} className="min-w-0 space-y-4 outline-none [overflow-wrap:anywhere] lg:space-y-6" aria-label="Travel trips and itineraries">
    {hero && trip && <TripHero src={photo.url} line={tripHeroLine(trip, visits)} back={back} action={editTrip} onError={() => setFailedPhoto(photoPath)}
      title={<h2 ref={headingRef} data-travel-heading tabIndex={-1} className="line-clamp-3 max-w-full text-2xl font-bold">{trip.title}</h2>} />}
    {isAdmin && !journal.error && <TravelDidItHappen journal={journal} onOpenTrip={openTrip} onOpenItem={onSelectItem} onOpenCity={city => onSelectCity?.(city)} onOpenCountry={onOpenCountry} />}
    {(!hero || isAdmin) && <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      {!hero && back}
      {!hero && <h2 ref={headingRef} data-travel-heading tabIndex={-1} className={`min-w-0 flex-1 basis-44 font-bold ${trip ? 'text-2xl' : 'text-lg'}`}>{trip?.title ?? 'Trips & memories'}</h2>}
      {!trip && searchable && <div className="relative order-last w-full sm:order-none sm:w-80">
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input type="search" aria-label="Search trips, cities, memories and itinerary" placeholder="Search the journal…" value={query}
          onChange={event => { setQuery(event.target.value); setLogOpen(event.target.value.trim() ? true : null); }} className="h-11 pl-9" />
      </div>}
      {isAdmin && <Button variant={trips.length ? 'outline' : 'default'} disabled={journal.busy || Boolean(journal.error)} onClick={() => setEdit({ table: 'trips' })}><Plus aria-hidden="true" />Add trip</Button>}
    </div>}
    {owner && !trip && !journal.loading && !journal.error && <DaysAway trips={trips.filter(item => item.owner_id === owner)} />}
    {journal.loading && <p role="status" className="text-sm text-muted-foreground">Loading trips…</p>}
    {journal.error ? <div role="alert" className="space-y-2"><p className="text-sm">Could not load the travel journal.</p><Button size="sm" variant="outline" onClick={() => { void journal.refresh(); }}>Try again</Button></div> : null}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {trip ? <>
      <div className="space-y-4 border-y border-border/60 py-4"><p className="text-sm text-muted-foreground">{hero ? '' : `${dateRange(trip)} · `}{trip.status}{isAdmin ? ` · ${trip.is_public ? 'Published' : 'Private'}` : ''}</p>{trip.notes && <p className="whitespace-pre-wrap break-words text-sm">{trip.notes}</p>}{isAdmin && <div className="flex gap-2">{!hero && editTrip}<Button size="sm" variant="ghost" disabled={journal.busy} onClick={() => removeTrip(trip)}><Trash2 className="h-3 w-3" />Delete</Button></div>}</div>
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-base font-bold">City visits</h3>{isAdmin && <Button size="sm" variant="outline" disabled={journal.busy || availableCities.length === 0} onClick={() => setEdit({ table: 'visits', tripId: trip.id })}><MapPin className="h-3 w-3" />Add visit</Button>}</div>
      {availableCities.length === 0 && isAdmin && <p className="text-xs text-muted-foreground">Choose a city in Places first, then record its visit here.</p>}
      {tripVisits.length === 0 && <p className="text-sm text-muted-foreground">No city stays recorded. Flights and airport connections do not create visits automatically.</p>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{tripVisits.map(visit => <article key={visit.id} className="space-y-2 border-t border-border/60 py-4"><div className="flex flex-wrap items-center gap-x-4 text-sm"><OpenName className="font-bold" onOpen={() => onSelectCity?.(visit)}>{visit.city_name}</OpenName><OpenName onOpen={() => onOpenCountry(visit.country_code)}>{countryName(visit.country_code)}</OpenName></div><p className="text-xs text-muted-foreground">{dateRange(visit)} · {visit.status}</p>{visit.notes && <p className="whitespace-pre-wrap break-words text-sm">{visit.notes}</p>}{isAdmin && <Button size="sm" variant="ghost" disabled={journal.busy} onClick={() => setEdit({ table: 'visits', row: visit, city: visit })}>Edit visit</Button>}</article>)}</div>
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-base font-bold">Itinerary</h3>{isAdmin && <Button size="sm" variant="outline" disabled={journal.busy} onClick={() => setEdit({ table: 'itinerary', tripId: trip.id })}><Plus className="h-3 w-3" />Add item</Button>}</div>
      {tripItems.length === 0 ? <p className="text-sm text-muted-foreground">{isAdmin ? 'Add journeys, stays or activities to this trip.' : 'No itinerary items published.'}</p> : <div className="border-y border-border/60"><ItineraryRows items={tripItems} selectedId={selectedItemId} onSelect={onSelectItem} /></div>}
      {memories.some(memory => memory.trip_id === trip.id) && <><h3 className="text-base font-bold">Connected memories</h3><div className="flex flex-wrap gap-2">{memories.filter(memory => memory.trip_id === trip.id).map(memory => <Button key={memory.id} variant="outline" size="sm" onClick={() => onSelectCity?.(memory)}>{memory.title} · {memory.city_name}</Button>)}</div></>}
    </> : <>
      {!journal.loading && !journal.error && !hasResults && <p role="status" className="border-y border-border/60 py-4 text-sm text-muted-foreground">
        {needle ? 'No matches. Try another place, route or memory.' : isAdmin ? 'Add a trip to collect its city visits, itinerary and memories.' : 'No trips have been published yet.'}
      </p>}
      {lead && <button type="button" id={`trip-${lead.trip.id}`} onClick={() => openTrip(lead.trip.id)}
        className="journal-entry block w-full space-y-2 rounded-2xl bg-card p-4 text-left shadow-card sm:p-6">
        <span className="block text-xs text-muted-foreground">{lead.label}</span>
        <span className="block text-2xl font-bold">{lead.trip.title}</span>
        <span className="block text-sm">{tripHeroLine(lead.trip, visits)}</span>
        <span className="block text-xs text-muted-foreground"><span className="capitalize">{lead.trip.status}</span>{visibility(lead.trip)}</span>
      </button>}
      {rows.length > 0 && <ul className="divide-y divide-border/60 border-y border-border/60">
        {rows.map(item => <li key={item.id}>
          <button type="button" id={`trip-${item.id}`} onClick={() => openTrip(item.id)}
            className="journal-entry grid min-h-11 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 rounded-sm px-2 py-3 text-left sm:px-3">
            <span className="min-w-0 space-y-1">
              <span className="block text-base font-bold">{item.title}</span>
              <span className="block text-xs text-muted-foreground">{dateRange(item)} · <span className="capitalize">{item.status}</span>{visibility(item)}</span>
            </span>
            <ChevronRight aria-hidden="true" className="h-4 w-4 text-muted-foreground" />
          </button>
        </li>)}
      </ul>}
      {rows.length < rest.length && <Button variant="ghost" className="min-h-11 w-full" onClick={() => {
        const next = rest[rows.length].id;
        setShown(rest.length);
        requestAnimationFrame(() => document.getElementById(`trip-${next}`)?.focus());
      }}>Show all {filtered.length} trips</Button>}
      {(unassigned.length > 0 || (isAdmin && !needle)) && <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <h3 className="text-base font-bold">{isAdmin ? 'Unassigned itinerary' : 'Itinerary'}</h3>
            {isAdmin && unassigned.length > 0 && <p className="text-xs text-muted-foreground">Open an item to see details or assign it to a trip.</p>}
          </div>
          {isAdmin && <Button variant="outline" size="sm" disabled={journal.busy || Boolean(journal.error)} onClick={() => setEdit({ table: 'itinerary' })}><Plus aria-hidden="true" />Add item</Button>}
        </div>
        {unassigned.length > 0 && <ItineraryLog items={unassigned} selectedId={selectedItemId} onSelect={onSelectItem}
          open={logOpen ?? trips.length === 0} onOpenChange={setLogOpen} />}
      </div>}
    </>}
    {edit && isAdmin && <TravelJournalEditor key={`${edit.table}-${edit.row?.id ?? 'new'}`} edit={edit} journal={journal} cities={availableCities} onClose={() => setEdit(null)} />}
    {isAdmin && deleteDialog}
  </section>;
}
