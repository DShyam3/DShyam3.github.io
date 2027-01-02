import { useId, useMemo, useState } from 'react';
import { Camera, ChevronLeft, ChevronRight, ExternalLink, MapPin, Pencil, Plus, Trash2 } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { citySummary } from './journal-summary';
import { useTravelPhoto, useTravelPhotos } from './journal-media';
import { TravelJournalEditor, type JournalEdit } from './TravelJournalEditor';
import { isMemoryLink, type CityIdentity, type TravelMemory, type TravelVisit } from './journal-types';
import type { JournalController } from './useTravelJournal';
import { countryName } from './journal-flights';
import { OpenName } from './OpenName';

const ALL = '__all';
const FILTER_TRIGGER = 'h-9 min-h-9 px-2 [@media(pointer:coarse)]:min-h-11';

interface Props { city: CityIdentity; journal: JournalController; isAdmin: boolean; legacyVisited: boolean; onOpenCountry: (code: string) => void; onOpenTrip: (id: string) => void }

function Photo({ memory, url, loading, onOpen }: { memory: TravelMemory; url?: string; loading: boolean; onOpen: () => void }) {
  const [failed, setFailed] = useState<string>();
  return <button type="button" onClick={event => { event.currentTarget.focus({ preventScroll: true }); onOpen(); }} className="w-full overflow-hidden rounded-xl border border-border bg-muted text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`Open photo: ${memory.title}`}>
    {url && failed !== url ? <img src={url} onError={() => setFailed(url)} alt={memory.title} loading="lazy" className="aspect-square w-full object-cover" /> : <span className="flex aspect-square items-center justify-center gap-2 text-xs text-muted-foreground"><Camera className="h-4 w-4" />{loading ? 'Loading photo…' : 'Photo unavailable'}</span>}
    <span className="block p-2 text-xs break-words">{memory.title}</span>
  </button>;
}

function PhotoView({ album, index, onSelect, onClose }: {
  album: TravelMemory[];
  index: number;
  onSelect: (id: string) => void;
  onClose: () => void;
}) {
  const memory = album[index];
  const { url, loading } = useTravelPhoto(memory.photo_path);
  const [failed, setFailed] = useState<string>();
  const move = (step: number) => onSelect(album[(index + step + album.length) % album.length].id);

  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="!w-screen !max-w-none h-dvh !max-h-dvh !rounded-none border-0 sm:pb-4"
      onKeyDown={event => {
        if (album.length < 2 || event.altKey || event.ctrlKey || event.metaKey) return;
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault();
          move(event.key === 'ArrowLeft' ? -1 : 1);
        }
      }}>
      <div className="flex h-[calc(100dvh-5rem)] min-w-0 flex-col gap-4">
        <div className="grid min-h-0 flex-1 place-items-center">
          {url && failed !== url
            ? <img key={url} src={url} alt={memory.title} className="h-full min-h-0 w-full object-contain" onError={() => setFailed(url)} />
            : <p role="status" className="text-sm text-muted-foreground">{loading ? 'Loading photo…' : 'This photo could not be loaded.'}</p>}
        </div>
        <div className="mx-auto flex w-full max-w-4xl items-center gap-3">
          {album.length > 1 && <Button size="icon" variant="outline" aria-label="Previous photo" onClick={() => move(-1)}><ChevronLeft aria-hidden="true" /></Button>}
          <DialogHeader className="max-h-[24dvh] min-w-0 flex-1 overflow-y-auto break-words text-center sm:text-center" aria-live="polite" aria-atomic="true">
            <DialogTitle className="text-base">{memory.title}</DialogTitle>
            <DialogDescription>{index + 1} of {album.length} · {memory.city_name}{memory.body && <span className="mt-1 block whitespace-pre-wrap">{memory.body}</span>}</DialogDescription>
          </DialogHeader>
          {album.length > 1 && <Button size="icon" variant="outline" aria-label="Next photo" onClick={() => move(1)}><ChevronRight aria-hidden="true" /></Button>}
        </div>
      </div>
    </DialogContent>
  </Dialog>;
}

