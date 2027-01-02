/**
 * Cashback earned: all-time, per account, per year, and per month.
 *
 * Pure and deterministic (no "today"): sums in integer pence so totals never
 * drift. Sign convention: `amount > 0` is money out, `amount < 0` is money in.
 * Only money-in rows whose name looks like a cashback payout count; a
 * money-out "cashback" row is a till cash withdrawal, never an earning.
 */
import { bankWording } from '../../../supabase/functions/_shared/payee-name';
import { bankOf } from './bank-groups';
import { addPounds } from './budget-plan';
import type { BankAccount, MockTransaction } from './types';

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const CASHBACK_RES = [/\bcash\s?-?back\b/i, /\brebate\b/i, /^from rewards$/i];
const EXCLUDE_RE = /refund|reversal/i;

const COUNTRY_TOKENS = new Set(['gb', 'gbr', 'uk']);
/** Largest money-in a nameless card credit may be and still read as cashback; bigger ones are repayments. */
const NAMELESS_MAX_PENCE = 5000;

export type CashbackInput = Pick<MockTransaction, 'id' | 'name' | 'amount' | 'date' | 'bankAccountId' | 'accountId'> & {
  merchant?: string | null;
  category?: string | null;
};

export interface CashbackContext {
  accounts?: readonly { id: string; issuer?: string | null; type?: string }[];
  /** Transfer-linked row ids; blocks only the nameless-credit path. */
  excludedIds?: ReadonlySet<string>;
}

type CashbackAccount = NonNullable<CashbackContext['accounts']>[number];

export interface CashbackSummary {
  /** Positive GBP, rounded to pence. */
  total: number;
  count: number;
  firstDate: string | null;
  lastDate: string | null;
  /** Sorted by total desc, then accountId asc (null last). */
  byAccount: { accountId: string | null; total: number; count: number; lastDate: string }[];
  /** Ascending. */
  byYear: { year: number; total: number; count: number }[];
  /** Ascending, contiguous from first to last month, zero-filled. */
  byMonth: { key: string; total: number; count: number }[];
}

// Santander's TrueLayer feed gives cashback credits no description, only a country code.
function isNamelessName(name: string) {
  return name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .every(t => !t || COUNTRY_TOKENS.has(t));
}

function isNamelessSantanderCredit(
  tx: { id?: string; name: string; merchant?: string | null; amount: number; bankAccountId?: string | null; accountId?: string | null },
  accountById: ReadonlyMap<string, CashbackAccount>,
  excludedIds: ReadonlySet<string> | undefined,
) {
  if (!isNamelessName(bankWording(tx))) return false;
  if (tx.id !== undefined && excludedIds?.has(tx.id)) return false;
  if (Math.round(-tx.amount * 100) > NAMELESS_MAX_PENCE) return false;
  const acc = accountById.get(tx.bankAccountId ?? tx.accountId ?? '');
  return acc?.type === 'credit' && /santander/i.test(acc.issuer ?? '');
}

function matches(
  tx: { id?: string; name: string; merchant?: string | null; category?: string | null; amount: number; bankAccountId?: string | null; accountId?: string | null },
  accountById: ReadonlyMap<string, CashbackAccount>,
  excludedIds: ReadonlySet<string> | undefined,
): boolean {
  if (!Number.isFinite(tx.amount) || tx.amount >= 0) return false;
  const name = bankWording(tx).trim();
  if (EXCLUDE_RE.test(name)) return false;
  if (CASHBACK_RES.some(re => re.test(name))) return true;
  if (tx.category?.trim().toLowerCase() === 'cashback' && !(tx.id !== undefined && excludedIds?.has(tx.id))) return true;
  return isNamelessSantanderCredit(tx, accountById, excludedIds);
}

const indexAccounts = (context?: CashbackContext) =>
  new Map((context?.accounts ?? []).map(a => [a.id, a] as const));

export function isCashbackTransaction(
  tx: { id?: string; name: string; merchant?: string | null; category?: string | null; amount: number; bankAccountId?: string | null; accountId?: string | null },
  context?: CashbackContext,
): boolean {
  return matches(tx, indexAccounts(context), context?.excludedIds);
}

/** The newest cashback up to `today`, with which account it went to. */
export const latestCashback = <T extends Parameters<typeof isCashbackTransaction>[0] & { date: string }>(rows: readonly T[], context: CashbackContext, today: string) => {
  const last = rows.reduce<T | null>((newest, row) => (row.date <= today && row.date > (newest?.date ?? '') && isCashbackTransaction(row, context) ? row : newest), null);
  return last && { date: last.date, amount: Math.abs(last.amount), accountId: last.bankAccountId || last.accountId || '' };
};

