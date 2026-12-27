import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Plus } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { useToast } from '@/hooks/use-toast';
import { toISODate } from '@/lib/finance/dates';
import { membershipDate } from '@/lib/finance/membership-date';
import { membershipFees, type MembershipFee } from '@/lib/finance/membership-fees';
import type { Membership } from '@/lib/finance/types';
import { formatDayMonth } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { useFinanceData } from '../FinanceDataContext';
import { editedFields } from '../save-safety';
import { useThings } from '../next/links/context';
import { shopKey } from '../next/links/things';
import { KINDS, MembershipSheet } from '../next/memberships/MembershipSheet';
import { CARD, FIGURE, OpenRow } from '../next/ui';
import { formatGBP, formatWholeGBP } from '../utils/calculations';
import { MerchantAvatar } from './MerchantAvatar';

const pounds = (amount: number) => (Number.isInteger(amount) ? formatWholeGBP(amount) : formatGBP(amount));
const percent = (share: number) => (share < 1 ? '<1%' : `${Math.round(share)}%`);

/** A table's columns, once the card is wide enough for one: logo, name, type, tier, use, date, bar, share, fee. */
const COLUMNS = '[@container(min-width:54rem)]:grid [@container(min-width:54rem)]:grid-cols-[2.25rem_minmax(0,1.6fr)_4rem_minmax(0,1.2fr)_minmax(0,1.6fr)_8.5rem_3rem_2.25rem_var(--fee)] [@container(min-width:54rem)]:items-center [@container(min-width:54rem)]:gap-x-3';

