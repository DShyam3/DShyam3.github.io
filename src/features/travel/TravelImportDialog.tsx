import { useId, useMemo, useRef, useState } from 'react';
import { Loader2, Upload } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { enrichmentPatch, inferTravelColumns, importedRowMatches, looksLikeSameFlight, parseTravelCsv, parseTravelIcs, planImportChoice, TRAVEL_IMPORT_MAX_BYTES, type TravelColumn, type TravelColumnMapping } from './journal-import';
import type { ImportLeftOut } from './useTravelJournal';
import type { JournalDraft, TravelItinerary, TravelTrip } from './journal-types';
import { compareItineraryStart } from './journal-summary';

interface TravelImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existing: TravelItinerary[];
  trips: TravelTrip[];
  /** Source keys left out of earlier imports; `keys` is undefined while loading. */
  declined: { keys: ReadonlySet<string> | undefined; failed: boolean; retry: () => void };
  onImport: (rows: JournalDraft<TravelItinerary>[], leftOut: ImportLeftOut) => Promise<void>;
  onEnrich?: (updates: { id: string; updated_at: string; patch: Partial<TravelItinerary> }[]) => Promise<{ confirmedIds: string[]; failedIds: string[] }>;
}
const NONE = '__none';
const NO_KEYS: ReadonlySet<string> = new Set();
const fields: [TravelColumn, string][] = [
  ['date', 'Departure / start date'], ['kind', 'Type (flight, train, bus…)'], ['title', 'Title'], ['origin', 'From'], ['destination', 'To'],
  ['airline', 'Airline'], ['flightNumber', 'Flight number'], ['aircraft', 'Aircraft / vehicle'],
  ['cabin', 'Cabin class'], ['seat', 'Seat (private)'], ['endDate', 'Arrival / end date'],
  ['startTime', 'Departure / start time'], ['endTime', 'Arrival / end time'], ['timeZone', 'Departure time zone'],
  ['arrivalTimeZone', 'Arrival time zone'], ['status', 'Status'], ['sourceId', 'Source ID'],
];

