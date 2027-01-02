import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Copy, Download, Share } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { PillCardContent } from '@/components/ui/pill-card';
import { Sheet, SheetTitle } from '@/components/ui/sheet';
import { canonicalMerchantName } from '@/lib/finance/merchant';
import { toISODate } from '@/lib/finance/dates';
import { formatDayMonth } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { formatGBP } from '../../utils/calculations';
import { FIGURE, LINK } from '../ui';
import { useThings } from './context';
import { MonthBars, PairBars, PRESS, ShareBar, ThingFace, ThingLink } from './pieces';
import { SafeCardBody } from './SafeCardBody';
import { ThingEdits } from './ThingEdits';
import { keyOf, money, splitKey, type ThingKey, type ThingView } from './things';
import { useThingExport } from './useThingExport';

/** Payments listed in a card before the page takes over. */
const LISTED = 4;

/** The open card: the newest thing in the trail, with the ones before it a press away. */
export function ThingCard({ trail, ready, onBack }: { trail: readonly ThingKey[]; ready: boolean; onBack: (steps: number) => void }) {
  const thing = trail[trail.length - 1];
  const heading = useRef<HTMLHeadingElement>(null);
  const opened = useRef(false);
  useEffect(() => {
    // The first card is focused by the dialog as it opens; each one after replaces what was in it.
    if (thing && opened.current) {
      heading.current?.closest('.app-scroll')?.scrollTo(0, 0);
      heading.current?.focus({ preventScroll: true });
    }
    opened.current = thing !== undefined;
  }, [thing, ready]);

  return (
    <Sheet open={thing !== undefined} onOpenChange={open => { if (!open) onBack(trail.length); }}>
      <PillCardContent
        aria-describedby={undefined}
        onOpenAutoFocus={e => { e.preventDefault(); heading.current?.focus({ preventScroll: true }); }}
        // Escape goes back one card, as the browser's Back does; the cross closes them all.
        onEscapeKeyDown={e => { if (trail.length > 1) { e.preventDefault(); onBack(1); } }}
      >
        {thing && ready && <ThingBody key={thing} thing={thing} trail={trail} onBack={onBack} heading={heading} />}
        {thing && !ready && (
          <div className="flex flex-col gap-2">
            <SheetTitle ref={heading} tabIndex={-1} className="text-base font-bold outline-none">Not loaded yet</SheetTitle>
            <p className="text-sm text-muted-foreground">This opens once your figures have loaded.</p>
          </div>
        )}
      </PillCardContent>
    </Sheet>
  );
}

function ThingBody({ thing, trail, onBack, heading }: {
  thing: ThingKey;
  trail: readonly ThingKey[];
  onBack: (steps: number) => void;
  heading: React.RefObject<HTMLHeadingElement>;
}) {
  const { links, openThing } = useThings();
  // Opened from a month's card, a thing starts on that month.
  const [month, setMonth] = useState<string | undefined>(() => {
    const from = splitKey(trail[trail.length - 2]);
    return from?.kind === 'month' ? from.id : undefined;
  });
  const today = toISODate(new Date());
  const { kind } = splitKey(thing)!;
  const view = links().view(thing, month);
  const name = view?.name ?? links().brief(thing)?.name ?? 'No longer here';

  return (
    // One box, so the card's own spacing and the room for its close button fall on the first line only.
    <div className="flex min-w-0 flex-col gap-4 !pr-0">
      <div className="flex min-w-0 flex-col gap-4 pr-10">
        {trail.length > 1 && <Trail trail={trail} onBack={onBack} />}
        <div className="flex min-w-0 items-center gap-3">
          <ThingFace thing={thing} className="size-12 text-base" />
          <div className="flex min-w-0 flex-col">
            <SheetTitle ref={heading} tabIndex={-1} className="font-mono text-base font-bold outline-none [overflow-wrap:anywhere]">{name}</SheetTitle>
            {view && (
              <p aria-live="polite" className="flex flex-wrap items-baseline gap-x-2">
                <span className={cn(FIGURE, 'text-2xl', view.bad && 'text-destructive')}>{view.figure}</span>
                <span className="text-sm text-muted-foreground">{view.note}</span>
              </p>
            )}
          </div>
        </div>
      </div>

      {kind === 'safe' ? <SafeCardBody />
        : !view ? <p className="text-sm text-muted-foreground">It has been deleted, or has not loaded yet.</p>
        : <ThingDetails thing={thing} view={view} today={today} onPick={kind === 'month' ? next => openThing(keyOf('month', next), true) : setMonth} onGone={() => onBack(1)} />}
    </div>
  );
}

