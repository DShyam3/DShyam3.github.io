/** The list, filters and small sums behind Spending's payments. Pure: rows in, rows and pounds out. */

import type { Cell } from '@/lib/csv';
import { categoryName, countsUnder } from '@/lib/finance/budget-carry';
import { epochDay, getDaysInMonth } from '@/lib/finance/dates';
import { canonicalMerchantName, unaccented } from '@/lib/finance/merchant';
import { shopSlugOf } from '@/lib/finance/merchant-category';
import { isUncategorisedTransaction } from '@/lib/finance/review';
import { REFUND_MATCH_WINDOW_DAYS } from '@/lib/finance/tx-netting';
import type { SplitPart } from '@/lib/finance/tx-splits';
import type { BankAccount, Goal, MockTransaction } from '../../finance-types';
import type { CategoryPick } from './spending-model';

export type PaymentKind = 'all' | 'out' | 'in' | 'own' | 'no-category';
export type PaymentSort = 'newest' | 'oldest' | 'largest' | 'smallest';

export interface PaymentFilter {
  query: string;
  category: CategoryPick | null;
  shop: string | null;
  account: string | null;
  /** YYYY-MM-DD, both ends included. Null on both is all time. */
  from: string | null;
  to: string | null;
  kind: PaymentKind;
  sort: PaymentSort;
}

/** The parts of a view that are somebody's words: handed over beside an address, never in it. */
export type PaymentWords = Pick<PaymentFilter, 'query' | 'category' | 'shop'> & { profile: string | null };

/** The parts of a view of the payments an address may hold: ids, fixed choices and dates. */
export const ADDRESS_PARTS = ['group', 'account', 'kind', 'sort', 'from', 'to'] as const;

/**
 * Those parts, without the ones the page opens with. The dates go in with a kind of payment, because a link
 * to one without dates means every month. `group` is the budget category picked, where one was.
 */
export const filterAddress = ({ account, kind, sort, from, to }: PaymentFilter, start: PaymentFilter, group?: string): Partial<Record<(typeof ADDRESS_PARTS)[number], string>> => ({
  ...(group && { group }),
  ...(account && { account }),
  ...(kind !== start.kind && { kind }),
  ...(sort !== start.sort && { sort }),
  ...((kind !== start.kind || from !== start.from || to !== start.to) && { from: from ?? '', to: to ?? '' }),
});

type Splits = ReadonlyMap<string, readonly SplitPart[]>;
type Guesses = ReadonlyMap<string, string>;

const toPence = (amount: number): number => Math.round(amount * 100);
/** A name with no Latin letters has no slug, and is its own shop rather than one with every other such name. */
export const shopId = (raw: string): string => shopSlugOf(raw) || raw.trim().toLowerCase();
export const shopSlug = (tx: Pick<MockTransaction, 'merchant' | 'name'>): string => shopId(tx.merchant || tx.name);

/** A payment nobody has filed: not split, and not the owner's own money moving. */
export const needsCategory = (tx: MockTransaction, splits: Splits, ownMoney: ReadonlySet<string>): boolean =>
  isUncategorisedTransaction(tx) && !splits.has(tx.id) && !ownMoney.has(tx.id);

/** The category a whole payment counts under, named as Cash flow names it. */
export const countedAs = (tx: MockTransaction, guesses: Guesses): string => guesses.get(tx.id) ?? countsUnder(tx.category);

const matchesQuery = (tx: MockTransaction, query: string, splits: Splits, guesses: Guesses): boolean => {
  const text = [tx.name, tx.merchant, tx.category, guesses.get(tx.id), tx.notes, ...(tx.tags ?? []), ...(splits.get(tx.id) ?? []).map(part => part.category)];
  if (text.some(value => value?.toLowerCase().includes(query))) return true;
  // The name on screen is a tidied one, and Cash flow links by it.
  const raw = tx.merchant || tx.name;
  if (unaccented(canonicalMerchantName(raw)).includes(unaccented(query)) || shopId(raw) === shopId(query)) return true;
  const digits = query.replace(/[£,\s]/g, '');
  return /^\d+(\.\d*)?$/.test(digits) && Math.abs(tx.amount).toFixed(2).startsWith(digits);
};

export function filterPayments(
  transactions: readonly MockTransaction[],
  filter: PaymentFilter,
  splits: Splits,
  ownMoney: ReadonlySet<string>,
  guesses: Guesses,
): MockTransaction[] {
  const query = filter.query.trim().toLowerCase();
  const names = filter.category && new Set(filter.category.names);
  const rows = transactions.filter(tx => {
    const day = tx.date.slice(0, 10);
    if (filter.from && day < filter.from) return false;
    if (filter.to && day > filter.to) return false;
    if (filter.account && (tx.bankAccountId || tx.accountId) !== filter.account) return false;
    if (names) {
      const parts = splits.get(tx.id);
      if (parts ? !parts.some(part => names.has(categoryName(part.category))) : !names.has(categoryName(countedAs(tx, guesses)))) return false;
    }
    if (filter.shop && shopSlug(tx) !== filter.shop) return false;
    if (filter.kind === 'out' && (tx.amount <= 0 || ownMoney.has(tx.id))) return false;
    if (filter.kind === 'in' && (tx.amount >= 0 || ownMoney.has(tx.id))) return false;
    if (filter.kind === 'own' && !ownMoney.has(tx.id)) return false;
    if (filter.kind === 'no-category' && !needsCategory(tx, splits, ownMoney)) return false;
    return !query || matchesQuery(tx, query, splits, guesses);
  });
  const newest = (a: MockTransaction, b: MockTransaction) => b.date.localeCompare(a.date);
  const order: Record<PaymentSort, (a: MockTransaction, b: MockTransaction) => number> = {
    newest,
    oldest: (a, b) => newest(b, a),
    largest: (a, b) => Math.abs(b.amount) - Math.abs(a.amount) || newest(a, b),
    smallest: (a, b) => Math.abs(a.amount) - Math.abs(b.amount) || newest(a, b),
  };
  return rows.sort(order[filter.sort]);
}

