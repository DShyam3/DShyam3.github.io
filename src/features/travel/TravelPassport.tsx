import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Plane, Share } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useChoice } from '@/hooks/useChoice';
import { toast } from '@/hooks/use-toast';
import { saveFile } from '@/lib/download';
import { prefersReducedMotion } from '@/lib/motion/springs';
import type { TravelItinerary, TravelTrip } from './journal-types';
import { passportPages, privateIds, type PassportPage } from './passport-model';
import { pagePicture } from './passport-picture';
import { PassportSheet } from './PassportSheet';
import type { AirportCoordsMap } from './travel-routes';
import './TravelPassport.css';

interface TravelPassportProps {
  itinerary: TravelItinerary[];
  trips: TravelTrip[];
  airports: AirportCoordsMap | null;
  onSelectItem: (item: TravelItinerary) => void;
}

const yearName = (page: PassportPage) => page.year ?? 'No date';

/** A booklet with a sticker for every journey taken. It opens at the newest page. */
export function TravelPassport({ itinerary, trips, airports, onSelectItem }: TravelPassportProps) {
  const pages = useMemo(() => passportPages(itinerary, airports), [itinerary, airports]);
  const strip = useRef<HTMLDivElement>(null);
  const [asked, ask] = useChoice<string>('page', /^[1-9]\d{0,3}$/, '');
  const at = Math.min(Number(asked) || pages.length, pages.length);
  const [spread, setSpread] = useState(1);
  const [sharing, setSharing] = useState<number | null>(null);

  // Where the last press sent it, so a second quick press goes on from there and not from where it has got to.
  const heading = useRef<number | null>(null);
  const goTo = (number: number, behavior: ScrollBehavior = prefersReducedMotion() ? 'auto' : 'smooth') => {
    heading.current = number;
    const el = strip.current;
    const page = el?.children[number - 1] as HTMLElement | undefined;
    if (el && page) el.scrollTo({ left: page.offsetLeft - el.offsetLeft, behavior });
  };
  const place = useRef(at);
  place.current = at;
  // One page or two, and the same page still there after a phone is turned on its side.
  useLayoutEffect(() => {
    const el = strip.current;
    if (!el) return;
    const fitted = new ResizeObserver(() => {
      setSpread(Math.max(1, Math.round(el.clientWidth / (el.children[0]?.clientWidth || el.clientWidth))));
      goTo(place.current, 'instant');
    });
    fitted.observe(el);
    return () => fitted.disconnect();
  }, []);

  // A journey added, or moved to another year, changes which page this one is.
  useLayoutEffect(() => goTo(place.current, 'instant'), [pages.length]);

  const resting = useRef(0);
  useEffect(() => () => window.clearTimeout(resting.current), []);
  const settle = () => {
    window.clearTimeout(resting.current);
    // Once it has come to rest, not on every frame of a swipe.
    resting.current = window.setTimeout(() => {
      heading.current = null;
      const el = strip.current;
      const width = el?.children[0]?.clientWidth;
      if (!el || !width) return;
      const number = Math.min(pages.length, Math.round(el.scrollLeft / width) + 1);
      if (number !== place.current && !(spread > 1 && number === place.current - 1 && place.current % 2 === 0)) ask(number === pages.length ? '' : String(number));
    }, 120);
  };

  const first = spread > 1 ? at - (at - 1) % 2 : at;
  const last = Math.min(pages.length, first + spread - 1);
  const turn = (by: 1 | -1) => {
    const from = heading.current ?? first;
    goTo(Math.min(Math.max(1, from - (from - 1) % spread + by * spread), pages.length));
  };
  const page = pages[at - 1]!;
  const years = [...new Set(pages.map(yearName))].reverse();

  return (
    <section aria-label="Passport" className="passport space-y-4 pb-6">
      <div className="flex items-center justify-between gap-2">
        <Button variant="ghost" size="icon" aria-label="Earlier page" disabled={first <= 1} onClick={() => turn(-1)} className="[@media(pointer:coarse)]:size-11"><ChevronLeft aria-hidden="true" /></Button>
        <div className="flex items-center gap-2">
          <Select value={yearName(page)} onValueChange={year => goTo(pages.findIndex(one => yearName(one) === year) + 1)}>
            <SelectTrigger aria-label="Year" className="h-9 w-auto min-w-24 font-bold [@media(pointer:coarse)]:min-h-11"><SelectValue /></SelectTrigger>
            <SelectContent>{years.map(year => <SelectItem key={year} value={year}>{year}</SelectItem>)}</SelectContent>
          </Select>
          <Button variant="ghost" size="icon" aria-label={`Share page ${at}`} onClick={() => setSharing(at)} className="[@media(pointer:coarse)]:size-11"><Share aria-hidden="true" /></Button>
        </div>
        <Button variant="ghost" size="icon" aria-label="Later page" disabled={last >= pages.length} onClick={() => turn(1)} className="[@media(pointer:coarse)]:size-11"><ChevronRight aria-hidden="true" /></Button>
      </div>
      <p role="status" className="sr-only">{last > first ? `Pages ${first} and ${last}` : `Page ${first}`} of {pages.length}</p>

      <div ref={strip} className="passport-pages" onScroll={settle}>
        {pages.map((one, index) => (
          // The pages out of sight are left out of the Tab order, which would otherwise run through every journey.
          <div key={index} className="passport-page" ref={node => { node?.toggleAttribute('inert', index + 1 < first || index + 1 > last); }}>
            <PassportSheet page={one} number={index + 1} onOpen={onSelectItem} />
          </div>
        ))}
        {pages.length % 2 === 1 && <div className="passport-page passport-blank" aria-hidden="true" />}
      </div>

      {sharing !== null && <SharePage page={pages[sharing - 1]!} trips={trips} drawing={() => strip.current?.children[sharing - 1]?.querySelector('svg') ?? null} onClose={() => setSharing(null)} />}
    </section>
  );
}

