import { useId, useRef, useState, type FormEvent } from 'react';
import { CalendarDays } from '@/components/ui/icons';
import { beginSave } from '@/lib/load-metrics';
import { Button } from '@/components/ui/button';
import { DateRangePicker } from '@/components/ui/date-range-picker';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ResponsivePopover } from '@/components/ui/responsive-popover';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatRangeSummary, isoToEpochDay, type DateRangeValue } from '@/lib/motion/date-range-math';
import { uploadTravelPhoto } from './journal-media';
import { StopSearchInput } from './StopSearchInput';
import type { JournalController } from './useTravelJournal';
import { isMemoryLink, MAX_SORT_ORDER, MIN_SORT_ORDER, type CityIdentity, TravelItinerary, TravelMemory, TravelTrip, TravelVisit } from './journal-types';

export type JournalEdit =
  | { table: 'trips'; row?: TravelTrip }
  | { table: 'visits'; row?: TravelVisit; city?: CityIdentity; tripId?: string }
  | { table: 'memories'; row?: TravelMemory; city: CityIdentity; kind?: TravelMemory['kind']; tripId?: string }
  | { table: 'itinerary'; row?: TravelItinerary; tripId?: string };

interface Props {
  edit: JournalEdit;
  journal: JournalController;
  cities?: CityIdentity[];
  onClose: () => void;
  onTripSaved?: (id: string) => void;
}

const NONE = '__none';
const selectClass = '[@media(pointer:coarse)]:min-h-11';