const nothing = () => {};

/** All of a card under its name and figure. */
export function ThingDetails({ thing, view, today, onPick = nothing, onGone = nothing }: { thing: ThingKey; view: ThingView; today: string; onPick?: (month: string) => void; onGone?: () => void }) {
  const { bars, share, parts, payments } = view;
  const { kind } = splitKey(thing)!;
  const scope = bars?.on ?? '';
  const [expandedFor, setExpandedFor] = useState<string | null>(null);
  const showAllPayments = expandedFor === scope;
  const shownPayments = showAllPayments ? payments : payments.slice(0, LISTED);
  return (
    <>
      {share && <ShareBar {...share} />}
      {bars && <MonthBars bars={bars} today={today} onPick={onPick} />}
      {parts && <PayParts parts={parts} />}
      {view.stats && view.stats.length > 0 && (
        <dl className="grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-2">
          {view.stats.map(stat => (
            <div key={stat.label} className="flex min-w-0 flex-col gap-1 rounded-xl bg-well px-3 py-2">
              <dt className="truncate text-xs text-muted-foreground">{stat.label}</dt>
              <dd className="truncate text-sm font-bold tabular-nums">{stat.value}</dd>
              {stat.sub && <dd className="truncate text-xs tabular-nums text-muted-foreground">{stat.sub}</dd>}
            </div>
          ))}
        </dl>
      )}
      {view.lists?.map(list => <ListOf key={list.title} {...list} />)}
      {view.more && <p className="text-xs tabular-nums text-muted-foreground">{view.more}</p>}
      <ThingEdits thing={thing} onGone={onGone} />
      {view.links.length > 0 && (
        <div role="group" aria-label="Goes with" className="grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-2">
          {view.links.map(key => <ThingLink key={key} thing={key} />)}
        </div>
      )}
      {payments.length > 0 && (
        <div className="flex flex-col gap-1">
          <ul className="flex flex-col">
            {shownPayments.map(id => <li key={id}><PaymentRow id={id} byDate={kind === 'shop' || kind === 'bill'} /></li>)}
          </ul>
          {payments.length > LISTED && (
            <button
              type="button"
              aria-expanded={showAllPayments}
              onClick={() => setExpandedFor(current => (current === scope ? null : scope))}
              className={cn('min-h-11 self-start rounded-lg px-2 text-xs font-medium text-muted-foreground', PRESS)}
            >
              {showAllPayments ? 'Show fewer payments' : `Show all ${payments.length} payments`}
            </button>
          )}
        </div>
      )}
      {view.also && <Link to={view.also.to} className={cn(LINK, 'self-start')}>{view.also.label} →</Link>}
      <div className="flex items-center gap-2">
        {/* An ordinary link, so Back from the page returns to this card. */}
        <Button asChild variant="outline" className="h-11 min-w-0 flex-1"><Link to={view.page.to}><span className="truncate">{view.page.label}</span></Link></Button>
        <ExportMenu thing={thing} view={view} />
      </div>
    </>
  );
}

/** Where this card was reached from. */
function Trail({ trail, onBack }: { trail: readonly ThingKey[]; onBack: (steps: number) => void }) {
  const { links } = useThings();
  const from = Math.max(0, trail.length - 6);
  return (
    <nav aria-label="Back to" className="-my-1 -ml-2 flex items-center">
      {trail.slice(from, -1).map((key, i) => (
        <span key={i} className="flex items-center">
          <button
            type="button"
            onClick={() => onBack(trail.length - 1 - (from + i))}
            aria-label={`Back to ${links().brief(key)?.name ?? 'the card before'}`}
            className={cn('grid size-11 place-items-center rounded-full', PRESS)}
          >
            <ThingFace thing={key} className="size-7 text-xs" />
          </button>
          <ChevronRight aria-hidden="true" className="size-3 text-muted-foreground" />
        </span>
      ))}
    </nav>
  );
}

const PART_FILL: Record<NonNullable<ThingView['parts']>[number]['key'], string> = {
  net: 'bg-chart-2', tax: 'bg-chart-5', ni: 'bg-chart-4', pension: 'bg-chart-1', loan: 'bg-muted-foreground', other: 'bg-input',
};

