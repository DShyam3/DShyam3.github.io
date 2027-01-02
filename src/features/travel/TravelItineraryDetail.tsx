import { useRef, useState, type ReactNode } from 'react';
import { Pencil, Route, Trash2, Upload } from '@/components/ui/icons';
import { BoardingPass } from './boarding-pass';
import { OpenName } from './OpenName';
import { Button } from '@/components/ui/button';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { formatDate } from '@/lib/format-date';
import { TravelJournalEditor } from './TravelJournalEditor';
import { airportCountry, countryName, type AirportCountries } from './journal-flights';
import type { TravelItinerary } from './journal-types';
import { isRecordedTrack, isTransportKind, resolveLeg, useAirportCoords } from './travel-routes';
import { parseTrackFile } from './travel-tracks';
import type { JournalController } from './useTravelJournal';

interface Props {
  item: TravelItinerary;
  journal: JournalController;
  isAdmin: boolean;
  airports: AirportCountries | null;
  onDeleted: () => void;
  onOpenCountry: (code: string) => void;
  onOpenTrip: (id: string) => void;
}

/** As tall as a finger, in a row that is not. */
const IN_ROW = 'text-right [@media(pointer:coarse)]:-my-2';
const statusLabel = { planned: 'Planned / unconfirmed', completed: 'Completed', cancelled: 'Cancelled' } as const;

function moment(date: string | null, time: string | null, zone: string | null): string {
  if (!date && !time) return 'Not recorded';
  return [date ? formatDate(date) || date : 'Date not recorded', time, zone ?? (time ? 'local time' : null)].filter(Boolean).join(' · ');
}