/** Every scheme and club held, dearest first. */
export default function MembershipsSection() {
  const { memberships, setMemberships, saveDataToSupabase, currentLoadGenerations, fetchSupabaseData } = useFinanceData();
  const { toast } = useToast();
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const [open, setOpen] = useState<readonly string[]>([]);
  const section = useRef<HTMLElement>(null);
  const { hash } = useLocation();
  // A renewal reminder on Today lands here.
  useEffect(() => { if (hash === '#memberships') section.current?.scrollIntoView({ block: 'start' }); }, [hash]);
  const [saving, setSaving] = useState(false);
  const [sheet, setSheet] = useState<{ membership?: Membership; id: string; open: boolean; key: number }>({ id: '', open: false, key: 0 });
  const show = (membership?: Membership) => {
    // One id for the whole time the card is open, so an add tried twice is still one membership.
    const id = membership?.id ?? `m_${Date.now()}`;
    setSheet(now => ({ membership, id, open: true, key: now.key + 1 }));
  };
  // By its key: a save that ends late closes its own card, not one opened since.
  const close = (key: number) => setSheet(now => (now.key === key ? { ...now, open: false } : now));
  const { total, free, rows } = membershipFees(memberships);

  /** `builtAt` is the load `updated` was made from. */
  const save = async (updated: Membership[], done: string, builtAt: ReturnType<typeof currentLoadGenerations>, card?: number): Promise<void> => {
    if (saving) return;
    setSaving(true);
    try {
      const saved = await saveDataToSupabase('accounts', { memberships: updated }, builtAt);
      // Another device's list may have loaded meanwhile, and it knows better than this one.
      if (!saved || currentLoadGenerations().finance_memberships !== builtAt.finance_memberships) await fetchSupabaseData({ skipStaticReference: true });
      else setMemberships(current => (current === memberships ? updated : current));
      // A failed save has its own message, and the card stays open to try again.
      if (!saved) return;
      if (card !== undefined) close(card);
      toast({ title: done });
    } finally {
      setSaving(false);
    }
  };

  const store = (fields: Omit<Membership, 'id'>) => {
    const { membership, id, key } = sheet;
    const held = memberships.some(m => m.id === id);
    if (membership && !held) {
      toast({ title: 'Membership no longer there', description: 'It was deleted while this was open.', variant: 'destructive' });
      return;
    }
    // Only what was changed here, over the membership as it is now.
    const changed = membership ? editedFields<Omit<Membership, 'id'>>(membership, fields) : fields;
    void save(
      held ? memberships.map(m => (m.id === id ? { ...m, ...changed } : m)) : [...memberships, { ...fields, id }],
      membership ? 'Membership saved' : 'Membership added',
      currentLoadGenerations(),
      key,
    );
  };

  return (
    <section
      ref={section}
      aria-labelledby="memberships"
      className={cn(CARD, 'min-w-0 p-4 [container-type:inline-size] sm:p-6')}
      // One width for every fee, so the figures and the bars line up. The type is one width too.
      style={{ '--fee': `${Math.max(4, ...rows.map(r => pounds(r.membership.annualFee).length))}ch` } as CSSProperties}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id="memberships" className="text-base font-semibold">Memberships</h3>
          {rows.length > 0 ? (
            <>
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className={cn(FIGURE, 'text-2xl')}>{pounds(total)}</span>
                <span className="text-sm text-muted-foreground">a year</span>
              </p>
              <p className="text-xs text-muted-foreground">{rows.length} held, {free === rows.length ? 'all' : free || 'none'} free</p>
            </>
          ) : <p className="text-sm text-muted-foreground">None added yet</p>}
        </div>
        <Button variant="outline" aria-label="Add membership" onClick={() => show()}><Plus aria-hidden="true" />Add</Button>
      </div>
      {rows.length > 0 && (
        <>
          <div aria-hidden="true" className={cn(COLUMNS, 'hidden border-b border-border pb-2 pr-7 pt-3 text-sm text-muted-foreground [&>span]:text-xs')}>
            <span className="col-span-2">Name</span><span>Type</span><span>Tier or points</span><span>Used for</span><span>Renews or runs out</span>
            <span className="col-span-2 text-right">Of all fees</span><span className="text-right">Fee</span>
          </div>
          <ul className="-mb-2 pt-2 [@container(min-width:54rem)]:pt-0">
            {rows.map(row => {
              const { id } = row.membership;
              return (
                <OpenRow
                  key={id}
                  open={open.includes(id)}
                  onToggle={() => setOpen(now => (now.includes(id) ? now.filter(o => o !== id) : [...now, id]))}
                  face={<Face row={row} open={open.includes(id)} />}
                >
                  <Details
                    row={row}
                    saving={saving}
                    onEdit={() => show(row.membership)}
                    onDelete={() => {
                      // Read now, not on the yes: a load in between makes this list the older one.
                      const builtAt = currentLoadGenerations();
                      askDelete({
                        name: row.membership.name,
                        // Not awaited: after a timeout the reload waits 30 s, and the dialog would stay locked.
                        onConfirm: () => { void save(memberships.filter(m => m.id !== id), 'Membership deleted', builtAt); },
                      });
                    }}
                  />
                </OpenRow>
              );
            })}
          </ul>
        </>
      )}
      <MembershipSheet key={sheet.key} membership={sheet.membership} open={sheet.open} onOpenChange={next => { if (!next) close(sheet.key); }} onSave={store} saving={saving} />
      {deleteDialog}
    </section>
  );
}

