import { useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Bookmark, CalendarDays, Check, ChevronDown, ExternalLink, Luggage, MapPin, Plus, Trash2 } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { formatDayMonth } from '@/lib/format-date';
import { TravelJournalEditor, type JournalEdit } from './TravelJournalEditor';
import { ItineraryRows } from './TravelItineraryList';
import { OpenName } from './OpenName';
import { categories, cityGuides, coordinatePair, mapLink, parsePlaces, planDays, spotKey, stepAnswers, type SpotDraft } from './plan';
import type { TravelItinerary, TravelTrip } from './journal-types';
import type { JournalController } from './useTravelJournal';
import { usePackingInventory, type Spot, type TravelPlan } from './useTravelPlan';

const field = 'block h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring';
const linkStyle = 'inline-flex min-h-11 items-center gap-1 text-sm underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring';
const saveError = 'Change not saved. Check your connection and refresh the list before retrying.';
/** `step` is the one to open on: 0 the place, 1 its pin, 2 its trip. */
export type EditingSpot = { row?: Spot; draft: SpotDraft; step?: number };
const stepTitles = ['Place', 'Pin', 'Trip'];
export function blankSpot(tripId?: string): EditingSpot {
  return { draft: { name: '', city: '', category: 'place', link_url: null, lat: null, lon: null, trip_id: tripId || null, planned_date: null, visited: false } };
}

