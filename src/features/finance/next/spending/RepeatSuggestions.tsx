import { useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { billNameFrom, HOW_OFTEN, type RecurringCandidate } from '@/lib/finance/recurring-detection';
import { toISODate } from '@/lib/finance/dates';
import type { RecurringBill } from '@/lib/finance/types';
import { formatDate, formatDayMonth, formatMonthYear } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { MerchantAvatar } from '../../components/MerchantAvatar';
import { elapsedMonths, formatYearsMonths } from '../links/things';
import { CARD, LINK } from '../ui';
import { PayingAccountBadge } from './PayingAccount';
import type { PayingAccountInfo } from './paying-account';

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
  return names > 1 ? `, ${names} names` : prices > 1 ? `, ${prices} prices` : `, ${parts.length} accounts`;
};

/** Payments that repeat and are not a bill yet. Ones still being paid come first; the rest fold away. */
export function RepeatSuggestions({ candidates, likeBill, bills, accountOf, unavailable, busy, formatGBP, onAdd, onAddStopped, onDismiss, onLink, onJoin }: RepeatSuggestionsProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [history, setHistory] = useState<string | null>(null);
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

  /** The row goes once it is answered, so focus is sent to the heading. BillsPage takes it on when this was the last one. */
  const toHeading = () => heading.current?.focus({ preventScroll: true });
  const answer = (act: () => void) => { act(); toHeading(); };
  const linkedFromMenu = useRef(false);

  const row = (candidate: RecurringCandidate) => {
    const name = names.get(candidate.key)!;
    const same = likeBill.get(candidate.key);
    const others = candidates.filter(other => other !== candidate);
    const open = history === candidate.key;
    const account = accountOf ? accountOf(candidate) : null;
    const paidTotal = candidate.payments.reduce((sum, payment) => sum + Math.round(Math.abs(payment.amount) * 100), 0) / 100;
    const firstDate = candidate.payments[0]?.date.slice(0, 10);
    const lastDate = candidate.payments[candidate.payments.length - 1]?.date.slice(0, 10);
    const span = firstDate && lastDate && (!candidate.stale || candidate.payments.length > 1)
      ? formatYearsMonths(elapsedMonths(firstDate, candidate.stale ? lastDate : today))
      : null;
    return (
      <li key={candidate.key} className="border-t border-border py-3 first:border-t-0">
        <div className="flex flex-wrap items-start gap-x-3 gap-y-2 [@container(min-width:26rem)]:flex-nowrap [@container(min-width:26rem)]:items-center">
          <MerchantAvatar merchant={candidate.name} className="mt-1 size-8 [@container(min-width:26rem)]:mt-0 [@container(min-width:26rem)]:size-9" />
          <span className="flex min-w-[10rem] flex-1 flex-col gap-1">
            <span className="line-clamp-2 font-bold [overflow-wrap:anywhere]">{name}</span>
            <span className="text-xs text-muted-foreground">
              {formatGBP(candidate.amount)} {HOW_OFTEN[candidate.frequency]}, last {candidate.stale ? formatMonthYear(candidate.lastPaidDate) : formatDayMonth(candidate.lastPaidDate)}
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
        <div className="flex flex-wrap items-center gap-4 pl-11 [@container(min-width:26rem)]:pl-12">
          <button type="button" aria-expanded={open} onClick={() => setHistory(open ? null : candidate.key)} className={cn(LINK, 'text-xs')}>
            {candidate.payments.length} payments{candidate.parts ? partsText(candidate.parts) : ''}
          </button>
          {(linkable.length > 0 || others.length > 0) && (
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
          )}
        </div>
        {open && (
          <div className="mt-2 flex flex-col gap-2 rounded-xl bg-well p-3 text-xs text-muted-foreground">
            <p className="border-b border-border pb-2 font-medium tabular-nums text-foreground">
              {formatGBP(paidTotal)} {candidate.stale ? 'paid in all' : 'paid so far'}{span ? ` · ${span}` : ''}
            </p>
            <ul aria-label={`${name} payments`} className="flex flex-col gap-1">
              {[...candidate.payments].reverse().map(payment => (
                <li key={payment.id} className="flex justify-between gap-2 tabular-nums">
                  <span className="min-w-0 [overflow-wrap:anywhere]">{formatDate(payment.date)}{candidate.parts ? ` · ${payment.merchant?.trim() || payment.name}` : ''}</span>
                  <span className="shrink-0">{formatGBP(Math.abs(payment.amount))}</span>
                </li>
              ))}
            </ul>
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
    </section>
  );
}
