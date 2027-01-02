import { useMemo, useRef, useState } from 'react';
import { Check, X } from '@/components/ui/icons';
import { Sheet, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { PillCardContent } from '@/components/ui/pill-card';
import { useToast } from '@/hooks/use-toast';
import { epochDay, toISODate } from '@/lib/finance/dates';
import {
  PEOPLE_LOOKBACK_DAYS,
  hideFingerprint,
  matchFingerprint,
  settledFingerprint,
  type HiddenPerson,
  type OpenShare,
  type Person,
  type PersonMatch,
  type PersonPayment,
} from '@/lib/finance/people';
import { cn } from '@/lib/utils';
import { useFinanceData } from '../../FinanceDataContext';
import { formatGBP } from '../../utils/calculations';
import { CARD, Label } from '../ui';
import { usePeople } from './usePeople';

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const ICON_BTN = cn('grid size-11 shrink-0 place-items-center rounded-lg', FOCUS);
const TEXT_BTN = cn('inline-flex min-h-11 shrink-0 items-center rounded-full border border-border px-4 text-sm', FOCUS);
// Out drops on a narrow card so names keep their room.
const WIDE = 'hidden [@container(min-width:30rem)]:table-cell';
// Days drop on the narrowest, so a figure never runs over them.
const ROOM = 'hidden [@container(min-width:20rem)]:table-cell';

const dayFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const shortDate = (iso: string) => {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? iso : dayFormat.format(d);
};
const listOf = (names: string[]) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
const initialsOf = (name: string) => {
  const words = name.split(/\s+/).filter(Boolean);
  return words.length ? (words[0][0] + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase() : '?';
};

function Avatar({ name, overlap = false }: { name: string; overlap?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn('grid size-8 shrink-0 place-items-center rounded-full bg-muted text-xs font-bold', overlap && '-ml-2 ring-2 ring-card')}
    >
      {initialsOf(name)}
    </span>
  );
}

interface SuggestionGroup { parentId: string; parentName: string; parentAmount: number; split: number; matches: PersonMatch[] }

/** One line per spend people paid back, waiting on a yes. */
function Notices({ groups, open, nameOf }: { groups: SuggestionGroup[]; open: OpenShare[]; nameOf: (key: string) => string }) {
  const { saveTransactionNettings, dismissSuggestions, dismissSuggestion } = useFinanceData();
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (id: string, work: () => Promise<boolean>) => {
    setBusy(id);
    await work();
    setBusy(null);
  };
  // One save, so everyone who paid back is matched or nobody is.
  const confirm = (g: SuggestionGroup) => run(g.parentId, () =>
    saveTransactionNettings(g.matches.map(m => ({ parentTransactionId: m.parentId, inflowTransactionId: m.inflowId })), 'reimbursement'));
  const reject = (g: SuggestionGroup) =>
    run(g.parentId, () => dismissSuggestions(g.matches.map(m => matchFingerprint(m.inflowId, m.parentId))));

  return (
    <section aria-label="To match" className={cn(CARD, 'max-w-3xl divide-y divide-border')}>
      {groups.map(g => {
        const names = [...new Set(g.matches.map(m => nameOf(m.personKey)))];
        const back = g.matches.reduce((n, m) => n + m.inflowAmount, 0);
        return (
          // Never cut short: the tick is pressed on who paid and how much.
          <div key={g.parentId} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
            <div className="flex min-w-0 flex-1 basis-56 items-center gap-3">
              <span className="flex">
                {names.slice(0, 2).map((n, i) => <Avatar key={n} name={n} overlap={i > 0} />)}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <b className="break-words text-sm">{listOf(names)} paid back <span className="text-positive">{formatGBP(back)}</span></b>
                <span className="break-words text-xs text-muted-foreground">
                  {g.parentName} {formatGBP(g.parentAmount)} · {g.matches.length >= g.split ? 'all theirs' : `your share ${formatGBP(g.parentAmount / g.split)}`}
                </span>
              </div>
            </div>
            <div className="ml-auto flex gap-3">
              <button type="button" aria-label="That's right" disabled={busy === g.parentId} onClick={() => void confirm(g)} className={cn(ICON_BTN, 'bg-seal text-seal-foreground disabled:opacity-50')}>
                <Check className="size-4" aria-hidden="true" />
              </button>
              <button type="button" aria-label="Not this" disabled={busy === g.parentId} onClick={() => void reject(g)} className={cn(ICON_BTN, 'border border-border disabled:opacity-50')}>
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        );
      })}
      {open.map(s => (
        <div key={s.parentId} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
          <div className="flex min-w-0 flex-1 basis-56 items-center gap-3">
            <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-chart-4/10 text-xs font-bold text-chart-4">
              {s.split - 1 - s.paidShares}
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <b className="break-words text-sm">
                <span className="text-chart-4">{formatGBP(s.shareAmount * (s.split - 1 - s.paidShares))}</span> still out
              </b>
              <span className="break-words text-xs text-muted-foreground">{s.parentName} · {s.daysOpen} days</span>
            </div>
          </div>
          <button type="button" disabled={busy === s.parentId} onClick={() => void run(s.parentId, () => dismissSuggestion(settledFingerprint(s.parentId)))} className={cn(TEXT_BTN, 'ml-auto disabled:opacity-50')}>
            Settled
          </button>
        </div>
      ))}
    </section>
  );
}

/** Spends a payment from a person could be paying back, newest first, for linking by hand. */
function LinkSheet({ payment, person, onClose }: { payment: PersonPayment | null; person: Person | null; onClose: () => void }) {
  const { mockTransactions: transactions, transferExcludedIds, saveTransactionNetting } = useFinanceData();
  const { toast } = useToast();
  const candidates = useMemo(() => {
    if (!payment) return [];
    const until = epochDay(payment.date);
    if (until === undefined) return [];
    return transactions
      .filter(tx => {
        const day = epochDay(tx.date);
        return day !== undefined && day <= until && until - day <= PEOPLE_LOOKBACK_DAYS
          && tx.amount > payment.amount && !transferExcludedIds.has(tx.id) && tx.category !== 'Transfers';
      })
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 12);
  }, [payment, transactions, transferExcludedIds]);

  const link = async (parentId: string) => {
    if (!payment) return;
    if (await saveTransactionNetting(parentId, payment.id, 'reimbursement')) toast({ title: 'Matched' });
    onClose();
  };

  return (
    <Sheet open={payment !== null} onOpenChange={o => { if (!o) onClose(); }}>
      <PillCardContent>
        <SheetHeader>
          <SheetTitle>What was {payment ? formatGBP(payment.amount) : ''} for?</SheetTitle>
          <SheetDescription>{person?.name} · {payment ? shortDate(payment.date) : ''}</SheetDescription>
        </SheetHeader>
        {candidates.length ? (
          <ul className="-mx-2 flex flex-col overflow-y-auto">
            {candidates.map(tx => (
              <li key={tx.id}>
                <button type="button" onClick={() => void link(tx.id)} className={cn('flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-muted', FOCUS)}>
                  <span className="min-w-0 truncate">{tx.merchant || tx.name} <span className="text-muted-foreground">· {shortDate(tx.date)}</span></span>
                  <span className="shrink-0 tabular-nums">{formatGBP(tx.amount)}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No larger spend in the {PEOPLE_LOOKBACK_DAYS} days before.</p>
        )}
      </PillCardContent>
    </Sheet>
  );
}

/** One person: what you paid for, what they sent back, and how long it took. */
function PersonPanel({ person, onLink, panelRef }: { person: Person; onLink: (p: PersonPayment) => void; panelRef: React.Ref<HTMLElement> }) {
  const { deleteTransactionNetting, dismissSuggestion } = useFinanceData();
  const confirmed = person.matches.filter(m => m.confirmed);
  const matched = new Set(person.matches.map(m => m.inflowId));
  const unmatched = person.payments.filter(p => p.direction === 'in' && !matched.has(p.id)).slice(0, 6);
  return (
    <aside ref={panelRef} aria-label={person.name} className={cn(CARD, 'flex min-w-0 scroll-mt-4 flex-col gap-2 p-4 sm:p-6 [@container(min-width:58rem)]:col-start-2 [@container(min-width:58rem)]:row-start-1')}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="min-w-0 truncate font-mono text-base font-bold">{person.name}</h3>
        <span className="flex shrink-0 items-baseline gap-3 text-sm text-muted-foreground">
          {person.medianDaysToRepay !== null && <span>{person.medianDaysToRepay} days avg</span>}
          <button type="button" onClick={() => void dismissSuggestion(hideFingerprint(person.key))} className={cn('inline-flex min-h-11 items-center rounded-full underline-offset-4 hover:underline', FOCUS)}>
            Hide
          </button>
        </span>
      </div>
      {confirmed.length || unmatched.length ? (
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="text-right text-xs text-muted-foreground">
              <th scope="col" className="py-2 text-left font-normal">You paid</th>
              <th scope="col" className="py-2 pl-3 font-normal">Back</th>
              <th scope="col" className={cn('w-12 py-2 pl-3 font-normal', ROOM)}>Days</th>
              <th scope="col" className="w-12 py-2 pl-2 font-normal"><span className="sr-only">Action</span></th>
            </tr>
          </thead>
          <tbody>
            {confirmed.map(m => (
              <tr key={m.inflowId} className="border-t border-border text-right">
                <td className="max-w-0 break-words py-1 text-left">
                  {m.parentName} <span className="text-muted-foreground">{formatGBP(m.parentAmount)} ÷ {m.split}</span>
                </td>
                <td className="py-1 pl-3 text-positive">{formatGBP(m.inflowAmount)}</td>
                <td className={cn('py-1 pl-3', ROOM)}>{m.daysToRepay}</td>
                <td className="py-1 pl-2">
                  {m.nettingId && (
                    <button type="button" aria-label={`Unlink from ${m.parentName}`} onClick={() => void deleteTransactionNetting(m.nettingId!)} className={cn(ICON_BTN, 'ml-auto text-muted-foreground')}>
                      <X className="size-4" aria-hidden="true" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {unmatched.map(p => (
              <tr key={p.id} className="border-t border-border text-right">
                <td className="py-1 text-left text-muted-foreground">No match <span className="text-xs">· {shortDate(p.date)}</span></td>
                <td className="py-1 pl-3 text-positive">{formatGBP(p.amount)}</td>
                <td colSpan={2} className="py-1 pl-3">
                  <button type="button" onClick={() => onLink(p)} className={cn('inline-flex min-h-11 items-center rounded-full px-1 font-bold text-primary', FOCUS)}>
                    Link
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-sm text-muted-foreground">Nothing sent back yet.</p>
      )}
    </aside>
  );
}

/** People hidden by hand, each with a way back. */
function HiddenPeople({ hidden, pageRef }: { hidden: HiddenPerson[]; pageRef: React.RefObject<HTMLElement> }) {
  const { restoreSuggestion } = useFinanceData();
  const [open, setOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const unhide = async (p: HiddenPerson, button: HTMLElement) => {
    if (!(await restoreSuggestion(hideFingerprint(p.key), `${p.name} is no longer hidden`))) return;
    // Their row goes, and the focus with it, unless it has already moved on. The last row takes this list too.
    if (document.activeElement !== button && document.activeElement !== document.body) return;
    ((hidden.length > 1 && toggleRef.current) || pageRef.current)?.focus({ preventScroll: true });
  };
  if (hidden.length === 0) return null;
  return (
    <section aria-label="Hidden people" className="flex max-w-3xl flex-col items-start gap-2">
      <button ref={toggleRef} type="button" aria-expanded={open} onClick={() => setOpen(o => !o)} className={cn('-mx-2 inline-flex min-h-11 items-center rounded-full px-2 text-sm text-muted-foreground underline-offset-4 [@media(hover:hover)_and_(pointer:fine)]:hover:underline', FOCUS)}>
        {hidden.length} hidden {hidden.length === 1 ? 'person' : 'people'} · {open ? 'hide' : 'show'}
      </button>
      {open && (
        <ul className={cn(CARD, 'w-full divide-y divide-border')}>
          {hidden.map(p => (
            <li key={p.key} className="flex items-center gap-3 px-4 py-2 text-sm">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate">{p.name}</span>
                {!p.recent && <span className="text-xs text-muted-foreground">Nothing to show from the last year</span>}
              </span>
              <button type="button" aria-label={`Unhide ${p.name}`} onClick={e => void unhide(p, e.currentTarget)} className={TEXT_BTN}>
                Unhide
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** People: money between you and the people you share costs with, matched on this device. */
export function People() {
  const today = toISODate(new Date());
  const { people, hidden, suggestions, openShares } = usePeople(today);
  const [selected, setSelected] = useState<string | null>(null);
  const [linking, setLinking] = useState<PersonPayment | null>(null);
  const panelRef = useRef<HTMLElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const pick = (key: string) => {
    setSelected(key);
    // Above the table on a narrow page, so bring it into view; beside it, this does nothing.
    panelRef.current?.scrollIntoView({ block: 'nearest' });
  };

  const nameOf = useMemo(() => {
    const names = new Map(people.map(p => [p.key, p.name]));
    return (key: string) => names.get(key) ?? key;
  }, [people]);
  const groups = useMemo(() => {
    const byParent = new Map<string, SuggestionGroup>();
    for (const m of suggestions) {
      const g = byParent.get(m.parentId) ?? { parentId: m.parentId, parentName: m.parentName, parentAmount: m.parentAmount, split: m.split, matches: [] };
      g.matches.push(m);
      g.split = Math.max(g.split, m.split);
      byParent.set(m.parentId, g);
    }
    return [...byParent.values()];
  }, [suggestions]);
  const waiting = openShares.reduce((n, s) => n + s.shareAmount * (s.split - 1 - s.paidShares), 0);
  const person = people.find(p => p.key === selected) ?? people[0] ?? null;

  return (
    <div ref={pageRef} tabIndex={-1} className="flex min-w-0 flex-col gap-4 lg:gap-6 [container-type:inline-size] focus:outline-none">
      {(groups.length > 0 || openShares.length > 0) && (
        <div className="flex flex-col gap-4">
          <Label>To match</Label>
          <Notices groups={groups} open={openShares} nameOf={nameOf} />
        </div>
      )}

      {people.length === 0 ? (
        <p className={cn(CARD, 'p-4 sm:p-6 text-sm text-muted-foreground')}>
          {hidden.some(p => p.recent) ? 'Everyone with a payment in the last year is hidden.' : 'No payments to or from people in the last year.'}
        </p>
      ) : (
        // Panel first in the DOM: above the table when narrow, beside it from 58rem.
        <div className="grid grid-cols-1 items-start gap-4 lg:gap-6 [@container(min-width:58rem)]:grid-cols-[minmax(0,1fr)_22rem]">
          {person && <PersonPanel person={person} onLink={setLinking} panelRef={panelRef} />}
          <section aria-label="People" className={cn(CARD, 'flex min-w-0 flex-col gap-2 p-4 sm:p-6 [container-type:inline-size] [@container(min-width:58rem)]:col-start-1 [@container(min-width:58rem)]:row-start-1')}>
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-base font-bold">People</h2>
              {waiting > 0 && <span className="text-sm">Waiting <b className="text-chart-4">{formatGBP(waiting)}</b></span>}
            </div>
            <table className="w-full table-fixed text-sm tabular-nums">
              <thead>
                <tr className="text-right text-xs text-muted-foreground">
                  <th scope="col" className="w-1/2 py-2 text-left font-normal">Person</th>
                  <th scope="col" className="py-2 pl-3 font-normal">In</th>
                  <th scope="col" className={cn('py-2 pl-3 font-normal', WIDE)}>Out</th>
                  <th scope="col" className={cn('py-2 pl-3 font-normal', ROOM)}>Pays back</th>
                </tr>
              </thead>
              <tbody>
                {people.map(p => {
                  const active = p.key === person?.key;
                  return (
                    <tr key={p.key} className={cn('border-t border-border text-right', active && 'bg-muted')}>
                      <th scope="row" className="py-1 text-left font-bold">
                        <button type="button" aria-pressed={active} onClick={() => pick(p.key)} className={cn('flex min-h-11 w-full items-center truncate rounded-md text-left', FOCUS)}>
                          <span className="truncate">{p.name}</span>
                        </button>
                      </th>
                      <td className={cn('py-1 pl-3', p.paidIn > 0 && 'text-positive')}>{formatGBP(p.paidIn)}</td>
                      <td className={cn('py-1 pl-3', WIDE, p.paidOut > 0 && !active && 'text-chart-5')}>{formatGBP(p.paidOut)}</td>
                      <td className={cn('py-1 pl-3', ROOM, p.medianDaysToRepay === null && 'text-muted-foreground')}>
                        {p.medianDaysToRepay === null ? '–' : `${p.medianDaysToRepay} days`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </div>
      )}
      <HiddenPeople hidden={hidden} pageRef={pageRef} />
      <LinkSheet payment={linking} person={person} onClose={() => setLinking(null)} />
    </div>
  );
}
