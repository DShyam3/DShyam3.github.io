import { formatIsoMonthYear } from '@/lib/finance/account-spend';
import { bankOf } from '@/lib/finance/bank-groups';
import { addMonths, epochDay, getDaysInMonth, isoOfEpochDay, toISODate } from '@/lib/finance/dates';
import type { NetWorthPoint } from '@/lib/finance/history';
import { isPensionAccount } from '@/lib/finance/net-worth';
import type { NetWorthHistoryPoint } from '@/lib/finance/net-worth-history';
import type { NetWorthMilestone } from '@/lib/finance/net-worth-milestones';
import { bankWording } from '@/lib/finance/merchant';
import { computeLiquidCash } from '@/lib/finance/pacing';
import { isFromFile } from '@/lib/finance/statement-import';
import { namesOwnAccount } from '@/lib/finance/transfer-detection';
import { formatDayMonth } from '@/lib/format-date';
import type { BankAccount, MockTransaction, TrueLayerConnection } from '../../finance-types';
import { formatGBP, formatWholeGBP } from '../../utils/calculations';

/** Whole pounds, for rows and totals. Under a pound keeps its pence, so 30p owed does not read as £0. */
export const pounds = (n: number): string => {
  const size = Math.abs(n);
  return `${n < 0 ? '−' : ''}${size > 0 && size < 1 ? formatGBP(size) : formatWholeGBP(size)}`;
};

/** Short enough to sit on a column a fingertip wide: 42p, £950, £1.2k, £13k. */
export const compact = (n: number): string =>
  n > 0 && n < 0.995 ? `${Math.round(n * 100)}p` : n < 999.5 ? `£${Math.round(n)}` : `£${n < 10_000 ? Math.round(n / 100) / 10 : Math.round(n / 1000)}k`;

export const plural = (n: number, one: string): string => `${n.toLocaleString('en-GB')} ${one}${n === 1 ? '' : 's'}`;

const KIND: Record<BankAccount['type'], string> = { checking: 'Current', savings: 'Savings', credit: 'Card', investment: 'Investments' };
export const kindOf = (account: BankAccount): string => (isPensionAccount(account) ? 'Pension' : KIND[account.type]);

/** What tells accounts at one bank apart: `Savings · 4.1% · ••2041`. */
export const accountTail = (account: BankAccount): string =>
  [kindOf(account), account.interestRate != null && `${account.interestRate}%`, account.accountNumberLast4 && `••${account.accountNumberLast4}`]
    .filter(Boolean).join(' · ');

/**
 * A card is asked for by what is owed and kept as money below nought; the same
 * turn both ways. `|| 0` clears a minus nought.
 */
export const typedBalance = (type: BankAccount['type'], pounds: number): number => (type === 'credit' ? -pounds : pounds) || 0;

/**
 * Remembers a balance the owner typed on an account kept by hand, and the day.
 * `was` is the balance the form opened with: left alone, it may be the followed one, so it is not restamped.
 */
export const stampTyped = <T extends Pick<BankAccount, 'type' | 'balance'>>(account: T, id: string | undefined, was?: number): T =>
  (id?.startsWith('tl_') || account.type === 'credit' || account.balance === was
    ? account
    : { ...account, balanceTyped: account.balance, balanceTypedOn: toISODate(new Date()) });

/**
 * The open hand-kept savings accounts, with a typed balance, that a linked account at the same bank has paid to or from.
 * A payment of any date counts, as in the database: interest runs from the day typed, before the next payment.
 */
export function followedAccounts(accounts: readonly BankAccount[], transactions: readonly MockTransaction[]): Set<string> {
  const bank = (account: BankAccount) => account.issuer.trim().toLowerCase();
  const linkedBanks = new Map(accounts.filter(a => a.id.startsWith('tl_')).map(a => [a.id, bank(a)]));
  return new Set(accounts
    .filter(account => !account.id.startsWith('tl_') && account.type === 'savings' && !account.closedOn && account.balanceTypedOn && bank(account)
      && transactions.some(tx => linkedBanks.get(tx.bankAccountId || tx.accountId || '') === bank(account)
        && namesOwnAccount(bankWording(tx), [account.name])))
    .map(account => account.id));
}

/** Interest as typed. Blank is not known, null; undefined is something that is not a rate. */
export const rateOf = (text: string): number | null | undefined => {
  if (text.trim() === '') return null;
  const rate = Number(text);
  return rate >= 0 && rate <= 100 ? rate : undefined;
};

export const owedWord = (type: BankAccount['type']): string => (type === 'credit' ? 'owed' : 'overdrawn');