/** Where a payslip's pay went, as one bar and the lines it is made of. */
function PayParts({ parts }: { parts: NonNullable<ThingView['parts']> }) {
  const { openThing } = useThings();
  return (
    <div className="flex flex-col gap-2">
      <span aria-hidden="true" className="flex h-9 gap-px overflow-hidden rounded-xl">
        {parts.filter(p => p.pct > 0).map(p => <span key={p.key} className={PART_FILL[p.key]} style={{ width: `${p.pct}%` }} />)}
      </span>
      <ul className="text-sm">
        {parts.map(({ key, label, amount, share, to }) => {
          const inside = (
            <>
              <span aria-hidden="true" className={cn('size-3 shrink-0 rounded', PART_FILL[key])} />
              <span className="min-w-0 flex-1 truncate text-left">{label}</span>
              {share && <span className="text-muted-foreground">{share}</span>}
              <span className="font-bold">{money(amount)}</span>
              <ChevronRight aria-hidden="true" className={cn('size-4 text-muted-foreground', !to && 'invisible')} />
            </>
          );
          const line = 'flex min-h-11 w-full items-center gap-3 rounded-lg px-2 tabular-nums';
          return <li key={key}>{to ? <button type="button" onClick={() => openThing(to)} className={cn(line, PRESS)}>{inside}</button> : <span className={line}>{inside}</span>}</li>;
        })}
      </ul>
    </div>
  );
}

/** A few things a month came down to, each opening its own card. */
function ListOf({ title, rows }: NonNullable<ThingView['lists']>[number]) {
  const { openThing } = useThings();
  const most = Math.max(...rows.flatMap(row => [row.amount, row.usual ?? 0]));
  return (
    <section aria-label={title} className="flex min-w-0 flex-col gap-1">
      <h3 className="text-sm font-bold">{title}</h3>
      <ul className="-mx-2">
        {rows.map(({ thing, name, amount, note, usual }) => (
          <li key={thing}>
            <button type="button" onClick={() => openThing(thing)} className={cn('flex min-h-12 w-full min-w-0 items-start gap-3 rounded-xl px-2 py-2 text-sm', PRESS)}>
              <ThingFace thing={thing} className="size-8" />
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex items-baseline justify-between gap-3">
                  <b className="min-w-0 [overflow-wrap:anywhere]">{name}</b>
                  <b className="shrink-0 tabular-nums">{money(amount)}</b>
                </span>
                {usual !== undefined && <PairBars now={amount} before={usual} most={most} />}
                <span className="text-xs tabular-nums text-muted-foreground">{note}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One payment in a card. Where every row is the same shop, the date is what tells them apart. */
export function PaymentRow({ id, byDate }: { id: string; byDate?: boolean }) {
  const { links, openThing } = useThings();
  const tx = links().payment(id);
  if (!tx) return null;
  const day = formatDayMonth(tx.date, { withYear: tx.date.slice(0, 4) !== toISODate(new Date()).slice(0, 4) });
  const name = canonicalMerchantName(tx.merchant || tx.name);
  return (
    <button type="button" onClick={() => openThing(keyOf('payment', id))} className={cn('-mx-2 flex min-h-12 w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-1 text-sm', PRESS)}>
      {!byDate && <ThingFace thing={keyOf('payment', id)} />}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium">{byDate ? day : name}</span>
        <span className="truncate text-xs text-muted-foreground">{byDate ? tx.category : day}</span>
      </span>
      <span className={cn('shrink-0 font-bold tabular-nums', tx.amount < 0 && 'text-positive')}>{tx.amount < 0 && '+'}{formatGBP(Math.abs(tx.amount))}</span>
    </button>
  );
}

function ExportMenu({ thing, view }: { thing: ThingKey; view: ThingView }) {
  const { rows, save, copy } = useThingExport(thing, view);
  if (rows === null) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0" aria-label={`Save or copy ${view.name}`}><Share aria-hidden="true" /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem className="min-h-11 gap-2" onClick={save}><Download className="size-4" aria-hidden="true" />Save as a spreadsheet file</DropdownMenuItem>
        <DropdownMenuItem className="min-h-11 gap-2" onClick={() => void copy()}><Copy className="size-4" aria-hidden="true" />Copy to paste in a sheet</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