/** Mounted afresh for each edit, keeping failed saves and uploads in the form. */
export function TravelJournalEditor({ edit, journal, cities = [], onClose, onTripSaved }: Props) {
  const id = useId();
  const row = edit.row;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [photoPath, setPhotoPath] = useState(edit.table === 'memories' ? edit.row?.photo_path ?? null : null);
  const uploadedFile = useRef<File | null>(null);
  const [kind, setKind] = useState(edit.table === 'memories' ? edit.row?.kind ?? edit.kind ?? 'note' : edit.table === 'itinerary' ? edit.row?.kind ?? 'activity' : '');
  const [status, setStatus] = useState<string>(row && 'status' in row ? row.status : edit.table === 'visits' ? 'confirmed' : 'planned');
  const [tripId, setTripId] = useState(edit.table === 'trips' ? '' : edit.row?.trip_id ?? edit.tripId ?? '');
  const [visitId, setVisitId] = useState(edit.table === 'memories' ? edit.row?.visit_id ?? '' : '');
  const [dates, setDates] = useState<DateRangeValue>(() => ({
    start: row && 'start_date' in row ? row.start_date ?? null : null,
    end: row && 'end_date' in row ? row.end_date ?? null : null,
  }));
  const [originStop, setOriginStop] = useState(() => ({
    value: edit.table === 'itinerary' ? edit.row?.origin ?? '' : '',
    lat: edit.table === 'itinerary' ? edit.row?.origin_lat ?? null : null,
    lon: edit.table === 'itinerary' ? edit.row?.origin_lon ?? null : null,
  }));
  const [destStop, setDestStop] = useState(() => ({
    value: edit.table === 'itinerary' ? edit.row?.destination ?? '' : '',
    lat: edit.table === 'itinerary' ? edit.row?.dest_lat ?? null : null,
    lon: edit.table === 'itinerary' ? edit.row?.dest_lon ?? null : null,
  }));
  const initialCity = edit.table === 'visits' || edit.table === 'memories' ? edit.row ?? edit.city : undefined;
  const [cityKey, setCityKey] = useState(initialCity?.city_key ?? cities[0]?.city_key ?? '');
  const cityOptions = [...new Map([...cities, ...(initialCity ? [initialCity] : [])].map(city => [city.city_key, { city_key: city.city_key, city_name: city.city_name, country_code: city.country_code }])).values()];
  const busy = saving || journal.busy;
  const isPhoto = edit.table === 'memories' && kind === 'photo';
  const isFlight = edit.table === 'itinerary' && kind === 'flight';
  const isMemory = edit.table === 'memories';
  const noun = edit.table === 'trips' ? 'trip' : edit.table === 'visits' ? 'visit' : edit.table === 'memories' ? kind : 'itinerary item';
  const selectedVisit = journal.data.visits.find(visit => visit.id === visitId);
  const parentTrip = journal.data.trips.find(trip => trip.id === tripId);
  const parentPrivate = Boolean((parentTrip && !parentTrip.is_public) || (selectedVisit && !selectedVisit.is_public));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const confirmed = beginSave('Travel');
    const fields = new FormData(event.currentTarget);
    const text = (name: string) => String(fields.get(name) ?? '').trim();
    const optional = (name: string) => text(name) || null;
    const start = optional('start_date');
    const end = optional('end_date');
    const statusValue = text('status');
    const published = fields.get('is_public') === 'on' && (!isFlight || statusValue === 'completed');
    if (!isFlight && start && end && end < start) { setError('The end date must be on or after the start date.'); return; }
    for (const name of ['time_zone', 'arrival_time_zone']) {
      const zone = optional(name);
      if (zone) {
        try { new Intl.DateTimeFormat('en', { timeZone: zone }); }
        catch { setError('Use an IANA time zone such as Europe/London, or leave it blank.'); return; }
      }
    }
    const city = cityOptions.find(option => option.city_key === cityKey);
    if ((edit.table === 'visits' || isMemory) && !city) { setError('Choose a city first.'); return; }
    // A phone keyboard starts a typed link with a capital H.
    const link = optional('link_url')?.replace(/^https:/i, 'https:') ?? null;
    if (link && !isMemoryLink(link)) { setError('Use an https link, or a page path such as /books.'); return; }
    setSaving(true);
    setError('');
    try {
      if (edit.table === 'trips') {
        const trip = await journal.save('trips', { title: text('title'), start_date: start, end_date: end, notes: text('notes'), status: text('status') as TravelTrip['status'], is_public: published }, edit.row);
        onTripSaved?.(trip);
      } else if (edit.table === 'visits') {
        await journal.save('visits', { ...city!, trip_id: tripId || null, start_date: start, end_date: end, notes: text('notes'), status: text('status') as TravelVisit['status'], is_public: published }, edit.row);
      } else if (edit.table === 'memories') {
        let uploaded = photoPath;
        const file = fields.get('photo');
        if (isPhoto && file instanceof File && file.size > 0 && file !== uploadedFile.current) {
          uploaded = await uploadTravelPhoto(file);
          setPhotoPath(uploaded);
          uploadedFile.current = file;
        }
        if (isPhoto && !uploaded) { setError('Choose a photo to upload.'); return; }
        await journal.save('memories', {
          ...city!, trip_id: tripId || null, visit_id: visitId || null,
          kind: kind as TravelMemory['kind'], title: text('title'), body: text('body'), category: text('category'),
          link_url: link, photo_path: isPhoto ? uploaded : null, is_cover: isPhoto && fields.get('is_cover') === 'on',
          sort_order: Number(text('sort_order') || 0), is_public: published,
        }, edit.row);
      } else {
        await journal.save('itinerary', {
          trip_id: tripId || null, kind: kind as TravelItinerary['kind'], title: text('title'), start_date: start, end_date: end,
          start_time: optional('start_time'), end_time: optional('end_time'), time_zone: optional('time_zone'), arrival_time_zone: optional('arrival_time_zone'),
          origin: originStop.value.trim() || null, destination: destStop.value.trim() || null,
          origin_lat: originStop.lat, origin_lon: originStop.lon,
          dest_lat: destStop.lat, dest_lon: destStop.lon,
          notes: text('notes'),
          source_key: edit.row?.source_key ?? null, source_name: edit.row?.source_name ?? null,
          status: text('status') as TravelItinerary['status'], is_public: published,
        }, edit.row);
      }
      confirmed();
      onClose();
    } catch {
      setError('Could not save this record. Your changes are still here; please try again.');
    } finally { setSaving(false); }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{row ? 'Edit' : 'Add'} {noun}</DialogTitle>
          <DialogDescription>New records stay private until published.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit}>
          <fieldset disabled={busy} className="space-y-4">
            {edit.table !== 'visits' && <div className="space-y-2"><Label htmlFor={`${id}-title`}>{isPhoto ? 'Caption / image description' : 'Title'}</Label><Input id={`${id}-title`} name="title" required maxLength={200} defaultValue={row && 'title' in row ? row.title : ''} /></div>}
            {(isMemory || edit.table === 'itinerary') && <div className="space-y-2"><Label htmlFor={`${id}-kind`}>Type</Label><Select value={kind} onValueChange={setKind}><SelectTrigger id={`${id}-kind`} className={selectClass}><SelectValue /></SelectTrigger><SelectContent>{(isMemory ? ['note', 'favourite', 'photo'] : ['activity', 'flight', 'train', 'ferry', 'bus', 'drive', 'stay']).map(value => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select></div>}
            {(edit.table === 'visits' || isMemory) && <div className="space-y-2"><Label htmlFor={`${id}-city`}>City</Label><Select value={cityKey || undefined} onValueChange={value => { setCityKey(value); setVisitId(''); }}><SelectTrigger id={`${id}-city`} className={selectClass}><SelectValue placeholder="Choose a city from Places first" /></SelectTrigger><SelectContent>{cityOptions.map(city => <SelectItem key={city.city_key} value={city.city_key}>{city.city_name} · {city.country_code}</SelectItem>)}</SelectContent></Select></div>}
            {edit.table !== 'trips' && <div className="space-y-2"><Label htmlFor={`${id}-trip`}>Trip</Label><Select value={tripId || NONE} onValueChange={value => { setTripId(value === NONE ? '' : value); setVisitId(''); }}><SelectTrigger id={`${id}-trip`} className={selectClass}><SelectValue /></SelectTrigger><SelectContent><SelectItem value={NONE}>No trip attached</SelectItem>{journal.data.trips.map(trip => <SelectItem key={trip.id} value={trip.id}>{trip.title}</SelectItem>)}</SelectContent></Select></div>}
            {isMemory && <div className="space-y-2"><Label htmlFor={`${id}-visit`}>Visit</Label><Select value={visitId || NONE} onValueChange={value => { const next = value === NONE ? '' : value; const visit = journal.data.visits.find(item => item.id === next); setVisitId(next); if (visit) setTripId(visit.trip_id ?? ''); }}><SelectTrigger id={`${id}-visit`} className={selectClass}><SelectValue /></SelectTrigger><SelectContent><SelectItem value={NONE}>Across all visits</SelectItem>{journal.data.visits.filter(visit => visit.id === visitId || (visit.city_key === cityKey && (!tripId || visit.trip_id === tripId))).map(visit => <SelectItem key={visit.id} value={visit.id}>{visit.start_date ?? 'Dates not recorded'} · {visit.status}</SelectItem>)}</SelectContent></Select></div>}
            {!isMemory && <>
              <div className="space-y-2">
                <Label htmlFor={`${id}-dates`}>Dates</Label>
                <input type="hidden" name="start_date" value={dates.start ?? ''} />
                <input type="hidden" name="end_date" value={dates.end ?? ''} />
                <ResponsivePopover
                  title={edit.table === 'trips' ? 'Trip dates' : edit.table === 'visits' ? 'Visit dates' : 'Itinerary dates'}
                  align="start"
                  trigger={
                    <Button
                      id={`${id}-dates`}
                      type="button"
                      variant="outline"
                      className="w-full justify-start font-mono text-xs [@media(pointer:coarse)]:min-h-11"
                    >
                      <CalendarDays className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                      <span>
                        {dates.start
                          ? formatRangeSummary(
                              isoToEpochDay(dates.start),
                              isoToEpochDay(dates.end),
                              'Select dates',
                              'End date?',
                            )
                          : 'Select start and end dates'}
                      </span>
                    </Button>
                  }
                >
                  <DateRangePicker
                    value={dates}
                    onChange={setDates}
                    ariaLabel={`Pick dates for this ${noun}`}
                    startPrompt="Select start date"
                    endPrompt="End date?"
                    unit="nights"
                  />
                </ResponsivePopover>
              </div>
              <p className="text-xs text-muted-foreground">Leave dates blank when they are not known. A flight or a planned stay does not count as a confirmed visit.</p>
              <div className="space-y-2"><Label htmlFor={`${id}-status`}>Status</Label><Select name="status" value={status} onValueChange={setStatus}><SelectTrigger id={`${id}-status`} className={selectClass}><SelectValue /></SelectTrigger><SelectContent>{(edit.table === 'visits' ? ['confirmed', 'planned', 'transit'] : ['planned', 'completed', 'cancelled']).map(value => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select></div>
            </>}
            {edit.table === 'itinerary' && <>
              <div className="grid grid-cols-2 gap-4">
                <StopSearchInput
                  id={`${id}-origin`}
                  name="origin"
                  label="From / location"
                  kind={kind as TravelItinerary['kind']}
                  value={originStop.value}
                  lat={originStop.lat}
                  lon={originStop.lon}
                  onChange={setOriginStop}
                />
                <StopSearchInput
                  id={`${id}-destination`}
                  name="destination"
                  label="To"
                  kind={kind as TravelItinerary['kind']}
                  value={destStop.value}
                  lat={destStop.lat}
                  lon={destStop.lon}
                  onChange={setDestStop}
                />
              </div>
              <div className="grid grid-cols-2 gap-4"><div className="space-y-2"><Label htmlFor={`${id}-time`}>Local start time</Label><Input id={`${id}-time`} name="start_time" type="time" defaultValue={edit.row?.start_time ?? ''} /></div><div className="space-y-2"><Label htmlFor={`${id}-end-time`}>Local end time</Label><Input id={`${id}-end-time`} name="end_time" type="time" defaultValue={edit.row?.end_time ?? ''} /></div></div>
              <div className="grid grid-cols-2 gap-4"><div className="space-y-2"><Label htmlFor={`${id}-zone`}>Start time zone</Label><Input id={`${id}-zone`} name="time_zone" placeholder="Europe/London" maxLength={100} defaultValue={edit.row?.time_zone ?? ''} /></div><div className="space-y-2"><Label htmlFor={`${id}-end-zone`}>End time zone</Label><Input id={`${id}-end-zone`} name="arrival_time_zone" placeholder="Europe/Lisbon" maxLength={100} defaultValue={edit.row?.arrival_time_zone ?? ''} /></div></div>
            </>}
            {isMemory && <>
              {kind === 'favourite' && <div className="space-y-2"><Label htmlFor={`${id}-category`}>Category</Label><Input id={`${id}-category`} name="category" placeholder="Coffee, food, walk, experience…" maxLength={100} defaultValue={edit.row?.category ?? ''} /></div>}
              <div className="space-y-2"><Label htmlFor={`${id}-link`}>Related page or place link</Label><Input id={`${id}-link`} name="link_url" placeholder="https://… or /books" maxLength={2000} defaultValue={edit.row?.link_url ?? ''} /></div>
              {isPhoto && <>
                <div className="space-y-2"><Label htmlFor={`${id}-photo`}>{photoPath ? 'Replace photo (optional)' : 'Photo'}</Label><Input id={`${id}-photo`} name="photo" type="file" accept="image/jpeg,image/png,image/webp" /><p className="text-xs text-muted-foreground">JPEG, PNG or WebP. A resized copy without camera metadata is stored.</p></div>
                <label className="flex items-center gap-2 text-sm"><input name="is_cover" type="checkbox" defaultChecked={edit.row?.is_cover ?? false} /> Use as a city cover</label>
                <div className="space-y-2"><Label htmlFor={`${id}-order`}>Album order</Label><Input id={`${id}-order`} name="sort_order" type="number" min={MIN_SORT_ORDER} max={MAX_SORT_ORDER} defaultValue={edit.row?.sort_order ?? 0} /></div>
              </>}
            </>}
            <div className="space-y-2"><Label htmlFor={`${id}-notes`}>{isMemory ? 'Memory / why it matters' : 'Notes'}</Label><Textarea id={`${id}-notes`} name={isMemory ? 'body' : 'notes'} rows={4} maxLength={10000} defaultValue={row ? 'body' in row ? row.body : row.notes : ''} /></div>
            {isFlight && status !== 'completed' ? <p className="text-xs text-muted-foreground">Planned and cancelled flights stay private. Mark a flight completed to publish it.</p> : <><label className="flex items-center gap-2 text-sm"><input name="is_public" type="checkbox" defaultChecked={row?.is_public ?? false} /> Publish this record</label>{parentPrivate && <p className="text-xs text-muted-foreground">The linked trip or visit is private. This record becomes visible publicly only when its parents are published too.</p>}</>}
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit">{busy ? 'Saving…' : 'Save'}</Button></div>
          </fieldset>
        </form>
      </DialogContent>
    </Dialog>
  );
}