/** Cash less what cards and overdrafts owe. Rounded before the sum, so what is shown adds up. */
export function wholeCash(accounts: readonly BankAccount[]): { cash: number; owed: number; net: number } {
  const { cashAndSavings, liveCreditCardDebt, overdrawn } = computeLiquidCash(accounts);
  const [cash, owed] = [Math.round(cashAndSavings), Math.round(liveCreditCardDebt + overdrawn)];
  return { cash, owed, net: cash - owed };
}

/* ---- Bank connections ---- */

const DAY = 86_400_000;
const SOON_DAYS = 14;
/** A consent runs 90 days. Used where the bank did not say when it ends. */
const CONSENT_DAYS = 90;

export interface BankLink {
  connectionId: string;
  state: 'ok' | 'soon' | 'stopped';
  /** Null when neither the bank nor the connection says. */
  daysLeft: number | null;
  /** ISO time the bank stops sharing. */
  endsAt: string | null;
}

export function bankLink(connection: TrueLayerConnection, now: number): BankLink {
  const given = connection.consent_expires_at ?? (connection.created_at ? new Date(Date.parse(connection.created_at) + CONSENT_DAYS * DAY).toISOString() : null);
  const daysLeft = given ? Math.max(0, Math.ceil((Date.parse(given) - now) / DAY)) : null;
  return {
    connectionId: connection.id,
    daysLeft,
    endsAt: given,
    state: daysLeft === null || daysLeft > SOON_DAYS ? 'ok' : daysLeft === 0 ? 'stopped' : 'soon',
  };
}

/** Each bank's connection, by the key `groupByBank` gives it. A bank linked twice shows the one that ends first. */
export function linksByBank(connections: readonly TrueLayerConnection[], now: number): Map<string, BankLink> {
  const byBank = new Map<string, BankLink>();
  for (const connection of connections) {
    const { key } = bankOf(connection.provider_name);
    const link = bankLink(connection, now);
    const other = byBank.get(key);
    if (!other || (link.daysLeft ?? Infinity) < (other.daysLeft ?? Infinity)) byBank.set(key, link);
  }
  return byBank;
}

/** Banks sync every night, so this long without is two nights missed. */
const BEHIND = 2 * DAY;

export interface BankBehind { name: string; why: 'stopped' | 'late'; since: string }

const linkedBanks = (accounts: readonly BankAccount[]) =>
  new Set(accounts.filter(account => account.id.startsWith('tl_') && !account.closedOn).map(account => bankOf(account.issuer?.trim() || account.name).key));

/** Banks whose newest payments are missing: sharing has ended, or nothing has come for two nights. Only those that keep an open account here. */
export function banksBehind(connections: readonly TrueLayerConnection[], accounts: readonly BankAccount[], now: number): BankBehind[] {
  const kept = linkedBanks(accounts);
  return connections.flatMap((connection): BankBehind[] => {
    const { key, name } = bankOf(connection.provider_name);
    if (!kept.has(key)) return [];
    const found = (why: BankBehind['why'], since: string): BankBehind[] => {
      kept.delete(key); // A bank linked twice is named once.
      return [{ name, why, since }];
    };
    const link = bankLink(connection, now);
    if (link.state === 'stopped') return found('stopped', link.endsAt!);
    // One linked or renewed a moment ago has not synced yet. Renewing keeps `created_at` and moves `backfilled_from` to that day.
    const last = connection.last_synced_at ?? connection.backfilled_from ?? connection.created_at;
    return last && now - Date.parse(last) >= BEHIND ? found('late', last) : [];
  });
}

export interface LastPayment {
  /** The day, `YYYY-MM-DD`. */
  on: string;
  /** The newest payment that came from a file, which one typed since does not hide. */
  fileOn?: string;
}

/** Each account's newest payment up to today, in or out. One dated ahead has not happened yet. */
export function lastPayments(transactions: readonly MockTransaction[], today: string): Map<string, LastPayment> {
  const last = new Map<string, LastPayment>();
  for (const { id, date, bankAccountId, accountId } of transactions) {
    const account = bankAccountId || accountId;
    if (!account || !date || date > today) continue;
    const was = last.get(account);
    const fileOn = isFromFile(id) && date > (was?.fileOn ?? '') ? date : was?.fileOn;
    last.set(account, { on: was && was.on > date ? was.on : date, fileOn });
  }
  return last;
}

/** Banks known only from a file, none of them linked, and the day it ends, once that is two weeks back: nothing newer on them can be found. */
export function filesBehind(accounts: readonly BankAccount[], last: ReadonlyMap<string, LastPayment>, today: string): { name: string; on: string }[] {
  const banks = new Map<string, { name: string; on: string }>();
  const open = accounts.filter(account => !account.closedOn);
  const bank = (account: BankAccount) => bankOf(account.issuer?.trim() || account.name);
  const linked = new Set(open.filter(account => account.id.startsWith('tl_')).map(account => bank(account).key));
  for (const account of open) {
    const paid = last.get(account.id);
    const { key, name } = bank(account);
    if (!paid?.fileOn || linked.has(key)) continue;
    if (paid.fileOn > (banks.get(key)?.on ?? '')) banks.set(key, { name, on: paid.fileOn });
  }
  return [...banks.values()].filter(bank => epochDay(today) - epochDay(bank.on) > 14);
}