export function TravelJournalPanel({ city, journal, isAdmin, legacyVisited, onOpenCountry, onOpenTrip }: Props) {
  const id = useId();
  const [tab, setTab] = useState('Overview');
  const [edit, setEdit] = useState<JournalEdit | null>(null);
  const [photoId, setPhotoId] = useState<string | null>(null);
  const [visitFilter, setVisitFilter] = useState('');
  const [tripFilter, setTripFilter] = useState('');
  const [error, setError] = useState('');
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const visits = journal.data.visits.filter(visit => visit.city_key === city.city_key).sort((a, b) => (b.start_date ?? '').localeCompare(a.start_date ?? ''));
  const memories = journal.data.memories.filter(memory => memory.city_key === city.city_key).sort((a, b) => a.sort_order - b.sort_order || b.created_at.localeCompare(a.created_at));
  const summary = citySummary(journal.data.visits, city.city_key, journal.data.trips);
  const favourites = memories.filter(memory => memory.kind === 'favourite');
  const photos = memories.filter(memory => memory.kind === 'photo');
  const notes = memories.filter(memory => memory.kind === 'note');
  const cover = photos.find(memory => memory.is_cover);
  // A filter whose trip or visit no longer has photos here falls back to all,
  // rather than holding an empty album behind a blank menu.
  const activeTrip = photos.some(memory => memory.trip_id === tripFilter) ? tripFilter : '';
  const activeVisit = visits.some(visit => visit.id === visitFilter) ? visitFilter : '';
  const selectedPhotos = photos.filter(memory => (!activeVisit || memory.visit_id === activeVisit) && (!activeTrip || memory.trip_id === activeTrip));
  const album = tab === 'Photos' ? selectedPhotos : photos;
  const photoIndex = photoId ? album.findIndex(memory => memory.id === photoId) : -1;
  const visiblePhotoPaths = useMemo(() => {
    if (tab === 'Overview') {
      return [cover?.photo_path, ...photos.slice(0, 4).map(memory => memory.photo_path)];
    }
    if (tab === 'Photos') {
      return selectedPhotos.map(memory => memory.photo_path);
    }
    return [];
  }, [tab, cover, photos, selectedPhotos]);
  const { urls: photoUrls, loading: photosLoading } = useTravelPhotos(visiblePhotoPaths);

  function removeMemory(memory: TravelMemory) {
    askDelete({ name: memory.title, description: 'Remove this memory? Its image stays in private storage but leaves backups.', onConfirm: async () => { try { await journal.remove('memories', memory); } catch { setError('Could not remove this memory. Please try again.'); } } });
  }
  function removeVisit(visit: TravelVisit) {
    askDelete({ name: `${city.city_name} visit`, description: 'Remove this visit? Detach linked memories first.', onConfirm: async () => { try { await journal.remove('visits', visit); } catch { setError('Could not remove this visit. Check for linked memories, then try again.'); } } });
  }

  const memoryItem = (memory: TravelMemory) => {
    const link = memory.link_url && isMemoryLink(memory.link_url) ? memory.link_url : undefined;
    const local = link?.startsWith('/');
    return <article key={memory.id} className="space-y-2 rounded-xl border border-border/60 bg-background/40 p-3">
      <div className="flex items-start justify-between gap-2"><div className="min-w-0"><h3 className="text-sm font-medium break-words">{memory.title}</h3>{memory.category && <p className="text-xs text-muted-foreground">{memory.category}</p>}</div>{isAdmin && <span className="text-xs text-muted-foreground">{memory.is_public ? 'Published' : 'Private'}</span>}</div>
      {memory.body && <p className="text-sm whitespace-pre-wrap break-words">{memory.body}</p>}
      {link && <a href={link} target={local ? undefined : '_blank'} rel={local ? undefined : 'noopener noreferrer'} className="inline-flex items-center gap-1 text-xs underline underline-offset-4">Related place or memory <ExternalLink className="h-3 w-3" /></a>}
      {memory.visit_id && <p className="text-xs text-muted-foreground">Visit: {visits.find(visit => visit.id === memory.visit_id)?.start_date ?? 'Dates not recorded'}</p>}
      {isAdmin && <div className="flex gap-1"><Button size="sm" variant="ghost" disabled={journal.busy} onClick={() => setEdit({ table: 'memories', row: memory, city })}><Pencil className="h-3 w-3" />Edit</Button><Button size="sm" variant="ghost" disabled={journal.busy} onClick={() => removeMemory(memory)} aria-label={`Delete ${memory.title}`}><Trash2 className="h-3 w-3" /></Button></div>}
    </article>;
  };

  return <div className="space-y-4">
    <header className="space-y-2"><h2 className="text-xl font-semibold">{city.city_name}</h2><OpenName className="text-sm" onOpen={() => onOpenCountry(city.country_code)}>{countryName(city.country_code)}</OpenName><p className="text-sm text-muted-foreground">{summary.count === 0 && legacyVisited ? 'Visited · dates not recorded' : `${summary.count} recorded ${summary.count === 1 ? 'visit' : 'visits'}`}</p>{summary.first && <p className="text-xs text-muted-foreground">First recorded: {summary.first} · Latest: {summary.last ?? summary.first}</p>}<p className="text-xs text-muted-foreground">Earlier travel may be undated. This is a record of confirmed visits, not a lifetime total.</p></header>
    {journal.loading && <p role="status" className="text-sm text-muted-foreground">Loading your journal…</p>}
    {journal.error ? <div role="alert" className="space-y-2 text-sm"><p>Could not load the travel journal.</p><Button variant="outline" size="sm" onClick={() => { void journal.refresh(); }}>Try again</Button></div> : null}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex flex-wrap gap-1" role="tablist" aria-label="City journal sections">{['Overview', 'Visits', 'Favourites', 'Photos'].map((value, index, tabs) => <Button key={value} id={`${id}-${value}`} aria-controls={`${id}-panel`} role="tab" aria-selected={tab === value} tabIndex={tab === value ? 0 : -1} variant={tab === value ? 'secondary' : 'ghost'} size="sm" onClick={() => setTab(value)} onKeyDown={event => { const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : undefined; if (next !== undefined) { event.preventDefault(); setTab(tabs[next]); document.getElementById(`${id}-${tabs[next]}`)?.focus(); } }}>{value}</Button>)}</div>
    <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${tab}`} className="space-y-4">
      {tab === 'Overview' && <>
        {cover && <Photo memory={cover} url={cover.photo_path ? photoUrls?.get(cover.photo_path) : undefined} loading={photosLoading} onOpen={() => setPhotoId(cover.id)} />}
        {notes.length > 0 ? notes.map(memoryItem) : <p className="text-sm text-muted-foreground">No city memories recorded yet.</p>}
        {isAdmin && <Button size="sm" variant="outline" disabled={journal.busy || Boolean(journal.error)} onClick={() => setEdit({ table: 'memories', city, kind: 'note' })}><Plus className="h-3 w-3" />Add a memory</Button>}
        {favourites.length > 0 && <><h3 className="readout-label pt-2">Favourite places</h3>{favourites.slice(0, 3).map(memoryItem)}</>}
        {photos.length > 0 && <><h3 className="readout-label pt-2">Moments here</h3><div className="grid grid-cols-2 gap-2">{photos.slice(0, 4).map(memory => <Photo key={memory.id} memory={memory} url={memory.photo_path ? photoUrls?.get(memory.photo_path) : undefined} loading={photosLoading} onOpen={() => setPhotoId(memory.id)} />)}</div></>}
      </>}
      {tab === 'Visits' && <>
        {isAdmin && <Button size="sm" variant="outline" disabled={journal.busy || Boolean(journal.error)} onClick={() => setEdit({ table: 'visits', city })}><Plus className="h-3 w-3" />Add visit</Button>}
        {visits.length === 0 && <p className="text-sm text-muted-foreground">Dates not recorded. Add a stay or day visit when you know it; airport connections do not count.</p>}
        {visits.map(visit => <article key={visit.id} className="space-y-2 rounded-xl border border-border/60 p-3"><div className="flex items-center gap-2"><MapPin className="h-3 w-3 shrink-0" /><h3 className="text-sm font-medium">{visit.start_date ?? 'Dates not recorded'}{visit.end_date && visit.end_date !== visit.start_date ? ` – ${visit.end_date}` : ''}</h3></div><p className="text-xs text-muted-foreground">{visit.status}{isAdmin ? ` · ${visit.is_public ? 'Published' : 'Private'}` : ''}</p>{/* A trip this reader may not see is not hinted at. */}{journal.data.trips.filter(trip => trip.id === visit.trip_id).map(trip => <OpenName key={trip.id} className="block text-xs" onOpen={() => onOpenTrip(trip.id)}>{trip.title}</OpenName>)}{visit.notes && <p className="text-sm whitespace-pre-wrap break-words">{visit.notes}</p>}{isAdmin && <div className="flex gap-1"><Button size="sm" variant="ghost" disabled={journal.busy} onClick={() => setEdit({ table: 'visits', row: visit, city })}>Edit</Button><Button size="sm" variant="ghost" disabled={journal.busy} onClick={() => removeVisit(visit)} aria-label={`Delete visit ${visit.start_date ?? 'without dates'}`}><Trash2 className="h-3 w-3" /></Button></div>}</article>)}
      </>}
      {tab === 'Favourites' && <>{isAdmin && <Button size="sm" variant="outline" disabled={journal.busy || Boolean(journal.error)} onClick={() => setEdit({ table: 'memories', city, kind: 'favourite' })}><Plus className="h-3 w-3" />Add favourite</Button>}{favourites.length > 0 ? favourites.map(memoryItem) : <p className="text-sm text-muted-foreground">Save the places and experiences you would come back for.</p>}</>}
      {tab === 'Photos' && <>
        {isAdmin && <Button size="sm" variant="outline" disabled={journal.busy || Boolean(journal.error)} onClick={() => setEdit({ table: 'memories', city, kind: 'photo' })}><Camera className="h-3 w-3" />Add photo</Button>}
        {journal.data.trips.some(trip => photos.some(memory => memory.trip_id === trip.id)) && <label className="block space-y-2 text-xs">Filter album by trip<Select value={activeTrip || ALL} onValueChange={value => setTripFilter(value === ALL ? '' : value)}><SelectTrigger aria-label="Filter album by trip" className={FILTER_TRIGGER}><SelectValue /></SelectTrigger><SelectContent><SelectItem value={ALL}>All trips</SelectItem>{journal.data.trips.filter(trip => photos.some(memory => memory.trip_id === trip.id)).map(trip => <SelectItem key={trip.id} value={trip.id}>{trip.title}</SelectItem>)}</SelectContent></Select></label>}
        {visits.length > 0 && <label className="block space-y-2 text-xs">Filter album by visit<Select value={activeVisit || ALL} onValueChange={value => setVisitFilter(value === ALL ? '' : value)}><SelectTrigger aria-label="Filter album by visit" className={FILTER_TRIGGER}><SelectValue /></SelectTrigger><SelectContent><SelectItem value={ALL}>All visits</SelectItem>{visits.map(visit => <SelectItem key={visit.id} value={visit.id}>{visit.start_date ?? 'Dates not recorded'} · {visit.status}</SelectItem>)}</SelectContent></Select></label>}
        {selectedPhotos.length === 0 && <p className="text-sm text-muted-foreground">No photos in this album yet.</p>}
        <div className="grid grid-cols-2 gap-2">{selectedPhotos.map(memory => <div key={memory.id} className="space-y-1"><Photo memory={memory} url={memory.photo_path ? photoUrls?.get(memory.photo_path) : undefined} loading={photosLoading} onOpen={() => setPhotoId(memory.id)} />{isAdmin && <div className="flex gap-1"><Button size="sm" variant="ghost" disabled={journal.busy} onClick={() => setEdit({ table: 'memories', row: memory, city })}>Edit</Button><Button size="sm" variant="ghost" disabled={journal.busy} onClick={() => removeMemory(memory)} aria-label={`Delete ${memory.title}`}><Trash2 className="h-3 w-3" /></Button></div>}</div>)}</div>
      </>}
    </div>
    {edit && isAdmin && <TravelJournalEditor key={`${edit.table}-${edit.row?.id ?? ('kind' in edit ? edit.kind : 'new')}`} edit={edit} journal={journal} cities={[city]} onClose={() => setEdit(null)} />}
    {photoIndex >= 0 && <PhotoView album={album} index={photoIndex} onSelect={setPhotoId} onClose={() => setPhotoId(null)} />}
    {isAdmin && deleteDialog}
  </div>;
}