/** The picture is made before it is asked for: a phone shares only in the same moment as the press. */
function SharePage({ page, trips, drawing, onClose }: { page: PassportPage; trips: TravelTrip[]; drawing: () => SVGSVGElement | null; onClose: () => void }) {
  const toggle = useId();
  const mine = useMemo(() => privateIds(page.stickers.map(({ item }) => item), trips), [page, trips]);
  const [withMine, setWithMine] = useState(false);
  const [picture, setPicture] = useState<{ file: File; url: string } | null>(null);
  const draw = useRef(drawing);
  draw.current = drawing;

  useEffect(() => {
    let left = false;
    let url = '';
    setPicture(null);
    const svg = draw.current();
    if (svg) pagePicture(svg, new Set(withMine ? [] : mine)).then(blob => {
      if (left) return;
      url = URL.createObjectURL(blob);
      setPicture({ file: new File([blob], `passport-${page.year ?? 'page'}.png`, { type: blob.type }), url });
    }).catch(() => { if (!left) toast({ title: 'Could not make the picture.', variant: 'destructive' }); });
    return () => { left = true; if (url) URL.revokeObjectURL(url); };
  }, [mine, withMine, page.year]);

  const share = async () => {
    if (!picture) return;
    const files = [picture.file];
    if (!navigator.canShare?.({ files })) return saveFile(picture.file, picture.file.name);
    try { await navigator.share({ files }); } catch (failure) {
      if ((failure as Error).name !== 'AbortError') saveFile(picture.file, picture.file.name);
    }
  };

  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="max-w-sm" aria-describedby={undefined}>
        <DialogTitle>Share this page</DialogTitle>
        <div className="mx-auto aspect-[2/3] max-h-[50svh] overflow-hidden rounded-xl bg-muted">
          {picture && <img src={picture.url} alt={`Passport page, ${yearName(page)}`} className="h-full w-full object-contain" />}
        </div>
        {mine.length > 0 && <div className="flex min-h-11 items-center justify-between gap-4">
          <Label htmlFor={toggle}>Include {mine.length} private</Label>
          <Switch id={toggle} checked={withMine} onCheckedChange={setWithMine} />
        </div>}
        <Button disabled={!picture} onClick={() => { void share(); }} className="min-h-11"><Share aria-hidden="true" />Share</Button>
      </DialogContent>
    </Dialog>
  );
}

/** The closed booklet, which opens it. */
export function PassportCover({ stickers, onOpen }: { stickers: number; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="flex w-full items-center gap-4 rounded-2xl p-2 text-left hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring">
      <span aria-hidden="true" className="passport-cover flex h-24 w-16 shrink-0 flex-col items-center justify-center">
        <span className="grid size-9 place-items-center rounded-full border-2 border-current"><Plane className="size-4" /></span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xl font-bold">Passport</span>
        <span className="text-sm text-muted-foreground">{stickers.toLocaleString('en-GB')} {stickers === 1 ? 'sticker' : 'stickers'}</span>
      </span>
      <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
    </button>
  );
}