/** A row closed: two lines at most, and all of its words once open. */
function Face({ row: { membership: m, share }, open }: { row: MembershipFee; open: boolean }) {
  const words = cn('[overflow-wrap:anywhere]', !open && 'line-clamp-2');
  const today = toISODate(new Date());
  const date = membershipDate(m.renewsOn, share > 0, today);
  const word = date?.ranOut ? 'Ran out' : share > 0 ? 'Renews' : 'Runs out';
  // The year only where the day and month alone could be taken for the coming one.
  const day = date && formatDayMonth(date.on, { withYear: date.ranOut || date.on >= `${Number(today.slice(0, 4)) + 1}${today.slice(4)}` });
  return (
    <span className={cn(COLUMNS, 'flex items-center gap-3 text-sm')}>
      <MerchantAvatar merchant={m.name} />
      <span className="flex min-w-0 flex-1 flex-col">
        <b className={words}>{m.name}</b>
        <span className={cn(words, 'text-xs text-muted-foreground [@container(min-width:54rem)]:hidden')}>{KINDS[m.type]}{m.status && ` · ${m.status}`}</span>
        {date && <span className="text-xs text-muted-foreground [@container(min-width:54rem)]:hidden">{word} <span className="whitespace-nowrap">{day}</span></span>}
      </span>
      <span className="hidden text-xs [@container(min-width:54rem)]:block">{KINDS[m.type]}</span>
      <span className="hidden text-xs [@container(min-width:54rem)]:block"><span className={words}>{m.status}</span></span>
      <span className="hidden text-xs text-muted-foreground [@container(min-width:54rem)]:block"><span className={words}>{m.useCase}</span></span>
      <span className="hidden text-xs tabular-nums [@container(min-width:54rem)]:block">{date && <><span className={cn(!date.ranOut && 'sr-only')}>{word} </span><span className="whitespace-nowrap">{day}</span></>}</span>
      {share > 0 ? (
        // Fee over share on the narrowest phone; then share, fee and a bar under both; then three columns.
        <span className="flex shrink-0 flex-col items-end tabular-nums [@container(min-width:19rem)]:grid [@container(min-width:19rem)]:w-[calc(var(--fee)+2.75rem)] [@container(min-width:19rem)]:grid-cols-[1fr_auto] [@container(min-width:19rem)]:items-baseline [@container(min-width:19rem)]:gap-y-1 [@container(min-width:54rem)]:contents">
          <b className="[@container(min-width:19rem)]:col-start-2 [@container(min-width:19rem)]:row-start-1 [@container(min-width:54rem)]:col-start-9 [@container(min-width:54rem)]:text-right">{pounds(m.annualFee)}<span className="sr-only"> a year,</span></b>
          <span className="text-xs text-muted-foreground [@container(min-width:19rem)]:row-start-1 [@container(min-width:54rem)]:col-start-8 [@container(min-width:54rem)]:text-right">{percent(share)}<span className="sr-only"> of all fees</span></span>
          <span aria-hidden="true" className="hidden h-2 overflow-hidden rounded-full bg-muted [@container(min-width:19rem)]:col-span-2 [@container(min-width:19rem)]:block [@container(min-width:54rem)]:col-span-1 [@container(min-width:54rem)]:col-start-7 [@container(min-width:54rem)]:row-start-1">
            <span className="block h-full rounded-full bg-chart-1" style={{ width: `${share}%` }} />
          </span>
        </span>
      ) : <span className="shrink-0 text-muted-foreground [@container(min-width:54rem)]:col-start-9 [@container(min-width:54rem)]:text-right">Free</span>}
    </span>
  );
}

const PILL = 'flex-1 px-2 [@container(min-width:54rem)]:flex-none [@container(min-width:54rem)]:px-5';

function Details({ row: { membership: m, monthly }, saving, onEdit, onDelete }: { row: MembershipFee; saving: boolean; onEdit: () => void; onDelete: () => void }) {
  const { links, openThing } = useThings();
  const shop = shopKey(m.name);
  return (
    <div className="flex flex-col gap-4 text-sm [@container(min-width:54rem)]:flex-row [@container(min-width:54rem)]:items-center [@container(min-width:54rem)]:justify-between">
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1">
        <dt className="text-muted-foreground [@container(min-width:54rem)]:hidden">Used for</dt>
        <dd className="[overflow-wrap:anywhere] [@container(min-width:54rem)]:hidden">{m.useCase || 'Not filled in'}</dd>
        {monthly > 0 && <><dt className="text-muted-foreground">A month</dt><dd className="font-bold tabular-nums">{formatGBP(monthly)}</dd></>}
      </dl>
      <div className="flex gap-2">
        {/* Only where payments to a shop of this name are on record. */}
        {links().brief(shop) && <Button variant="outline" aria-label={`Payments to ${m.name}`} className={cn(PILL, 'bg-card')} onClick={() => openThing(shop)}>Payments</Button>}
        <Button variant="outline" aria-label={`Edit ${m.name}`} className={cn(PILL, 'bg-card')} onClick={onEdit}>Edit</Button>
        <Button variant="outline" aria-label={`Delete ${m.name}`} className={cn(PILL, 'bg-card text-destructive')} disabled={saving} onClick={onDelete}>Delete</Button>
      </div>
    </div>
  );
}
