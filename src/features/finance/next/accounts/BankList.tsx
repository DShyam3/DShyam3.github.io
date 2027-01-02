import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Pencil, RefreshCw, Upload } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { creditUse } from '@/lib/finance/alerts';
import { bankOf, type BankGroup, type HeldAccount } from '@/lib/finance/bank-groups';
import { formatDayMonth } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { BankLogo } from '../../components/BankLogo';
import type { BankAccount } from '../../finance-types';
import { pathForTab } from '../../surfaces';
import { ShareBar } from '../links/pieces';
import { OpenRow, ROW } from '../ui';
import { accountTail, dueWords, FEED_WORDS, feedOf, lastPaymentDay, linkNote, linkSentence, owedWord, plural, pounds, upkeepOf, type BankLink, type Feed, type LastPayment, type Upkeep } from './accounts-model';

const LINE = 'border-t border-border first:border-t-0';

/** What a row that leads to a card or a page ends with. */
export const Onward = () => <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />;

export const limitUse = (account: BankAccount) =>
  (account.type === 'credit' ? creditUse([{ id: account.id, name: account.name, balance: account.balance, creditLimit: account.creditLimit ?? null }]) : null);

/** A bank that has stopped sharing, or is about to, and the button that puts it right. */
export const RenewLine = ({ link, bank, onRenew, busy }: { link: BankLink; bank: string; onRenew: (connectionId: string) => void; busy: boolean }) => (
  <div className="flex items-center justify-between gap-3 text-xs">
    <span className="font-medium text-chart-4">{linkSentence(link)}</span>
    <Button type="button" variant="secondary" size="sm" className="min-h-11 shrink-0 bg-card" disabled={busy} onClick={() => onRenew(link.connectionId)}>
      {link.state === 'stopped' ? 'Reconnect' : 'Renew'}
      <span className="sr-only"> {bank} (opens in a new tab)</span>
    </Button>
  </div>
);

/** What the list knows of how each account is kept. */
export interface Feeds {
  /** False until the bank connections have been read. */
  linksKnown: boolean;
  /** Accounts whose balance follows payments. */
  followed: ReadonlySet<string>;
  /** Null when the payments did not load: then no day is right, and a file cannot be told from hand. */
  last: ReadonlyMap<string, LastPayment> | null;
  /** False when what accounts hold in shares did not load. */
  sharesKnown: boolean;
  /** The newest payment each bank has from a file. */
  files: ReadonlyMap<string, string>;
  today: string;
}

/** How an open account is kept, or null where what tells it did not load. */
function upkeepIn(row: Pick<HeldAccount, 'account' | 'shares'>, link: BankLink | undefined, { linksKnown, followed, last, sharesKnown, files, today }: Feeds): Upkeep | null {
  const { account } = row;
  if (account.closedOn || !(account.id.startsWith('tl_') ? linksKnown : last)) return null;
  const paid = last?.get(account.id);
  return upkeepOf({ account, shares: sharesKnown ? row.shares : null }, feedOf(account, link, followed.has(account.id), paid), paid, files, today);
}

/** The arrows keep themselves up to date; the other two wait for the owner. */
const FEED_MARK: Record<Feed, typeof Upload> = { linked: RefreshCw, payments: RefreshCw, stopped: RefreshCw, file: Upload, hand: Pencil };
const FeedMark = ({ feed }: { feed: Feed }) => {
  const Mark = FEED_MARK[feed];
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap', feed === 'stopped' && 'text-chart-4')}>
      <Mark aria-hidden="true" className="size-3 shrink-0" />{FEED_WORDS[feed]}
    </span>
  );
};

const Due = ({ children }: { children: string }) => (
  <span className="inline-flex items-center gap-1 whitespace-nowrap font-medium text-chart-4">
    <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-chart-4" />{children}
  </span>
);

/** Who keeps an open account up to date, how far it goes, and whether the owner has something to bring. */
export function FeedSign({ row, link, feeds }: { row: Pick<HeldAccount, 'account' | 'shares'>; link: BankLink | undefined; feeds: Feeds }) {
  const { account } = row;
  if (account.closedOn) return null;
  const { last, today } = feeds;
  const upkeep = upkeepIn(row, link, feeds);
  const paid = last?.get(account.id);
  const day = (on: string) => <span className="whitespace-nowrap">{lastPaymentDay({ on }, today)}</span>;
  return (
    <>
      {upkeep && <FeedMark feed={upkeep.feed} />}
      {upkeep?.feed === 'file' ? paid?.fileOn && <span>last in file {day(paid.fileOn)}</span>
        : upkeep?.feed === 'hand' && account.balanceTypedOn ? <span>balance from {day(account.balanceTypedOn)}</span>
          : paid && <span>last payment {day(paid.on)}</span>}
      {upkeep?.due && <Due>{dueWords(upkeep.due)}</Due>}
      {upkeep?.nextFile && <span>next file {day(upkeep.nextFile)}</span>}
    </>
  );
}

/** The same for a bank whose accounts are folded away: each way they are kept once, and how much is due. */
function BankSign({ rows, link, feeds }: { rows: readonly HeldAccount[]; link: BankLink | undefined; feeds: Feeds }) {
  const known = rows.map(row => upkeepIn(row, link, feeds)).filter(upkeep => upkeep !== null);
  const count = (due: 'file' | 'balance') => known.filter(upkeep => upkeep.due === due).length;
  return (
    <>
      {[...new Set(known.map(upkeep => upkeep.feed))].map(feed => <FeedMark key={feed} feed={feed} />)}
      {(['file', 'balance'] as const).map(due => count(due) > 0 && <Due key={due}>{dueWords(due, count(due))}</Due>)}
    </>
  );
}