/**
 * Banks whose payments stop before a month ends, and the last day there is. A linked one counts from its last sync, not from
 * when sharing ended. A file says nothing of a quiet last week, so it may end up to a week early; one that ended over a month
 * before is of a bank out of use, and savings can go a month with no payment at all.
 */
export function banksShortOf(month: string, connections: readonly TrueLayerConnection[], accounts: readonly BankAccount[], last: ReadonlyMap<string, LastPayment>): { name: string; on: string }[] {
  const next = addMonths(month, 1);
  const linked = linkedBanks(accounts);
  const synced = new Map<string, { name: string; on: string }>();
  for (const { provider_name, last_synced_at, backfilled_from, created_at } of connections) {
    const { key, name } = bankOf(provider_name);
    const on = (last_synced_at ?? backfilled_from ?? created_at ?? '').slice(0, 10);
    if (on && linked.has(key) && on > (synced.get(key)?.on ?? '')) synced.set(key, { name, on });
  }
  return [
    ...[...synced.values()].filter(bank => bank.on < `${next}-01`),
    ...filesBehind(accounts.filter(account => account.type !== 'savings'), last, `${next}-08`).filter(bank => bank.on >= `${addMonths(month, -1)}-01`),
  ];
}

/** `28 Dec`, with the year once it is over half a year back and the day alone could mean another one. */
export const lastPaymentDay = ({ on }: Pick<LastPayment, 'on'>, today: string): string => formatDayMonth(on, { withYear: epochDay(today) - epochDay(on) > 183 });

/** Whether the bank keeps an account up to date. Only accounts it made, ids `tl_`, can be. */
export const feedOf = (account: BankAccount, link: BankLink | undefined, follows = false, last?: LastPayment): 'linked' | 'stopped' | 'payments' | 'file' | 'hand' =>
  (!account.id.startsWith('tl_') ? (follows ? 'payments' : last?.fileOn ? 'file' : 'hand') : link && link.state !== 'stopped' ? 'linked' : 'stopped');

export const FEED_WORDS = { linked: 'Linked', stopped: 'Not updating', payments: 'From payments', file: 'From a file', hand: 'By hand' } as const;
export type Feed = keyof typeof FEED_WORDS;
export type ListFeed = 'linked' | 'hand' | 'stopped';

/** List rows simplify feed states into Linked vs By hand (plus Not updating when a bank link stopped). */
export const listFeedOf = (feed: Feed): ListFeed =>
  (feed === 'stopped' ? 'stopped' : feed === 'linked' || feed === 'payments' ? 'linked' : 'hand');

/** A month and a couple of days. A file does not say which days it covers, so its newest payment stands in for its end. */
const FILE_DAYS = 33;
/** An empty account this far behind its bank's newest file is taken to be out of use. */
const QUIET_DAYS = 31;
/** A balance typed longer ago than this is asked for again. */
const TYPED_DAYS = 31;

/** About when the next statement is out, early where a statement's last days had no payments. */
export const nextFileDay = (fileOn: string): string => isoOfEpochDay(epochDay(fileOn)! + FILE_DAYS);

export interface Upkeep {
  feed: Feed;
  /** What the owner has to bring now. */
  due?: 'file' | 'balance';
  /** The next statement's day, where none is due. */
  nextFile?: string;
}

/**
 * How an account is kept, and whether it is the owner's turn. `files` is from `filesByBank`:
 * an empty account its bank's files have moved on from is not asked for. A card is, as one paid off is still in use.
 * Savings can go weeks without a payment, so they wait for the bank's next file, not their own. `shares` is null when not known.
 */
export function upkeepOf({ account, shares }: { account: BankAccount; shares: number | null }, feed: Feed, last: LastPayment | undefined, files: ReadonlyMap<string, string>, today: string): Upkeep {
  const daysSince = (day: string) => epochDay(today)! - epochDay(day)!;
  if (feed === 'file' && last?.fileOn) {
    const { fileOn } = last;
    const bankFileOn = files.get(bankKey(account)) ?? fileOn;
    if (!account.balance && account.type !== 'credit' && daysSince(fileOn) - daysSince(bankFileOn) > QUIET_DAYS) return { feed };
    const nextFile = nextFileDay(account.type === 'savings' ? bankFileOn : fileOn);
    return nextFile <= today ? { feed, due: 'file' } : { feed, nextFile };
  }
  // No day is kept for a card's typed balance, and shares carry prices of their own.
  const typed = feed === 'hand' && account.type !== 'credit' && shares === 0;
  return typed && (!account.balanceTypedOn || daysSince(account.balanceTypedOn) > TYPED_DAYS) ? { feed, due: 'balance' } : { feed };
}