export function SpotDialog({ editing, plan, trips, close, pick }: {
  editing: EditingSpot; plan: TravelPlan; trips: TravelTrip[]; close: () => void; pick: (edit: EditingSpot) => void;
}) {
  const { row, draft } = editing;
  const [form, setForm] = useState(draft);
  const [coords, setCoords] = useState(draft.lat === null ? '' : draft.lat + ', ' + draft.lon);
  const [error, setError] = useState('');
  const { change } = plan;
  const { askDelete, deleteDialog } = useDeleteConfirm();
  // A saved place has every step answered, so all start folded.
  const [step, setStep] = useState(editing.step ?? (row ? null : 0));
  const [reached, setReached] = useState(row ? 2 : editing.step ?? 0);
  const fields = useRef<HTMLDivElement>(null);
  function go(next: number) {
    flushSync(() => { setError(''); setStep(next); setReached(Math.max(reached, next)); });
    fields.current?.querySelector<HTMLElement>('input, select')?.focus();
  }
  const trip = trips.find(t => t.id === form.trip_id);
  const link = form.link_url ? mapLink(form.link_url) : null;
  const point = coordinatePair(coords);
  const search = encodeURIComponent([form.name.trim(), form.city.trim()].filter(Boolean).join(', '));
  const details = (): SpotDraft => ({
    name: form.name.trim(), city: form.city.trim(), category: form.category, link_url: link?.href ?? null,
    lat: point?.lat ?? null, lon: point?.lon ?? null, trip_id: form.trip_id, planned_date: form.planned_date, visited: form.visited,
  });
  /** Opens the step that holds the mistake. */
  function fail(at: number, message: string) {
    go(at);
    setError(message);
    return false;
  }
  function valid() {
    if (form.link_url && !link) return fail(0, 'Use an HTTPS Apple Maps or Google Maps link.');
    if (coords.trim() && !point) return fail(1, 'Use latitude, longitude within ±90° and ±180°.');
    const day = form.planned_date;
    if (day && trip && ((trip.start_date && day < trip.start_date) || (trip.end_date && day > trip.end_date))) return fail(2, 'Pick a day within the trip.');
    return true;
  }
  const answers = stepAnswers(form, coords, trip?.title, form.planned_date ? formatDayMonth(form.planned_date, { withYear: true }) : undefined);
  return <Dialog open onOpenChange={open => { if (!open && !change.isPending) close(); }}>
    <DialogContent>
      <DialogTitle>{row ? 'Edit place' : 'Save a place'}</DialogTitle>
      <DialogDescription>Private to you, even on a published trip.</DialogDescription>
      <form className="space-y-4 text-sm" onSubmit={event => {
        event.preventDefault();
        if (!valid()) return;
        const data = details();
        if (!data.name) { fail(0, 'Give this place a name.'); return; }
        if (plan.spots.some(s => s.id !== row?.id && spotKey(s) === spotKey(data))) { setError('This place is already saved.'); return; }
        change.mutate(row ? { spot: row, patch: data } : { spots: [data] }, { onSuccess: close, onError: () => setError(saveError) });
      }}>
        {stepTitles.map((title, index) => index > reached ? null : index !== step
          ? <button key={title} type="button" aria-expanded={false} onClick={() => go(index)}
            className="flex min-h-11 w-full min-w-0 items-center gap-3 rounded-md border-b border-border text-left focus-visible:ring-2 focus-visible:ring-ring">
            <span className="shrink-0 text-muted-foreground">{title}</span>
            <span className="min-w-0 flex-1 truncate">{answers[index]}</span>
            <ChevronDown size={16} aria-hidden="true" className="shrink-0 text-muted-foreground" />
          </button>
          : <div key={title} ref={fields} role="group" aria-label={title} className="space-y-4">
            <h3 className="text-base font-bold">{title}</h3>
            {index === 0 && <>
              <label className="block">Apple Maps or Google Maps link
                <Input type="url" maxLength={2048} placeholder="Paste a shared link" value={form.link_url ?? ''} onChange={e => {
                  const url = e.target.value.trim();
                  const map = mapLink(url);
                  setForm({ ...form, link_url: url || null, name: form.name || map?.name || '', category: map?.guide ? 'guide' : form.category });
                  if (map?.point) setCoords(map.point.lat + ', ' + map.point.lon);
                  else if (link?.point && point?.lat === link.point.lat && point.lon === link.point.lon) setCoords('');
                }} />
              </label>
              <label className="block">Place name<Input required maxLength={200} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label>City or region<Input maxLength={200} value={form.city} onChange={e => setForm({ ...form, city: e.target.value })} /></label>
                <label>Category<select className={field} value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>
                  {Object.entries(categories).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select></label>
              </div>
            </>}
            {index === 1 && <>
              <div>
                <label className="block">Coordinates<Input placeholder="Latitude, longitude" value={coords} onChange={e => setCoords(e.target.value)} /></label>
                <div className="flex flex-wrap items-center gap-x-4">
                  <Button type="button" size="sm" variant="outline" disabled={change.isPending} onClick={() => { if (valid()) pick({ row, draft: details(), step: 1 }); }}><MapPin aria-hidden="true" />Pick on atlas</Button>
                  {search && <><a className={linkStyle} rel="noreferrer" target="_blank" href={'https://maps.apple.com/?q=' + search}>Apple Maps</a>
                    <a className={linkStyle} rel="noreferrer" target="_blank" href={'https://www.google.com/maps/search/?api=1&query=' + search}>Google Maps</a></>}
                </div>
                {!point && <p className="text-xs text-muted-foreground">Without coordinates this stays on your list until you place a pin.</p>}
              </div>
            </>}
            {index === 2 && <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="min-w-0">Trip<select className={field} value={form.trip_id ?? ''} onChange={e => setForm({ ...form, trip_id: e.target.value || null, planned_date: null })}>
                  <option value="">No trip yet</option>
                  {trips.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}
                </select></label>
                <label className="min-w-0">Day<Input type="date" disabled={!trip} min={trip?.start_date ?? undefined} max={trip?.end_date ?? undefined} value={form.planned_date ?? ''} onChange={e => setForm({ ...form, planned_date: e.target.value || null })} /></label>
              </div>
              <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={form.visited} onChange={e => setForm({ ...form, visited: e.target.checked })} />Already visited</label>
            </>}
            {index < 2 && <Button type="button" variant="secondary" className="min-h-11 w-full" onClick={() => {
              if (index === 0 && !form.name.trim()) fail(0, 'Give this place a name.');
              else if (valid()) go(index + 1);
            }}>Next: {stepTitles[index + 1].toLowerCase()}</Button>}
          </div>)}
        {plan.query.isError && <p role="alert">Could not check saved places. <Button type="button" onClick={() => void plan.query.refetch()}>Retry</Button></p>}
        {error && <p role="alert" className="text-destructive">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          {row && <Button type="button" variant="ghost" disabled={change.isPending} className="mr-auto" onClick={() => askDelete({ name: row.name, onConfirm: async () => {
            try { await change.mutateAsync({ spot: row, patch: null }); close(); } catch { setError(saveError); }
          } })}>Remove</Button>}
          <Button type="button" variant="outline" disabled={change.isPending} onClick={close}>Cancel</Button>
          <Button disabled={change.isPending || !plan.query.isSuccess} type="submit">Save place</Button>
        </div>
      </form>
      {deleteDialog}
    </DialogContent>
  </Dialog>;
}

function PastePlaces({ plan, close }: { plan: TravelPlan; close: () => void }) {
  const [text, setText] = useState('');
  const [city, setCity] = useState('');
  const [category, setCategory] = useState('place');
  const [excluded, setExcluded] = useState(new Set<string>());
  const { rows, sources, duplicates, skipped } = useMemo(() => parsePlaces(text, plan.spots, city, category), [text, plan.spots, city, category]);
  const chosen = rows.filter((_, index) => !excluded.has(sources[index]));
  const { change } = plan;
  return <Dialog open onOpenChange={open => { if (!open && !change.isPending) close(); }}>
    <DialogContent>
      <DialogTitle>Paste from Notes</DialogTitle>
      <DialogDescription>Paste one place or map link per line. Set a default city to include names on their own. Untick any headings before saving. Guides stay as links.</DialogDescription>
      <Textarea aria-label="Places from Notes" rows={5} maxLength={50000} placeholder={'Paris – Café\nMadrid – Brunch'} value={text} onChange={e => setText(e.target.value)} />
      <div className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
        <label>Default city<Input maxLength={200} placeholder="Where missing" value={city} onChange={e => setCity(e.target.value)} /></label>
        <label>Place category<select className={field} value={category} onChange={e => setCategory(e.target.value)}>
          {Object.entries(categories).filter(([id]) => id !== 'guide').map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select></label>
      </div>
      <p role="status" className="text-xs text-muted-foreground">{rows.length} found · {duplicates} duplicates · {skipped} headings or unreadable lines</p>
      <div className="max-h-[36dvh] divide-y divide-border overflow-auto">
        {rows.map((row, index) => {
          const key = sources[index];
          return <label key={key} className="flex min-h-11 items-center gap-3 py-2 text-sm">
            <input type="checkbox" checked={!excluded.has(key)} onChange={() => {
              const next = new Set(excluded);
              if (next.has(key)) next.delete(key); else next.add(key);
              setExcluded(next);
            }} />
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{row.name}<span className="block text-xs text-muted-foreground">{[row.city, categories[row.category as keyof typeof categories], row.link_url && new URL(row.link_url).hostname, row.lat !== null ? 'Pinned' : 'List only'].filter(Boolean).join(' · ')}</span></span>
          </label>;
        })}
      </div>
      {change.isError && <p role="alert">{saveError}</p>}
      {chosen.length > 200 && <p>Choose up to 200 places at once.</p>}
      <Button disabled={!chosen.length || chosen.length > 200 || change.isPending} onClick={() => change.mutate({ spots: chosen }, { onSuccess: close })}>Save {chosen.length} {chosen.length === 1 ? 'place' : 'places'}</Button>
    </DialogContent>
  </Dialog>;
}

function AddPlacesToTrip({ title, rows, trips, change, close }: {
  title: string; rows: Spot[]; trips: TravelTrip[]; change: TravelPlan['change']; close: () => void;
}) {
  const [tripId, setTripId] = useState('');
  const [selected, setSelected] = useState(new Set<string>());
  const eligible = rows.filter(row => !row.trip_id);
  const assign = eligible.filter(row => selected.has(row.id)).map(row => row.id);
  return <Dialog open onOpenChange={open => { if (!open && !change.isPending) close(); }}>
    <DialogContent>
      <DialogTitle className="[overflow-wrap:anywhere]">{title}</DialogTitle>
      <DialogDescription>Choose places without a trip. You can set dates in the day-by-day plan.</DialogDescription>
      <label className="text-sm">Trip<select disabled={change.isPending} className={field} value={tripId} onChange={e => setTripId(e.target.value)}>
        <option value="">Choose a trip…</option>
        {trips.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}
      </select></label>
      <div className="max-h-[36dvh] divide-y divide-border overflow-auto">
        {eligible.map(row => <label key={row.id} className="flex min-h-11 items-center gap-3 py-2 text-sm">
          <input type="checkbox" checked={selected.has(row.id)} disabled={change.isPending} onChange={e => {
            const next = new Set(selected);
            if (e.target.checked) next.add(row.id); else next.delete(row.id);
            setSelected(next);
          }} />
          <span className="min-w-0 [overflow-wrap:anywhere]">{row.name}</span>
        </label>)}
        {!eligible.length && <p role="status">No unassigned places left.</p>}
      </div>
      {change.isError && <p role="alert">{saveError}</p>}
      {assign.length > 50 && <p role="status">Choose up to 50 places at once.</p>}
      <Button disabled={!trips.some(t => t.id === tripId) || !assign.length || assign.length > 50 || change.isPending}
        onClick={() => change.mutate({ assign, tripId }, { onSuccess: close })}>Add {assign.length} to trip</Button>
    </DialogContent>
  </Dialog>;
}

function PackingList({ tripId, plan }: { tripId: string; plan: TravelPlan }) {
  const [choice, setChoice] = useState('');
  const [label, setLabel] = useState('');
  const items = plan.packing.filter(item => item.trip_id === tripId).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const linked = new Set(items.map(item => item.inventory_id));
  const { change } = plan;
  const inventory = usePackingInventory(plan.owner);
  const gear = new Map(inventory.data?.map(item => [item.id, item.name]));
  const name = choice ? gear.get(choice) : label.trim();
  return <section className="min-w-0 space-y-4" aria-label="Packing list">
    <div className="flex items-center gap-2"><Luggage size={18} aria-hidden="true" /><h3 className="font-bold">Packing</h3>
      <span className="ml-auto text-xs text-muted-foreground">{items.filter(i => i.packed).length} / {items.length} packed</span></div>
    <form className="space-y-2" onSubmit={event => {
      event.preventDefault();
      if (!name || linked.has(choice) || change.isPending) return;
      change.mutate({ pack: { trip_id: tripId, inventory_id: choice || null, label: name } }, { onSuccess: () => { setChoice(''); setLabel(''); } });
    }}>
      <select aria-label="Choose an Inventory item" className={field} value={choice} onChange={e => setChoice(e.target.value)}>
        <option value="">Custom item</option>
        <optgroup label="From Inventory">{inventory.data?.map(item => <option key={item.id} value={item.id} disabled={linked.has(item.id)}>{item.name}</option>)}</optgroup>
      </select>
      {inventory.isError && <p role="alert" className="text-xs">Inventory unavailable. You can still add custom items.</p>}
      <div className="flex gap-2">
        {!choice && <Input aria-label="Custom packing item" placeholder="e.g. Passport" maxLength={200} value={label} onChange={e => setLabel(e.target.value)} />}
        <Button variant="outline" type="submit" disabled={change.isPending || !name || name.length > 200 || linked.has(choice)}><Plus aria-hidden="true" />Add</Button>
      </div>
    </form>
    <ul className="divide-y divide-border">{items.map(item => {
      const title = item.inventory_id && gear.get(item.inventory_id) || item.label;
      return <li className="flex items-center gap-2" key={item.id}>
        <label className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-sm"><input type="checkbox" disabled={change.isPending} checked={item.packed} onChange={() => change.mutate({ item, packed: !item.packed })} />
          <span className={item.packed ? 'text-muted-foreground line-through' : ''}>{title}</span></label>
        <Button variant="ghost" size="icon" aria-label={'Remove ' + title + ' from packing'} disabled={change.isPending} onClick={() => change.mutate({ item, packed: null })}><Trash2 aria-hidden="true" /></Button>
      </li>;
    })}</ul>
  </section>;
}

export function TravelPlanner({ openEntryGuide, plan, journal, trips, tripId, chooseTrip, edit, preview, locate, selectItem, selectedItemId, openTrip }: {
  openEntryGuide: () => void; plan: TravelPlan; journal: JournalController; trips: TravelTrip[]; tripId: string; chooseTrip: (id: string) => void;
  preview: () => void; edit: (spot: EditingSpot) => void; locate: (spot: Spot) => void; selectItem: (item: TravelItinerary) => void; selectedItemId: string | null; openTrip: (id: string) => void;
}) {
  const [paste, setPaste] = useState(false);
  const [editor, setEditor] = useState<JournalEdit | null>(null);
  const [filters, setFilters] = useState({ search: '', city: '', category: '', visit: '' });
  const [assigning, setAssigning] = useState('');
  const { change, spots, query } = plan;
  const trip = trips.find(t => t.id === tripId);
  const planned = spots.filter(s => s.trip_id === trip?.id);
  const days = planDays(planned, journal.data.itinerary.filter(item => item.trip_id === trip?.id));
  const { guides, options } = useMemo(() => cityGuides(spots, filters), [spots, filters]);
  const activeGuide = guides.find(guide => guide.key === assigning);
  const tripTitles = new Map(trips.map(t => [t.id, t.title]));
  function renderSpot(spot: Spot) {
    const href = spot.link_url && mapLink(spot.link_url)?.href;
    return <li key={spot.id} className="flex min-w-0 items-center gap-2 py-2">
      <Button size="icon" variant={spot.visited ? 'secondary' : 'ghost'} aria-label={'Visited ' + spot.name} aria-pressed={spot.visited} disabled={change.isPending}
        onClick={() => change.mutate({ spot, patch: { visited: !spot.visited } })}>{spot.visited ? <Check aria-hidden="true" /> : <Bookmark aria-hidden="true" />}</Button>
      <button className="min-h-11 min-w-0 flex-1 rounded text-left text-sm font-bold focus-visible:ring-2 focus-visible:ring-ring" onClick={() => edit({ row: spot, draft: spot })}>
        {spot.name}<span className="block text-xs font-normal text-muted-foreground">
          {[trip && spot.city, categories[spot.category as keyof typeof categories], !trip && spot.trip_id && tripTitles.get(spot.trip_id), spot.visited && 'Visited'].filter(Boolean).join(' · ')}
        </span>
      </button>
      {href && <a className={linkStyle + ' w-11 justify-center'} href={href} rel="noreferrer" target="_blank" aria-label={'Open map link for ' + spot.name}><ExternalLink size={16} aria-hidden="true" /></a>}
      <Button variant="outline" size="sm" className="min-h-11" onClick={() => spot.lat !== null ? locate(spot) : edit({ row: spot, draft: spot, step: 1 })}>
        <MapPin aria-hidden="true" />{spot.lat === null ? 'Pin' : 'Map'}
      </Button>
    </li>;
  }
  return <section className="min-w-0 space-y-4 [overflow-wrap:anywhere]" aria-label="Trip planner">
    <div className="flex flex-wrap items-center gap-2">
      <div className="min-w-0 flex-1 basis-52">
        <div className="readout-label">Private planner</div>
        <h2 className="text-2xl font-bold">{trip ? <OpenName onOpen={() => openTrip(trip.id)}>{trip.title}</OpenName> : 'City guides'}</h2>
      </div>
      <select aria-label="Choose a trip to plan" className={field + ' sm:max-w-64'} value={trip?.id ?? ''} onChange={e => chooseTrip(e.target.value)}>
        <option value="">All saved places</option>
        {trips.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}
      </select>
      <Button variant="outline" onClick={openEntryGuide}>Entry requirements</Button>
      <Button variant="outline" disabled={journal.loading || journal.busy || !!journal.error} onClick={() => setEditor({ table: 'trips' })}><CalendarDays aria-hidden="true" />New trip</Button>
    </div>
    {query.isLoading ? <p role="status">Loading planner…</p> : query.isError ? <p role="alert">Could not load your private planner. <Button variant="outline" onClick={() => void query.refetch()}>Try again</Button></p> : <>
      {change.isError && <p role="alert">{saveError} <Button variant="outline" onClick={() => { change.reset(); void query.refetch(); }}>Refresh</Button></p>}
      {journal.error && <p role="alert">Trips are unavailable. <Button onClick={() => void journal.refresh()}>Retry</Button></p>}
      <div className="flex flex-wrap items-center gap-2 border-y border-border py-4">
        {trip ? <Button variant="outline" onClick={() => setEditor({ table: 'itinerary', tripId: trip.id })}>Add journey or activity</Button> :
          <Input type="search" aria-label="Find saved places" className="h-11 min-w-0 flex-1 basis-52" placeholder="Search places or cities" value={filters.search} onChange={e => setFilters({ ...filters, search: e.target.value })} />}
        {trip && <Button variant="outline" onClick={preview}><MapPin aria-hidden="true" />Preview trip</Button>}
        {!trip && <Button variant="outline" onClick={() => { change.reset(); setPaste(true); }}>Paste from Notes</Button>}
        <Button onClick={() => edit(blankSpot(trip?.id))}><Plus aria-hidden="true" />Save place</Button>
      </div>
      {trip ? <div className="grid grid-cols-1 gap-4 lg:gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,32%)]">
        <section className="min-w-0 space-y-4">
          <h3 className="font-bold">Day by day</h3>
          <select className={field} aria-label="Add a saved place to this trip" value="" onChange={e => {
            const row = spots.find(s => s.id === e.target.value);
            if (row) edit({ row, draft: { ...row, trip_id: trip.id }, step: 2 });
          }}>
            <option value="">Schedule a saved place…</option>
            {spots.filter(s => !s.trip_id).map(s => <option key={s.id} value={s.id}>{[s.name, s.city].filter(Boolean).join(' · ')}</option>)}
          </select>
          {days.length === 0 && <p className="text-sm text-muted-foreground">Give a saved place a date to start the itinerary.</p>}
          {days.map(([date, day]) => <div key={date} className="border-l-2 border-brass pl-4">
            <h4 className="text-sm font-bold">{date ? formatDayMonth(date, { withYear: true }) : 'Date to decide'}</h4>
            {!!day.items.length && <ItineraryRows items={day.items} selectedId={selectedItemId} onSelect={selectItem} />}
            <ul className="divide-y divide-border">{day.spots.map(renderSpot)}</ul>
          </div>)}
        </section>
        <PackingList key={trip.id} tripId={trip.id} plan={plan} />
      </div> : <>
        {!spots.length ? <p className="text-sm text-muted-foreground">Paste your list or save a map link. Choose a trip above to plan each day and pack from Inventory.</p> :
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <select aria-label="Filter by city" className={field + ' col-span-2 sm:col-span-1'} value={filters.city} onChange={e => setFilters({ ...filters, city: e.target.value })}>
              <option value="">All cities</option>
              {filters.city && !options.some(([key]) => key === filters.city) && <option value={filters.city}>City removed</option>}
              {options.map(([key, title]) => <option key={key} value={key}>{title}</option>)}
            </select>
            <select aria-label="Filter by category" className={field} value={filters.category} onChange={e => setFilters({ ...filters, category: e.target.value })}>
              <option value="">All categories</option>
              {Object.entries(categories).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
            <select aria-label="Filter by visit status" className={field} value={filters.visit} onChange={e => setFilters({ ...filters, visit: e.target.value })}>
              <option value="">All visits</option><option value="wishlist">Wishlist</option><option value="visited">Visited</option>
            </select>
          </div>}
        {change.isSuccess && 'assign' in change.variables && <p role="status" className="text-sm">
          Added {change.data} of {change.variables.assign.length} to {tripTitles.get(change.variables.tripId) || 'the trip'}.
          {change.data !== change.variables.assign.length && ' The other places were already assigned or no longer available.'}
        </p>}
        {!!spots.length && !guides.length && <p role="status">No matching places.</p>}
        {guides.map(({ key, title, rows }) => <section key={key} className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-1">
            <h3 className="min-w-0 font-bold">{title} <span className="text-sm font-normal text-muted-foreground">{rows.length}</span></h3>
            {!!trips.length && rows.some(row => !row.trip_id) && <Button variant="ghost" className="min-h-11" disabled={change.isPending || !!journal.error}
              aria-label={'Add to trip from ' + title} onClick={() => { change.reset(); setAssigning(key); }}><Plus aria-hidden="true" />Add to trip</Button>}
          </div>
          <ul className="divide-y divide-border">{rows.map(renderSpot)}</ul>
        </section>)}
        {activeGuide && <AddPlacesToTrip title={activeGuide.title} rows={activeGuide.rows} trips={trips} change={change} close={() => setAssigning('')} />}
      </>}
    </>}
    {paste && <PastePlaces plan={plan} close={() => setPaste(false)} />}
    {editor && <TravelJournalEditor edit={editor} journal={journal} onTripSaved={chooseTrip} onClose={() => setEditor(null)} />}
  </section>;
}
