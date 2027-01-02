import { useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { PillCardContent } from '@/components/ui/pill-card';
import { Sheet, SheetTitle } from '@/components/ui/sheet';
import { toISODate } from '@/lib/finance/dates';
import { billNameFrom, HOW_OFTEN, type RecurringCandidate } from '@/lib/finance/recurring-detection';
import type { RecurringBill } from '@/lib/finance/types';
import { formatDayMonth, formatMonthYear } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { MerchantAvatar } from '../../components/MerchantAvatar';
import { ThingsContext, useThings } from '../links/context';
import { FOCUS, MonthBars, PRESS, ThingLink } from '../links/pieces';
import { PaymentRow } from '../links/ThingCard';
import { billStats, keyOf, monthBarsData, shopKey, type ThingKey } from '../links/things';
import { CARD, FIGURE, LINK } from '../ui';
import { PayingAccountBadge } from './PayingAccount';
import type { PayingAccountInfo } from './paying-account';

const LISTED = 4;
const EVERY: Record<RecurringBill['frequency'], string> = {
  monthly: 'a month',
  annually: 'a year',
  quarterly: 'a quarter',
  weekly: 'a week',
};

export interface RepeatSuggestionsProps {
  candidates: readonly RecurringCandidate[];
  /** The bill a suggestion looks like a new bank name for, by the suggestion's key. */
  likeBill: ReadonlyMap<string, RecurringBill>;
  /** Bills a suggestion can be linked to by hand. */
  bills: readonly RecurringBill[];
  /** Paying account resolved from the suggestion's newest payment or accountId. */
  accountOf?: (candidate: RecurringCandidate) => PayingAccountInfo | null;
  unavailable: boolean;
  busy: boolean;
  formatGBP: (num: number) => string;
  onAdd: (candidate: RecurringCandidate) => void;
  /** Saves a stopped suggestion straight into Used to pay without opening the add form. */
  onAddStopped?: (candidate: RecurringCandidate) => void;
  onDismiss: (candidate: RecurringCandidate) => void;
  onLink: (candidate: RecurringCandidate, bill: RecurringBill) => void;
  /** Two suggestions that are the same thing: opens the add card with both. */
  onJoin: (candidate: RecurringCandidate, other: RecurringCandidate) => void;
}

/** What was joined into one suggestion: the bank's names for it, else the prices of one name, else the accounts it left. */
const partsText = (parts: readonly RecurringCandidate[]): string => {
  const [names, prices] = [new Set(parts.map(part => part.name)).size, new Set(parts.map(part => part.amount)).size];
  return names > 1 ? ` · ${names} names` : prices > 1 ? ` · ${prices} prices` : ` · ${parts.length} accounts`;
};

/** Payments that repeat and are not a bill yet. Ones still being paid come first; the rest fold away. */
export function RepeatSuggestions({ candidates, likeBill, bills, accountOf, unavailable, busy, formatGBP, onAdd, onAddStopped, onDismiss, onLink, onJoin }: RepeatSuggestionsProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const today = toISODate(new Date());
  const live = candidates.filter(candidate => !candidate.stale);
  const stopped = candidates.filter(candidate => candidate.stale);
  const linkable = bills.filter(bill => bill.status !== 'dismissed');

  /** The bank's own wording only where it is what tells two from one shop apart. */
  const names = useMemo(() => {
    const plain = candidates.map(candidate => billNameFrom(candidate.name));
    const uses = new Map<string, number>();
    for (const name of plain) uses.set(name, (uses.get(name) ?? 0) + 1);
    return new Map(candidates.map((candidate, index) => [candidate.key, uses.get(plain[index]!)! > 1 ? candidate.name : plain[index]!]));
  }, [candidates]);

  const selectedCandidate = selectedKey ? candidates.find(candidate => candidate.key === selectedKey) ?? null : null;

  /** The row goes once it is answered, so focus is sent to the heading. BillsPage takes it on when this was the last one. */
  const toHeading = () => heading.current?.focus({ preventScroll: true });
  const answer = (act: () => void) => { act(); toHeading(); };
  const linkedFromMenu = useRef(false);

  const row = (candidate: RecurringCandidate) => {
    const name = names.get(candidate.key)!;
    const same = likeBill.get(candidate.key);
    const others = candidates.filter(other => other !== candidate);
    const account = accountOf ? accountOf(candidate) : null;
    return (
      <li key={candidate.key} className="border-t border-border py-3 first:border-t-0">
        <div className="flex flex-wrap items-start gap-x-3 gap-y-2 [@container(min-width:26rem)]:flex-nowrap [@container(min-width:26rem)]:items-center">
          <MerchantAvatar merchant={candidate.name} className="mt-1 size-8 [@container(min-width:26rem)]:mt-0 [@container(min-width:26rem)]:size-9" />
          <span className="flex min-w-[10rem] flex-1 flex-col items-start gap-1">
            <button
              type="button"
              onClick={() => setSelectedKey(candidate.key)}
              className={cn('max-w-full rounded text-left font-bold underline-offset-4 [@media(hover:hover)_and_(pointer:fine)]:hover:underline [@media(pointer:coarse)]:min-h-11', FOCUS)}
            >
              <span className="line-clamp-2 [overflow-wrap:anywhere]">{name}</span>
            </button>
            <span className="text-xs text-muted-foreground">
              {formatGBP(candidate.amount)} {HOW_OFTEN[candidate.frequency]}, last {candidate.stale ? formatMonthYear(candidate.lastPaidDate) : formatDayMonth(candidate.lastPaidDate)}
              {candidate.parts ? partsText(candidate.parts) : ''}
            </span>
            {accountOf && <PayingAccountBadge account={account} showMissing />}
            {same && <span className="text-xs font-medium text-foreground">Looks like your {same.name} bill</span>}
          </span>
          <span className="ml-auto flex shrink-0 flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" className="min-h-11 px-3" aria-label={`No, ${name} is not a bill`} disabled={busy} onClick={() => answer(() => onDismiss(candidate))}>No</Button>
            {same
              ? <Button type="button" className="min-h-11 px-3" aria-label={`Link ${name} to ${same.name}`} disabled={busy} onClick={() => answer(() => onLink(candidate, same))}>Link</Button>
              : (
                <>
                  {candidate.stale && onAddStopped && (
                    <Button type="button" variant="secondary" className="min-h-11 px-3" aria-label={`Add ${name} as stopped (Used to pay)`} disabled={busy} onClick={() => answer(() => onAddStopped(candidate))}>Stopped</Button>
                  )}
                  <Button type="button" className="min-h-11 px-3" aria-label={candidate.stale ? `Edit and add ${name}` : `Add ${name} as a bill`} disabled={busy} onClick={() => onAdd(candidate)}>Add</Button>
                </>
              )}
          </span>
        </div>
        {(linkable.length > 0 || others.length > 0) && (
          <div className="flex flex-wrap items-center gap-4 pl-11 [@container(min-width:26rem)]:pl-12">
            <DropdownMenu>
              <DropdownMenuTrigger disabled={busy} aria-label={`${name} is the same as another`} className={cn(LINK, 'text-xs')}>Same as…</DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="max-h-80 w-64 overflow-y-auto" onCloseAutoFocus={event => {
                // The menu gives focus back to a row that is about to go.
                if (!linkedFromMenu.current) return;
                linkedFromMenu.current = false;
                event.preventDefault();
                toHeading();
              }}>
                {same && <DropdownMenuItem className="min-h-11" onSelect={() => onAdd(candidate)}>None, add a new bill</DropdownMenuItem>}
                {linkable.length > 0 && <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">A bill you have</DropdownMenuLabel>}
                {linkable.map(bill => <DropdownMenuItem key={bill.id} className="min-h-11" onSelect={() => { linkedFromMenu.current = true; onLink(candidate, bill); }}>{bill.name}</DropdownMenuItem>)}
                {linkable.length > 0 && others.length > 0 && <DropdownMenuSeparator />}
                {others.length > 0 && <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Another one here</DropdownMenuLabel>}
                {others.map(other => (
                  <DropdownMenuItem key={other.key} className="min-h-11 justify-between gap-3" onSelect={() => onJoin(candidate, other)}>
                    <span className="min-w-0 truncate">{names.get(other.key)}</span>
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{formatGBP(other.amount)}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </li>
    );
  };

  return (
    <section aria-label="Looks like it repeats" className={cn(CARD, 'flex min-w-0 flex-col gap-2 p-4 [container-type:inline-size] sm:p-6')}>
      <h2 ref={heading} tabIndex={-1} className="text-base font-bold outline-none">Looks like it repeats</h2>
      {unavailable ? (
        <p className="text-sm text-muted-foreground">Suggestions wait for transactions to finish loading.</p>
      ) : (
        <>
          {live.length > 0 && <ul className="text-sm">{live.map(row)}</ul>}
          {stopped.length > 0 && (
            <details>
              <summary className="flex min-h-11 cursor-pointer items-center rounded-lg text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                Looks stopped ({stopped.length})
              </summary>
              <ul className="text-sm">{stopped.map(row)}</ul>
            </details>
          )}
        </>
      )}
      {selectedCandidate && (
        <SuggestionCard
          key={selectedCandidate.key}
          candidate={selectedCandidate}
          name={names.get(selectedCandidate.key)!}
          same={likeBill.get(selectedCandidate.key)}
          account={accountOf ? accountOf(selectedCandidate) : null}
          today={today}
          busy={busy}
          formatGBP={formatGBP}
          onClose={() => setSelectedKey(null)}
          onAnsweredFocus={toHeading}
          onAdd={() => { setSelectedKey(null); onAdd(selectedCandidate); }}
          onAddStopped={selectedCandidate.stale && onAddStopped ? () => { setSelectedKey(null); onAddStopped(selectedCandidate); } : undefined}
          onDismiss={() => { setSelectedKey(null); onDismiss(selectedCandidate); }}
          onLink={sameBill => { setSelectedKey(null); onLink(selectedCandidate, sameBill); }}
        />
      )}
    </section>
  );
}

/** Centred popup card for a repeat suggestion, matching the bill ThingCard layout. */
function SuggestionCard({ candidate, name, same, account, today, busy, formatGBP, onClose, onAnsweredFocus, onAdd, onAddStopped, onDismiss, onLink }: {
  candidate: RecurringCandidate;
  name: string;
  same?: RecurringBill;
  account: PayingAccountInfo | null;
  today: string;
  busy: boolean;
  formatGBP: (num: number) => string;
  onClose: () => void;
  onAnsweredFocus: () => void;
  onAdd: () => void;
  onAddStopped?: () => void;
  onDismiss: () => void;
  onLink: (bill: RecurringBill) => void;
}) {
  const things = useThings();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const answeredRef = useRef(false);
  const [pickedMonth, setPickedMonth] = useState<string>();
  const [expandedFor, setExpandedFor] = useState<string | null>(null);

  const newestFirst = useMemo(() => [...candidate.payments].reverse(), [candidate.payments]);
  const bars = useMemo(
    () => (newestFirst.length > 0 ? monthBarsData('Paid', newestFirst, today, pickedMonth) : undefined),
    [newestFirst, today, pickedMonth],
  );
  const stats = useMemo(
    () => billStats(newestFirst, candidate.stale ? 'inactive' : 'active', today),
    [newestFirst, candidate.stale, today],
  );
  const visiblePayments = useMemo(
    () => (bars && pickedMonth ? newestFirst.filter(tx => tx.date.startsWith(bars.on)) : newestFirst),
    [newestFirst, bars, pickedMonth],
  );

  const scope = pickedMonth ?? '';
  const showAll = expandedFor === scope;
  const shownPayments = showAll ? visiblePayments : visiblePayments.slice(0, LISTED);
  const accountId = account?.id;
  const sameId = same?.id;

  const links = useMemo(() => {
    const resolved = things.links();
    const raw: (ThingKey | undefined)[] = [
      accountId ? keyOf('account', accountId) : undefined,
      sameId ? keyOf('bill', sameId) : undefined,
      shopKey(candidate.name),
      keyOf('bills', 'all'),
    ];
    return [...new Set(raw)].filter((key): key is ThingKey => Boolean(key) && resolved.brief(key as string) !== null);
  }, [things, accountId, sameId, candidate.name]);

  // Clicking a linked account, shop, or payment closes this suggestion popup so ThingCard sits on top cleanly.
  const closeAndOpen = useMemo(
    () => ({ ...things, openThing: (key: ThingKey) => { onClose(); things.openThing(key); } }),
    [things, onClose],
  );
  const pickMonth = (month: string) => setPickedMonth(current => (current === month ? undefined : month));
  const answerAction = (act: () => void) => { answeredRef.current = true; act(); };

  return (
    <Sheet open onOpenChange={open => { if (!open) onClose(); }}>
      <PillCardContent
        aria-describedby={undefined}
        onOpenAutoFocus={e => { e.preventDefault(); titleRef.current?.focus({ preventScroll: true }); }}
        onCloseAutoFocus={e => {
          if (!answeredRef.current) return;
          e.preventDefault();
          onAnsweredFocus();
        }}
      >
        <div className="flex min-w-0 flex-col gap-4 !pr-0">
          <div className="flex min-w-0 items-center gap-3 pr-10">
            <MerchantAvatar merchant={candidate.name} className="size-12 text-base" />
            <div className="flex min-w-0 flex-col">
              <SheetTitle ref={titleRef} tabIndex={-1} className="font-mono text-base font-bold outline-none [overflow-wrap:anywhere]">{name}</SheetTitle>
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className={cn(FIGURE, 'text-2xl')}>{formatGBP(candidate.amount)}</span>
                <span className="text-sm text-muted-foreground">{EVERY[candidate.frequency]}, {candidate.stale ? 'looks stopped' : 'looks like it repeats'}</span>
              </p>
            </div>
          </div>

          {bars && <MonthBars bars={bars} today={today} onPick={pickMonth} />}

          {stats && stats.length > 0 && (
            <dl className="grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-2">
              {stats.map(stat => (
                <div key={stat.label} className="flex min-w-0 flex-col gap-1 rounded-xl bg-well px-3 py-2">
                  <dt className="truncate text-xs text-muted-foreground">{stat.label}</dt>
                  <dd className="truncate text-sm font-bold tabular-nums">{stat.value}</dd>
                  {stat.sub && <dd className="truncate text-xs tabular-nums text-muted-foreground">{stat.sub}</dd>}
                </div>
              ))}
            </dl>
          )}

          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" className="min-h-11 flex-1" disabled={busy} onClick={() => answerAction(onDismiss)}>No</Button>
            {same ? (
              <Button type="button" className="min-h-11 flex-1" disabled={busy} onClick={() => answerAction(() => onLink(same))}>Link to {same.name}</Button>
            ) : (
              <>
                {onAddStopped && (
                  <Button type="button" variant="secondary" className="min-h-11 flex-1" disabled={busy} onClick={() => answerAction(onAddStopped)}>Stopped</Button>
                )}
                <Button type="button" className="min-h-11 flex-1" disabled={busy} onClick={onAdd}>Add</Button>
              </>
            )}
          </div>

          <ThingsContext.Provider value={closeAndOpen}>
            {links.length > 0 && (
              <div role="group" aria-label="Goes with" className="grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-2">
                {links.map(key => <ThingLink key={key} thing={key} />)}
              </div>
            )}

            {pickedMonth && (
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>Payments in {formatMonthYear(`${pickedMonth}-01`)}</span>
                <button type="button" onClick={() => setPickedMonth(undefined)} className={cn('min-h-11 rounded-lg px-2 text-xs font-medium text-foreground', PRESS)}>
                  Show all
                </button>
              </div>
            )}

            {visiblePayments.length > 0 ? (
              <div className="flex flex-col gap-1">
                <ul className="flex flex-col">
                  {shownPayments.map(payment => (
                    <li key={payment.id}><PaymentRow id={payment.id} byDate /></li>
                  ))}
                </ul>
                {visiblePayments.length > LISTED && (
                  <button
                    type="button"
                    aria-expanded={showAll}
                    onClick={() => setExpandedFor(current => (current === scope ? null : scope))}
                    className={cn('min-h-11 self-start rounded-lg px-2 text-xs font-medium text-muted-foreground', PRESS)}
                  >
                    {showAll ? 'Show fewer payments' : `Show all ${visiblePayments.length} payments`}
                  </button>
                )}
              </div>
            ) : pickedMonth ? (
              <p className="text-xs text-muted-foreground">No payments in {formatMonthYear(`${pickedMonth}-01`)}.</p>
            ) : null}
          </ThingsContext.Provider>
        </div>
      </PillCardContent>
    </Sheet>
  );
}