/** An itinerary item in the inspector: what the compact list leaves out, and its edit and delete. */
export function TravelItineraryDetail({ item, journal, isAdmin, airports, onDeleted, onOpenCountry, onOpenTrip }: Props) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const trackInputRef = useRef<HTMLInputElement>(null);
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const hasTrack = item.track_points != null;
  const track = isRecordedTrack(item.track_points) ? item.track_points : null;
  const canAttachTrack = isAdmin && isTransportKind(item.kind);

  async function handleTrackUpload(file: File | undefined) {
    if (!file) return;
    setError('');
    try {
      const text = await file.text();
      const parsed = parseTrackFile(text, file.name);
      await journal.saveTrack(item, parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read track file.');
    } finally {
      if (trackInputRef.current) trackInputRef.current.value = '';
    }
  }
  const trip = journal.data.trips.find(candidate => candidate.id === item.trip_id);
  const place = (value: string | null) => {
    if (!value) return 'Not recorded';
    // Only a flight's ends are airport codes; a stay's location is a place name.
    const country = item.kind === 'flight' ? airportCountry(value, airports) : null;
    return country ? <>{value} · <OpenName className={IN_ROW} onOpen={() => onOpenCountry(country)}>{countryName(country)}</OpenName></> : value;
  };
  // Only a journey departs and has two ends.
  const [starts, ends, from] = isTransportKind(item.kind) ? ['Departs', 'Arrives', 'From'] : item.kind === 'stay' ? ['Check in', 'Check out', 'Location'] : ['Starts', 'Ends', 'Location'];
  const rows: [string, ReactNode][] = [
    [starts, moment(item.start_date, item.start_time, item.time_zone)],
    ...(item.end_date || item.end_time ? [[ends, moment(item.end_date, item.end_time, item.arrival_time_zone)] as [string, ReactNode]] : []),
    ...(isTransportKind(item.kind) ? item.origin || item.destination : item.origin) ? [[from, place(item.origin)] as [string, ReactNode]] : [],
    ...(isTransportKind(item.kind) ? item.origin || item.destination : item.destination) ? [['To', place(item.destination)] as [string, ReactNode]] : [],
    ['Trip', trip ? <OpenName className={IN_ROW} onOpen={() => onOpenTrip(trip.id)}>{trip.title}</OpenName> : 'Not assigned'],
    ['Status', statusLabel[item.status]],
    ...(track ? [['Recorded track', `${track.length} pts${item.distance_km ? ` · ${Math.round(item.distance_km).toLocaleString('en-GB')} km` : ''}`] as [string, ReactNode]] : []),
    ...(isAdmin && hasTrack && !track ? [['Recorded track', 'Invalid coordinates. Replace or clear the track.'] as [string, ReactNode]] : []),
    ...(isAdmin ? [['Visibility', item.is_public ? 'Published' : 'Private'] as [string, ReactNode]] : []),
    ...(isAdmin && item.source_name ? [['Source', item.source_name] as [string, ReactNode]] : []),
  ];

  function remove() {
    askDelete({
      name: item.title,
      onConfirm: async () => {
        try { await journal.remove('itinerary', item); onDeleted(); } catch { setError('Could not remove this item. Please try again.'); }
      },
    });
  }

  const originCountry = item.kind === 'flight' && item.origin ? airportCountry(item.origin, airports) : null;
  const destCountry = item.kind === 'flight' && item.destination ? airportCountry(item.destination, airports) : null;
  const airportCoords = useAirportCoords(item.kind === 'flight');
  const resolved = item.kind === 'flight' ? resolveLeg(item, airportCoords) : null;
  // Read as stored: "Goa" typed by hand is a place, not the airport GOA in Genoa.
  const originInfo = item.origin && airportCoords ? airportCoords.get(item.origin.trim()) : undefined;
  const destInfo = item.destination && airportCoords ? airportCoords.get(item.destination.trim()) : undefined;
  const originSub = originInfo?.city
    ? (originCountry ? `${originInfo.city}, ${originCountry}` : originInfo.city)
    : (originCountry ? countryName(originCountry) : undefined);
  const destSub = destInfo?.city
    ? (destCountry ? `${destInfo.city}, ${destCountry}` : destInfo.city)
    : (destCountry ? countryName(destCountry) : undefined);
  const flightCode = item.carrier && item.service_number?.toLowerCase().startsWith(item.carrier.toLowerCase())
    ? item.service_number
    : [item.carrier, item.service_number].filter(Boolean).join(' ') || undefined;

  return <div className="space-y-4">
    {/* The inspector's own header already names the kind. */}
    <h2 className="font-mono text-lg font-semibold leading-snug">{item.title}</h2>
    {item.kind === 'flight' && item.origin && item.destination && (
      <BoardingPass
        title={item.title}
        flightCode={flightCode}
        origin={item.origin}
        destination={item.destination}
        originSub={originSub}
        destinationSub={destSub}
        originCoord={resolved?.origin ?? null}
        destCoord={resolved?.destination ?? null}
        originCountryCode={originCountry}
        destCountryCode={destCountry}
        trackPoints={track}
        distanceKm={resolved?.distanceKm ?? item.distance_km ?? null}
        durationMinutes={resolved?.durationMinutes ?? item.duration_minutes ?? null}
        durationEstimated={resolved?.durationEstimated}
        departs={moment(item.start_date, item.start_time, item.time_zone)}
        arrives={item.end_date || item.end_time ? moment(item.end_date, item.end_time, item.arrival_time_zone) : undefined}
        status={statusLabel[item.status]}
        aircraft={item.vehicle_type || undefined}
        cabin={item.cabin || undefined}
        seat={item.seat || undefined}
        tripName={trip?.title}
        onOpenTrip={trip && (() => onOpenTrip(trip.id))}
        notes={item.notes || undefined}
        source={isAdmin ? item.source_name ?? undefined : undefined}
      />
    )}
    <dl className="divide-y divide-border/40 rounded-xl border border-border/50 bg-background/45 px-3 py-1">
      {rows.map(([label, value]) => <div key={label} className="flex items-baseline justify-between gap-3 py-2 text-xs">
        <dt className="shrink-0 text-muted-foreground">{label}</dt>
        <dd className="min-w-0 text-right font-medium">{value}</dd>
      </div>)}
    </dl>
    {item.notes && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{item.notes}</p>}
    {item.kind === 'flight' && <p className="text-xs text-muted-foreground">A flight does not record a city visit. Add stays from the city's journal.</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {isAdmin && <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" disabled={journal.busy} onClick={() => setEditing(true)}><Pencil className="h-3 w-3" />{item.trip_id ? 'Edit' : 'Assign to a trip'}</Button>
      {canAttachTrack && <>
        <input
          ref={trackInputRef}
          type="file"
          accept=".kml,.gpx,.csv,application/vnd.google-earth.kml+xml,application/gpx+xml,text/csv"
          className="sr-only"
          aria-label="Upload KML, GPX, or CSV track file"
          onChange={event => { void handleTrackUpload(event.target.files?.[0]); }}
        />
        <Button size="sm" variant="outline" disabled={journal.busy} onClick={() => trackInputRef.current?.click()}>
          {hasTrack ? <Route className="h-3 w-3" /> : <Upload className="h-3 w-3" />}
          {hasTrack ? 'Replace track' : 'Upload track (KML/GPX)'}
        </Button>
        {hasTrack && <Button size="sm" variant="ghost" disabled={journal.busy} onClick={() => { setError(''); journal.saveTrack(item, null).catch(err => setError(err instanceof Error ? err.message : 'Could not clear the track.')); }}>Clear track</Button>}
      </>}
      <Button size="sm" variant="ghost" disabled={journal.busy} onClick={remove}><Trash2 className="h-3 w-3" />Delete</Button>
    </div>}
    {editing && isAdmin && <TravelJournalEditor key={`itinerary-${item.id}`} edit={{ table: 'itinerary', row: item }} journal={journal} onClose={() => setEditing(false)} />}
    {isAdmin && deleteDialog}
  </div>;
}