export function TravelImportDialog({ open, onOpenChange, existing, trips, declined, onImport, onEnrich }: TravelImportDialogProps) {
  const id = useId();
  const readGeneration = useRef(0);
  const [text, setText] = useState('');
  const [format, setFormat] = useState<'csv' | 'ics'>('csv');
  const [mapping, setMapping] = useState<TravelColumnMapping>({});
  // The owner's own ticks by file position; a row with none is ticked if new, unticked if left out before.
  const [choices, setChoices] = useState<Map<number, boolean>>(new Map());
  const [statuses, setStatuses] = useState<Record<number, TravelItinerary['status']>>({});
  const [retryIds, setRetryIds] = useState<Set<string> | null>(null);
  const [showSaved, setShowSaved] = useState(false);
  const [showLeftOut, setShowLeftOut] = useState(false);
  const [tripId, setTripId] = useState('');
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const parsed = useMemo(() => {
    if (!text) return { result: null, error: null };
    try { return { result: format === 'ics' ? parseTravelIcs(text) : parseTravelCsv(text, mapping), error: null }; }
    catch (failure) { return { result: null, error: failure instanceof Error ? failure.message : 'Could not read this file.' }; }
  }, [text, format, mapping]);
  const bySource = useMemo(() => new Map(existing.filter(row => row.source_key).map(row => [row.source_key, row])), [existing]);
  const rows = parsed.result?.rows ?? [];
  // Preview in date order; `index` stays the row's position in the file, which keys selection and status.
  const ordered = rows.map((row, index) => ({ row, index })).sort((a, b) => compareItineraryStart(a.row, b.row));
  const savedKeys = useMemo(() => new Set(bySource.keys()), [bySource]);
  // The same flight saved from another source, such as a calendar: offered, but not ticked.
  const lookalikes = new Map<number, string>(ordered.filter(({ row }) => row.kind === 'flight' && !savedKeys.has(row.source_key)).flatMap(({ row, index }) => {
    const twin = existing.find(saved => looksLikeSameFlight(saved, row));
    return twin ? [[index, twin.title] as const] : [];
  }));
  const { available, leftOut, chosen, decline, undecline } = planImportChoice(ordered, savedKeys, declined.keys ?? NO_KEYS, choices, lookalikes);
  const chosenAt = new Set(chosen.map(({ index }) => index));
  // Saving before the left-out list arrives would offer those journeys as new.
  const checkingLeftOut = !!parsed.result && !declined.keys;
  const leavingOutOnly = chosen.length === 0 && decline.length > 0;
  // An export repeats the whole history, so rows already saved and unchanged are hidden unless asked for.
  const unchanged = new Set(ordered.filter(({ row }) => { const previous = bySource.get(row.source_key); return previous ? importedRowMatches(previous, row) : false; }).map(({ index }) => index));
  const enrichable = useMemo(() => {
    const patches: { id: string; updated_at: string; patch: Partial<TravelItinerary> }[] = [];
    for (const { row } of ordered) {
      const previous = bySource.get(row.source_key);
      if (!previous || (retryIds && !retryIds.has(previous.id))) continue;
      const patch = enrichmentPatch(previous, row);
      if (patch) patches.push({ id: previous.id, updated_at: previous.updated_at, patch });
    }
    return patches;
  }, [ordered, bySource, retryIds]);
  const changedCount = rows.length - available.length - unchanged.size;
  const shown = ordered.filter(({ index }) => (showSaved || !unchanged.has(index)) && (showLeftOut || !leftOut.has(index) || choices.get(index) === true));
  const shownAt = new Set(shown.map(({ index }) => index));
  const offered = available.filter(({ index }) => shownAt.has(index) && !lookalikes.has(index));
  const setTicked = (items: typeof available, ticked: boolean) => setChoices(current => {
    const next = new Map(current);
    for (const { index } of items) next.set(index, ticked);
    return next;
  });
  const busy = reading || saving;
  const reset = () => { readGeneration.current++; setText(''); setMapping({}); setChoices(new Map()); setStatuses({}); setRetryIds(null); setShowSaved(false); setShowLeftOut(false); setTripId(''); setError(null); setReading(false); };
  const changeOpen = (next: boolean) => { if (saving) return; if (!next) reset(); onOpenChange(next); };
  const readFile = async (file: File | undefined) => {
    if (!file) return;
    const generation = ++readGeneration.current;
    setError(null); setText(''); setMapping({}); setChoices(new Map()); setStatuses({}); setRetryIds(null); setShowSaved(false); setShowLeftOut(false);
    if (file.size > TRAVEL_IMPORT_MAX_BYTES) { setError('Choose a file smaller than 5 MB.'); return; }
    setReading(true);
    try {
      const content = await file.text();
      if (generation !== readGeneration.current) return;
      const isCalendar = /^BEGIN:VCALENDAR\s*$/m.test(content.replace(/\r/g, ''));
      setFormat(isCalendar ? 'ics' : 'csv'); setText(content);
    } catch { if (generation === readGeneration.current) setError('Could not read the file. Try exporting it again.'); }
    finally { if (generation === readGeneration.current) setReading(false); }
  };
  const save = async () => {
    if ((!chosen.length && !decline.length) || busy || checkingLeftOut) return;
    setSaving(true); setError(null);
    try {
      await onImport(chosen.map(({ row, index }) => ({ ...row, trip_id: tripId || null, status: statuses[index] ?? row.status, is_public: false })), { decline, undecline });
      reset(); onOpenChange(false);
    } catch { setError('Could not save the import. Your preview is preserved; try again.'); }
    finally { setSaving(false); }
  };
  const enrich = async () => {
    if (!enrichable.length || !onEnrich || busy) return;
    setSaving(true); setError(null);
    try {
      const { confirmedIds, failedIds } = await onEnrich(enrichable);
      setRetryIds(new Set(failedIds));
      if (failedIds.length) {
        setError(`Updated ${confirmedIds.length} of ${enrichable.length} flights. Review the remaining changes and retry.`);
        return;
      }
      if (chosen.length === 0) { reset(); onOpenChange(false); }
    } catch { setError('Could not update metadata on saved flights. Refresh and try again.'); }
    finally { setSaving(false); }
  };
  const autoMapping = inferTravelColumns(parsed.result?.headers ?? []);

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent className="sm:max-w-3xl" onEscapeKeyDown={event => { if (saving) event.preventDefault(); }} onPointerDownOutside={event => { if (saving) event.preventDefault(); }}>
        <DialogHeader>
          <DialogTitle>Import an itinerary</DialogTitle>
          <DialogDescription>Review the import before saving. Everything starts private.</DialogDescription>
        </DialogHeader>
        <fieldset disabled={busy} className="space-y-4 min-w-0">
          <div className="space-y-2">
            <Label htmlFor={`${id}-file`}>CSV or calendar file · up to 5 MB / 2,000 rows</Label>
            <Input id={`${id}-file`} type="file" accept=".csv,.ics,text/csv,text/calendar" onChange={event => { void readFile(event.target.files?.[0]); }} />
            <p className="text-xs text-muted-foreground">Parsed on this device. Reservation codes, passenger details and source notes are never imported. Seat numbers stay owner-only; Flighty times remain scheduled airport-local times.</p>
          </div>
          {reading && <p role="status" className="text-sm">Reading file…</p>}
          {checkingLeftOut && !declined.failed && <p role="status" className="text-sm">Checking for journeys you left out before…</p>}
          {checkingLeftOut && declined.failed && <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-destructive"><p>Could not check which journeys you left out before, so nothing can be saved yet.</p><Button type="button" size="sm" variant="outline" onClick={declined.retry}>Try again</Button></div>}
          {(error || parsed.error) && <p role="alert" className="text-sm text-destructive">{error || parsed.error}</p>}
          {parsed.result && format === 'csv' && <details className="rounded-xl border border-border p-3">
            <summary className="text-sm cursor-pointer">Review column mapping</summary>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 mt-4">
              {fields.map(([field, label]) => <div key={field} className="space-y-1">
                <Label htmlFor={`${id}-${field}`}>{label}</Label>
                <Select value={(mapping[field] ?? autoMapping[field]) || NONE} onValueChange={value => { setMapping(current => ({ ...current, [field]: value === NONE ? '' : value })); setChoices(new Map()); setStatuses({}); setRetryIds(null); }}>
                  <SelectTrigger id={`${id}-${field}`} className="[@media(pointer:coarse)]:min-h-11"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>Not provided</SelectItem>
                    {parsed.result.headers.map(header => <SelectItem key={header} value={header}>{header}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>)}
            </div>
          </details>}
          {parsed.result && <>
            <div className="space-y-1">
              <Label htmlFor={`${id}-trip`}>Attach selected items to a trip</Label>
              <Select value={tripId || NONE} onValueChange={value => setTripId(value === NONE ? '' : value)}>
                <SelectTrigger id={`${id}-trip`} className="[@media(pointer:coarse)]:min-h-11"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Leave unassigned</SelectItem>
                  {trips.map(trip => <SelectItem value={trip.id} key={trip.id}>{trip.title}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="text-sm" aria-live="polite">{chosen.length} selected{leftOut.size > 0 ? ` · ${leftOut.size} left out before` : ''} · {unchanged.size} already saved{changedCount > 0 ? ` · ${changedCount} changed since import` : ''} · {parsed.result.issues.length} need review</p>
              {unchanged.size > 0 && <Button type="button" variant="link" size="sm" className="min-h-0 px-0 py-0" onClick={() => setShowSaved(current => !current)}>{showSaved ? 'Hide already saved' : `Show ${unchanged.size} already saved`}</Button>}
              {leftOut.size > 0 && <Button type="button" variant="link" size="sm" className="min-h-0 px-0 py-0" onClick={() => setShowLeftOut(current => !current)}>{showLeftOut ? 'Hide left out before' : `Show ${leftOut.size} left out before`}</Button>}
            </div>
            {decline.length > 0 && <p className="text-xs text-muted-foreground">{decline.length} unticked item{decline.length === 1 ? '' : 's'} will stay out of later imports too, until you tick {decline.length === 1 ? 'it' : 'them'} under “Show left out before”.</p>}
            {rows.length > 0 && shown.length === 0 && enrichable.length === 0 && <p className="text-sm text-muted-foreground">Nothing new to save: every journey read from this file is already saved{leftOut.size > 0 ? ' or was left out before' : ''}.</p>}
            {enrichable.length > 0 && onEnrich && <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2">
              <p className="text-sm">{enrichable.length} already-saved flight{enrichable.length === 1 ? '' : 's'} can be updated with airline, aircraft, cabin, seat &amp; delay metadata.</p>
              <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => { void enrich(); }}>{saving ? 'Updating…' : `Update metadata (${enrichable.length})`}</Button>
            </div>}
            {offered.length > 0 && <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={offered.every(({ index }) => chosenAt.has(index))} onChange={event => setTicked(offered, event.target.checked)} /> Select all new items</label>
              {/* An export marks every flight planned; whether each happened stays the owner's call, made here. */}
              {chosen.length > 0 && <Button type="button" size="sm" variant="outline" onClick={() => setStatuses(current => ({ ...current, ...Object.fromEntries(chosen.filter(({ row }) => row.status !== 'cancelled').map(({ index }) => [index, 'completed' as const])) }))}>Mark selected completed</Button>}
            </div>}
            {shown.length > 0 && <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-sm"><caption className="sr-only">Import preview. Existing source records cannot be overwritten.</caption>
                <thead className="sticky top-0 bg-background"><tr><th className="p-2 text-left">Save</th><th className="p-2 text-left">Journey / activity</th><th className="p-2 text-left">Status</th></tr></thead>
                <tbody>{shown.map(({ row, index }) => {
                  const previous = bySource.get(row.source_key);
                  return <tr key={row.source_key} className="border-t border-border">
                    <td className="p-2 align-top"><input type="checkbox" aria-label={`Import ${row.title}`} checked={!previous && chosenAt.has(index)} disabled={Boolean(previous)} onChange={event => setTicked([{ row, index }], event.target.checked)} /></td>
                    <td className="p-2 min-w-40"><p>{row.title}</p><p className="text-xs text-muted-foreground">{row.start_date}{row.start_time ? ` · ${row.start_time}` : ''}{row.time_zone ? ` ${row.time_zone}` : row.start_time ? ' · local time, zone unknown' : ''}</p>{row.end_date && <p className="text-xs text-muted-foreground">Until {row.end_date}{row.end_time ? ` · ${row.end_time}` : ''}{row.arrival_time_zone ? ` ${row.arrival_time_zone}` : ''}</p>}
                      {!previous && leftOut.has(index) && <p className="text-xs text-muted-foreground">Left out of an earlier import</p>}
                      {lookalikes.has(index) && <p className="text-xs text-muted-foreground">Looks like “{lookalikes.get(index)}”, already saved. Tick it only if it is a different flight.</p>}
                      {previous && <p className="text-xs text-muted-foreground">{unchanged.has(index) ? 'Already imported — skipped' : row.status === 'cancelled' && previous.status !== 'cancelled' ? 'Cancelled at source — skipped; review the saved item' : 'Changed since import — skipped; review the saved item'}</p>}
                    </td>
                    <td className="p-2 align-top"><Select disabled={Boolean(previous)} value={previous ? previous.status : statuses[index] ?? row.status} onValueChange={value => setStatuses(current => ({ ...current, [index]: value as TravelItinerary['status'] }))}><SelectTrigger aria-label={`Status for ${row.title}`} className="min-h-8 w-auto px-2 py-1 text-xs [@media(pointer:coarse)]:min-h-11"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="planned">Planned / unconfirmed</SelectItem><SelectItem value="completed">Completed</SelectItem><SelectItem value="cancelled">Cancelled</SelectItem></SelectContent></Select></td>
                  </tr>;
                })}</tbody>
              </table>
            </div>}
            {parsed.result.issues.length > 0 && <details open className="rounded-xl border border-border p-3"><summary className="text-sm">Rows not included</summary><ul className="mt-2 space-y-1 text-xs text-muted-foreground">{parsed.result.issues.map((issue, index) => <li key={`${issue.row}-${index}`}>Row/event {issue.row}: {issue.message}</li>)}</ul></details>}
            <p className="text-xs text-muted-foreground">A past date does not prove a journey happened. Confirm status here, then record your actual city stays separately. Calendar descriptions, locations, attendees, recurring events and cancellations need manual review.</p>
          </>}
        </fieldset>
        <DialogFooter>
          <Button variant="outline" disabled={saving} onClick={() => changeOpen(false)}>Cancel</Button>
          <Button disabled={busy || checkingLeftOut || (chosen.length === 0 && decline.length === 0)} onClick={() => { void save(); }}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : leavingOutOnly ? null : <Upload className="h-4 w-4" />}{saving ? 'Saving…' : leavingOutOnly ? `Leave out ${decline.length}` : `Save ${chosen.length} private item${chosen.length === 1 ? '' : 's'}`}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
