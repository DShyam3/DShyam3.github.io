/**
 * Accounts gathered under the bank that holds them. Pure.
 *
 * What is owed is kept beside what is held and never taken from it: a bank
 * with £2,000 in a current account and £400 on a card holds £2,000 and is owed
 * £400. Shares count with the account they are held in, at their market value,
 * because an investment account's balance is only its cash.
 */

import { holdingsMarketValue } from './net-worth';
import { bankMark } from './payee-mark';
import type { BankAccount, InvestmentHolding } from './types';

const round2 = (n: number): number => Math.round(n * 100) / 100;

/** One bank under all its names: `BARCLAYS PERSONAL` and the bare provider id `uk-ob-barclays` are both Barclays. */
export function bankOf(issuer: string): { key: string; name: string } {
  let name = issuer.trim();
  if (!/[A-Z ]/.test(name)) {
    name = name.replace(/^(uk-ob-|uk-oauth-|ob-|oauth-)/, '').split(/[-_]/).filter(Boolean)
      .map(word => word[0]!.toUpperCase() + word.slice(1)).join(' ');
  }
  const mark = bankMark(name);
  return mark.kind === 'brand' ? { key: mark.slug, name: mark.label } : { key: name.toLowerCase().replace(/\s+/g, ' '), name };
}

export interface HeldAccount {
  account: BankAccount;
  /** Money in the account and the shares held in it. */
  held: number;
  owed: number;
  /** The part of `held` that is shares. */
  shares: number;
}

export interface BankGroup {
  key: string;
  name: string;
  accounts: HeldAccount[];
  held: number;
  owed: number;
}

const ORDER: Record<BankAccount['type'], number> = { checking: 0, savings: 1, investment: 2, credit: 3 };

export function accountWorth(account: BankAccount, holdings: readonly InvestmentHolding[]): HeldAccount {
  const shares = holdingsMarketValue(holdings.filter(h => h.accountId === account.id));
  return { account, shares, held: round2(Math.max(0, account.balance) + shares), owed: round2(Math.max(0, -account.balance)) };
}

/** The bank holding the most first, each with its current accounts, savings, investments and cards in that order. */
export function groupByBank(accounts: readonly BankAccount[], holdings: readonly InvestmentHolding[]): BankGroup[] {
  const groups = new Map<string, BankGroup>();
  for (const account of accounts) {
    // An account with no bank stands under its own name.
    const bank = bankOf(account.issuer?.trim() || account.name);
    const group = groups.get(bank.key) ?? { ...bank, accounts: [], held: 0, owed: 0 };
    const row = accountWorth(account, holdings);
    group.accounts.push(row);
    group.held = round2(group.held + row.held);
    group.owed = round2(group.owed + row.owed);
    groups.set(bank.key, group);
  }
  for (const group of groups.values()) {
    group.accounts.sort((a, b) => ORDER[a.account.type] - ORDER[b.account.type]
      || b.held - a.held || b.owed - a.owed || a.account.name.localeCompare(b.account.name));
  }
  return [...groups.values()].sort((a, b) => b.held - a.held || b.owed - a.owed || a.name.localeCompare(b.name));
}
