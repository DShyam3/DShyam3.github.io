/** Resolves which bank account or card pays a bill or subscription, and groups items by paying account. Pure. */
import type { BankAccount } from '@/lib/finance/types';

export const NO_ACCOUNT = '__none__';

export interface PayingAccountInfo {
  id: string;
  name: string;
  /** Issuer or account name passed to `BankLogo`. */
  bank: string;
}

export interface AccountBucket {
  id: string;
  name: string;
  bank: string | null;
  count: number;
}

/**
 * Prefers the newest real bank payment's account (so moving a direct debit or subscription shows up
 * as soon as the first payment lands on the new account), falling back to the bill's saved `linkedAccountId`.
 */
export function payingAccountOf(
  accounts: ReadonlyMap<string, Pick<BankAccount, 'id' | 'name' | 'issuer'>>,
  linkedAccountId: string | undefined,
  latestPayment?: { bankAccountId?: string; accountId?: string },
): PayingAccountInfo | null {
  const fromPayment = latestPayment?.bankAccountId || latestPayment?.accountId;
  const account = (fromPayment ? accounts.get(fromPayment) : undefined)
    ?? (linkedAccountId ? accounts.get(linkedAccountId) : undefined);
  if (!account) return null;
  return {
    id: account.id,
    name: account.name,
    bank: account.issuer?.trim() || account.name,
  };
}

/** Counts items per paying account, largest first, with unset items grouped last under `NO_ACCOUNT`. */
export function accountBuckets<T>(
  items: readonly T[],
  accountOf: (item: T) => PayingAccountInfo | null,
): AccountBucket[] {
  const map = new Map<string, AccountBucket>();
  for (const item of items) {
    const account = accountOf(item);
    const id = account?.id ?? NO_ACCOUNT;
    const existing = map.get(id);
    if (existing) {
      existing.count += 1;
    } else {
      map.set(id, {
        id,
        name: account?.name ?? 'Not set',
        bank: account?.bank ?? null,
        count: 1,
      });
    }
  }
  return [...map.values()].sort((a, b) => {
    if (a.id === NO_ACCOUNT) return 1;
    if (b.id === NO_ACCOUNT) return -1;
    return b.count - a.count || a.name.localeCompare(b.name);
  });
}

/** Whether an item matches the active account filter (`'all'`, an account id, or `NO_ACCOUNT`). */
export function matchesAccountFilter(account: PayingAccountInfo | null, filter: string): boolean {
  if (filter === 'all') return true;
  if (filter === NO_ACCOUNT) return account === null;
  return account?.id === filter;
}