const bankKey = (account: BankAccount): string => bankOf(account.issuer?.trim() || account.name).key;

/** The newest day any open account of each bank has from a file, by the key `groupByBank` gives it. */
export function filesByBank(accounts: readonly BankAccount[], last: ReadonlyMap<string, LastPayment> | null): Map<string, string> {
  const files = new Map<string, string>();
  for (const account of accounts) {
    const fileOn = account.closedOn ? undefined : last?.get(account.id)?.fileOn;
    if (fileOn && fileOn > (files.get(bankKey(account)) ?? '')) files.set(bankKey(account), fileOn);
  }
  return files;
}

/** `File to add`, or `2 files to add` for a bank with more than one. Never "balance due", which is money owed. */
export const dueWords = (due: 'file' | 'balance', count = 1): string => {
  const what = count === 1 ? (due === 'file' ? 'File' : 'Balance') : plural(count, due);
  return `${what} to ${due === 'file' ? 'add' : 'update'}`;
};

/** For a row: `stopped 2 Dec`, `renew soon`, or nothing. */
export const linkNote = (link: BankLink | undefined): string =>
  link?.state === 'stopped' ? `stopped ${formatDayMonth(link.endsAt)}` : link?.state === 'soon' ? 'renew soon' : '';

/** The same, with room for a sentence. */
export const linkSentence = (link: BankLink): string =>
  link.state === 'stopped' ? `Stopped sharing on ${formatDayMonth(link.endsAt)}` : `Sharing ends in ${plural(link.daysLeft ?? 0, 'day')}`;

/* ---- Net worth ---- */

/** `2026-12` as `Dec 2026`. */
export const monthYear = (month: string): string => formatIsoMonthYear(`${month}-01`);

/** The monthly series as dated points: each month stands at its last day, the running one at today. */
export const datedPoints = (series: readonly NetWorthHistoryPoint[], today: string): NetWorthPoint[] =>
  series.map(({ month, netWorth, assets, liabilities }) => {
    const lastDay = `${month}-${getDaysInMonth(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1)}`;
    return { capturedOn: lastDay < today ? lastDay : today, netWorth, assets, liabilities };
  });

/**
 * `£5,200 saved, £4,400 from markets and debt`. Only a recorded start knows what
 * shares and debts were then. A month worked back holds them at today's value, so
 * what is left over is moves between accounts and accounts that came later.
 */
export function splitWords({ saved, rest }: { saved: number; rest: number }, recorded: boolean): string {
  const kept = `${pounds(Math.abs(saved))} ${saved < 0 ? 'more spent than came in' : 'saved'}`;
  if (Math.abs(rest) < 0.5) return kept;
  const size = pounds(Math.abs(rest));
  return `${kept}, ${recorded ? `${size} ${rest < 0 ? 'lost to' : 'from'} markets and debt` : `${rest < 0 ? '−' : '+'}${size} other changes`}`;
}

/** Past this share of the line a milestone's words stand before its dot; up to it, after. */
export const BEFORE_FROM = 0.4;

/** At most three, the newest first, and none so near another that their words would run together. */
export function spacedMilestones(milestones: readonly NetWorthMilestone[], series: readonly NetWorthHistoryPoint[]): NetWorthMilestone[] {
  const at = new Map(series.map((p, i) => [p.month, i]));
  const worths = [0, ...series.map(p => p.netWorth)];
  const range = Math.max(...worths) - Math.min(...worths);
  const before = (index: number) => index > series.length * BEFORE_FROM;
  /** The share of the line two need between them: more when level with each other, most when their words face. */
  const apart = (a: { index: number; milestone: NetWorthMilestone }, b: { index: number; milestone: NetWorthMilestone }) =>
    Math.abs(a.milestone.netWorth - b.milestone.netWorth) > range * 0.15 ? 0.3 : before(a.index) === before(b.index) ? 0.45 : 0.9;
  const kept: { index: number; milestone: NetWorthMilestone }[] = [];
  for (const milestone of [...milestones].reverse()) {
    const index = at.get(milestone.month);
    if (index === undefined || kept.length === 3) continue;
    const next = { index, milestone };
    if (kept.every(k => Math.abs(k.index - index) >= series.length * apart(k, next))) kept.push(next);
  }
  return kept.map(k => k.milestone);
}

/** Few enough words to stand beside a dot on the line. */
export const milestoneLabel = ({ kind, level, month }: NetWorthMilestone): string =>
  `${kind === 'crossed_zero' ? 'Above £0' : kind === 'new_level' ? compactSigned(level) : `+${compact(level)}`} ${monthYear(month)}`;
const compactSigned = (n: number): string => (n < 0 ? `−${compact(-n)}` : compact(n));