/** What is in and what is owed, never one taken from the other. */
function Amounts({ held, owed, word, children }: { held: number; owed: number; word: string; children?: ReactNode }) {
  const both = held > 0 && owed > 0;
  return (
    <span className="flex shrink-0 flex-col items-end whitespace-nowrap text-right text-sm tabular-nums">
      {(held > 0 || owed === 0) && <b>{pounds(held)}</b>}
      {owed > 0 && (
        <span className={cn('text-destructive', both && 'text-xs')}>
          {pounds(owed)} <span className={cn(!both && '[@container(max-width:21rem)]:block [@container(max-width:21rem)]:text-xs')}>{word}</span>
        </span>
      )}
      {children}
    </span>
  );
}

type Use = ReturnType<typeof limitUse>;
const UseWords = ({ use }: { use: Use }) => use && <span className="text-xs text-muted-foreground">{use.percent}%<span className="[@container(max-width:21rem)]:hidden"> of {pounds(use.limit)}</span></span>;
/** The whole width of its row, under the rest of it. */
const UseBar = ({ use, className }: { use: Use; className?: string }) => use && <span className={cn('basis-full', className)}><ShareBar value={use.owed} of={use.limit} over={use.percent > 100} thin /></span>;

function AccountRow({ row: { account, held, owed }, note, sign, onOpen }: { row: HeldAccount; note?: string; sign?: ReactNode; onOpen: (id: string) => void }) {
  // A closed card has no limit left to use.
  const use = account.closedOn ? null : limitUse(account);
  return (
    <li className={LINE}>
      <button type="button" onClick={() => onOpen(account.id)} className={cn(ROW, 'flex-wrap gap-y-2')}>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-medium">{account.name}</span>
          <span className="flex min-w-0 flex-wrap gap-x-2 text-xs text-muted-foreground">
            <span className="max-w-full truncate">{note ?? accountTail(account)}</span>
            {sign}
          </span>
        </span>
        {(!account.closedOn || held > 0 || owed > 0) && <Amounts held={held} owed={owed} word={owedWord(account.type)}><UseWords use={use} /></Amounts>}
        <Onward />
        <UseBar use={use} className="[&>span]:bg-card" />
      </button>
    </li>
  );
}

/** A row that opens its accounts under it. */
function Fold({ face, above, children }: { face: ReactNode; above?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <OpenRow open={open} onToggle={() => setOpen(o => !o)} face={face}>
      {above}
      {/* The box has room of its own, so the first and last rows need less. */}
      <ul className={cn('-mb-2', above ? 'mt-2 border-t border-border' : '-mt-2')}>{children}</ul>
    </OpenRow>
  );
}

/** Every bank once, with everything it holds under it. */
export function BankList({ banks, closed, looseShares, links, feeds, onOpen, onRenew, renewing }: {
  banks: readonly BankGroup[];
  closed: readonly HeldAccount[];
  /** Shares recorded with no account to stand under. */
  looseShares: number;
  links: ReadonlyMap<string, BankLink>;
  feeds: Feeds;
  onOpen: (id: string) => void;
  onRenew: (connectionId: string) => void;
  renewing: boolean;
}) {
  return (
    <ul>
      {banks.map(bank => {
        const link = links.get(bank.key);
        const note = linkNote(link);
        const only = bank.accounts.length === 1 ? bank.accounts[0]! : null;
        const use = only && limitUse(only.account);
        const face = (
          <span className="flex min-w-0 flex-1 items-center gap-3">
            <BankLogo name={bank.name} className="size-10" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm font-medium">{bank.name}</span>
              <span className="flex min-w-0 flex-wrap gap-x-2 text-xs text-muted-foreground">
                <span className="max-w-full truncate">{only ? only.account.name : plural(bank.accounts.length, 'account')}</span>
                {only ? <FeedSign row={only} link={link} feeds={feeds} /> : <BankSign rows={bank.accounts} link={link} feeds={feeds} />}
                {note && <span className="font-medium text-chart-4">{note}</span>}
              </span>
            </span>
            <Amounts held={bank.held} owed={bank.owed} word={only ? owedWord(only.account.type) : 'owed'}><UseWords use={use} /></Amounts>
          </span>
        );
        if (only) {
          return (
            <li key={bank.key} className={LINE}>
              <button type="button" onClick={() => onOpen(only.account.id)} className={cn(ROW, 'flex-wrap gap-y-2')}>{face}<Onward /><UseBar use={use} /></button>
            </li>
          );
        }
        return (
          <Fold key={bank.key} face={face} above={link && link.state !== 'ok' && <RenewLine link={link} bank={bank.name} onRenew={onRenew} busy={renewing} />}>
            {bank.accounts.map(row => <AccountRow key={row.account.id} row={row} sign={<FeedSign row={row} link={link} feeds={feeds} />} onOpen={onOpen} />)}
          </Fold>
        );
      })}
      {looseShares > 0 && (
        <li className={LINE}>
          <Link to={pathForTab('investments')} className={cn(ROW, 'text-sm')}>
            <span className="min-w-0 flex-1 text-muted-foreground">Shares with no account</span>
            <Amounts held={looseShares} owed={0} word="" />
            <Onward />
          </Link>
        </li>
      )}
      {closed.length > 0 && (
        <Fold face={<span className="text-sm text-muted-foreground">{plural(closed.length, 'closed account')}</span>}>
          {closed.map(row => {
            const { account } = row;
            const note = [account.issuer.trim() && bankOf(account.issuer).name, account.accountNumberLast4 && `••${account.accountNumberLast4}`, `closed ${formatDayMonth(account.closedOn, { withYear: true })}`].filter(Boolean).join(' · ');
            return <AccountRow key={account.id} row={row} note={note} onOpen={onOpen} />;
          })}
        </Fold>
      )}
    </ul>
  );
}