/** Months with a payment in them, newest first, as YYYY-MM. */
export const paymentMonths = (transactions: readonly { date: string }[]): string[] =>
  [...new Set(transactions.map(tx => tx.date.slice(0, 7)))].sort((a, b) => b.localeCompare(a));

export const monthRange = (month: string): { from: string; to: string } => {
  const [year, number] = month.split('-').map(Number) as [number, number];
  return { from: `${month}-01`, to: `${month}-${String(getDaysInMonth(year, number - 1)).padStart(2, '0')}` };
};

/** The month a range covers exactly, or null for any other range. */
export const wholeMonth = (from: string | null, to: string | null): string | null => {
  if (!from || !to) return null;
  const month = from.slice(0, 7);
  const range = monthRange(month);
  return range.from === from && range.to === to ? month : null;
};

export const yearRange = (year: string): { from: string; to: string } => ({ from: `${year}-01-01`, to: `${year}-12-31` });

/** The calendar year a range covers exactly, or null for any other range. */
export const wholeYear = (from: string | null, to: string | null): string | null => {
  const year = from?.slice(0, 4);
  return year && from === `${year}-01-01` && to === `${year}-12-31` ? year : null;
};

export interface PaymentDay {
  date: string;
  rows: MockTransaction[];
  /** Spending on the rows shown: refunds taken off, the owner's own money left out. */
  spent: number;
}

/**
 * Rows already in date order, by day. `ledgerAmounts` holds what each payment counts for as spending.
 * Only the first `drawn` rows are listed, but the last day's total still counts the whole day.
 */
export function paymentDays(rows: readonly MockTransaction[], ledgerAmounts: ReadonlyMap<string, number>, drawn = rows.length): PaymentDay[] {
  const days: (PaymentDay & { pence: number })[] = [];
  for (const [i, tx] of rows.entries()) {
    let day = days[days.length - 1];
    if (day?.date !== tx.date) {
      if (i >= drawn) break;
      days.push(day = { date: tx.date, rows: [], spent: 0, pence: 0 });
    }
    if (i < drawn) day.rows.push(tx);
    day.pence += Math.max(0, toPence(ledgerAmounts.get(tx.id) ?? 0));
  }
  return days.map(({ date, rows: list, pence }) => ({ date, rows: list, spent: pence / 100 }));
}

/** Categories filled in by the classifier, for payments nobody filed: shown as guesses. */
export function guessedCategories(
  transactions: readonly MockTransaction[],
  ledger: readonly MockTransaction[],
): Map<string, string> {
  const unfiled = new Set(transactions.filter(isUncategorisedTransaction).map(tx => tx.id));
  return new Map(ledger.filter(tx => unfiled.has(tx.id) && !isUncategorisedTransaction(tx)).map(tx => [tx.id, tx.category]));
}

/** Money in that could be this payment, or what is left of it, coming back: the same shop first, then the soonest. */
export function refundChoices(
  payment: MockTransaction,
  transactions: readonly MockTransaction[],
  matched: readonly { parentTransactionId: string; inflowTransactionId: string }[],
  ownMoney: ReadonlySet<string>,
): MockTransaction[] {
  const paid = epochDay(payment.date);
  if (paid === undefined || payment.amount <= 0) return [];
  const slug = shopSlug(payment);
  const taken = new Set([...ownMoney, ...matched.map(link => link.inflowTransactionId)]);
  const back = new Set(matched.filter(link => link.parentTransactionId === payment.id).map(link => link.inflowTransactionId));
  const left = transactions.reduce((pence, tx) => (back.has(tx.id) ? pence + toPence(tx.amount) : pence), toPence(payment.amount));
  return transactions
    .filter(tx => {
      const day = epochDay(tx.date);
      return tx.amount < 0 && !taken.has(tx.id) && toPence(-tx.amount) <= left
        && day !== undefined && day >= paid && day - paid <= REFUND_MATCH_WINDOW_DAYS;
    })
    .map(tx => ({ tx, sameShop: shopSlug(tx) === slug }))
    .sort((a, b) => Number(b.sameShop) - Number(a.sameShop) || a.tx.date.localeCompare(b.tx.date))
    .map(({ tx }) => tx);
}

/** Payments as rows for a spreadsheet, headings first. */
export function paymentRows(
  transactions: readonly MockTransaction[],
  splits: Splits,
  bankAccounts: readonly BankAccount[],
  goals: readonly Goal[],
): Cell[][] {
  const accounts = new Map(bankAccounts.map(account => [account.id, account.name]));
  const goalNames = new Map(goals.map(goal => [goal.id, goal.name]));
  return [
    ['Date', 'Name', 'Category', 'Amount', 'Account', 'Goal', 'Notes', 'Tags', 'ID'],
    ...transactions.map(tx => [
      tx.date.slice(0, 10),
      tx.name,
      splits.get(tx.id)?.map(part => `${part.category} ${part.amount.toFixed(2)}`).join('; ') ?? tx.category ?? '',
      tx.amount,
      accounts.get(tx.bankAccountId || tx.accountId || '') ?? '',
      goalNames.get(tx.goalId ?? '') ?? '',
      tx.notes ?? '',
      (tx.tags ?? []).join(', '),
      tx.id,
    ]),
  ];
}