function parseIso(raw: string | null | undefined) {
  if (!raw) return null;
  const m = ISO_DATE_RE.exec(raw.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { iso: `${m[1]}-${m[2]}-${m[3]}`, year, month };
}

const fromPence = (pence: number) => Math.round(pence) / 100;

export function summarizeCashback(transactions: readonly CashbackInput[], context?: CashbackContext): CashbackSummary {
  const accountById = indexAccounts(context);
  let totalPence = 0;
  let count = 0;
  let firstDate: string | null = null;
  let lastDate: string | null = null;
  let first = { year: 0, month: 0 };
  let last = { year: 0, month: 0 };
  const accounts = new Map<string | null, { pence: number; count: number; lastDate: string }>();
  const years = new Map<number, { pence: number; count: number }>();
  const months = new Map<string, { pence: number; count: number }>();

  for (const tx of transactions) {
    if (!matches(tx, accountById, context?.excludedIds)) continue;
    const d = parseIso(tx.date);
    if (!d) continue;
    const pence = Math.round(-tx.amount * 100);
    if (pence <= 0) continue;

    totalPence += pence;
    count += 1;
    if (!firstDate || d.iso < firstDate) {
      firstDate = d.iso;
      first = d;
    }
    if (!lastDate || d.iso > lastDate) {
      lastDate = d.iso;
      last = d;
    }

    const add = <K>(map: Map<K, { pence: number; count: number }>, key: K) => {
      const b = map.get(key);
      if (b) {
        b.pence += pence;
        b.count += 1;
      } else {
        map.set(key, { pence, count: 1 });
      }
    };
    add(years, d.year);
    add(months, `${d.year}-${String(d.month).padStart(2, '0')}`);

    const acc = tx.bankAccountId ?? tx.accountId ?? null;
    const a = accounts.get(acc);
    if (a) {
      a.pence += pence;
      a.count += 1;
      if (d.iso > a.lastDate) a.lastDate = d.iso;
    } else {
      accounts.set(acc, { pence, count: 1, lastDate: d.iso });
    }
  }

  const byMonth: CashbackSummary['byMonth'] = [];
  if (firstDate && lastDate) {
    let y = first.year;
    let m = first.month;
    while (y < last.year || (y === last.year && m <= last.month)) {
      const key = `${y}-${String(m).padStart(2, '0')}`;
      const b = months.get(key);
      byMonth.push({ key, total: b ? fromPence(b.pence) : 0, count: b?.count ?? 0 });
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
    }
  }

  const byAccount = [...accounts.entries()]
    .map(([accountId, b]) => ({ accountId, total: fromPence(b.pence), count: b.count, lastDate: b.lastDate, pence: b.pence }))
    .sort((a, b) => {
      if (b.pence !== a.pence) return b.pence - a.pence;
      if (a.accountId === b.accountId) return 0;
      if (a.accountId === null) return 1;
      if (b.accountId === null) return -1;
      return a.accountId < b.accountId ? -1 : 1;
    })
    .map(({ pence: _pence, ...rest }) => rest);

  return {
    total: fromPence(totalPence),
    count,
    firstDate,
    lastDate,
    byAccount,
    byYear: [...years.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([year, b]) => ({ year, total: fromPence(b.pence), count: b.count })),
    byMonth,
  };
}

export interface BankCashback { key: string; name: string; accounts: number; total: number; count: number; lastDate: string }

/** Each bank's cashback as one figure, however many of its accounts it was paid into. The most first. */
export function cashbackByBank(rows: CashbackSummary['byAccount'], accounts: readonly Pick<BankAccount, 'id' | 'name' | 'issuer'>[]): BankCashback[] {
  const byId = new Map(accounts.map(a => [a.id, a]));
  const banks = new Map<string, BankCashback>();
  for (const { accountId, total, count, lastDate } of rows) {
    const account = accountId === null ? undefined : byId.get(accountId);
    const bank = account ? bankOf(account.issuer?.trim() || account.name)
      : accountId === null ? { key: 'unlinked:', name: 'Unlinked account' } : { key: 'removed:', name: 'Removed accounts' };
    const was = banks.get(bank.key);
    banks.set(bank.key, {
      ...bank,
      accounts: (was?.accounts ?? 0) + 1,
      total: addPounds(was?.total ?? 0, total),
      count: (was?.count ?? 0) + count,
      lastDate: was && was.lastDate > lastDate ? was.lastDate : lastDate,
    });
  }
  return [...banks.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}
