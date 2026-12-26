/** Spending's months, categories and shops, each narrowed by the others. Pure: rows in, pounds out. */

import { categoryName, countsUnder, type Budgets, type MonthBudget } from '@/lib/finance/budget-carry';
import { canonicalMerchantName } from '@/lib/finance/merchant';
import type { BudgetCategory, MockTransaction } from '../../finance-types';
import { formatGBP } from '../../utils/calculations';
import { shopId } from './activity-model';

const pence = (n: number): number => Math.round(n * 100);

/** A category picked: one name, or a budget category with the lines inside it. Names are lower case. */
export interface CategoryPick { label: string; names: readonly string[] }
export const justThis = (name: string): CategoryPick => ({ label: name, names: [categoryName(name)] });

/** Everything in Needs, or in Wants, whether or not there was any in the dates being looked at. */
export const groupPick = (key: 'needs' | 'wants', categories: readonly BudgetCategory[], budgets: Pick<Budgets, 'namesOf'>): CategoryPick => ({
  label: key === 'needs' ? 'Needs' : 'Wants',
  names: [...new Set(categories.filter(c => c.group === key).flatMap(c => budgets.namesOf(c.id)))],
});

/** Money out, one row a payment or a part of a split one. */
export interface Spend {
  payment: string;
  date: string;
  category: string;
  shop: string;
  shopName: string;
  pence: number;
  /** Filed under a savings budget: money put away, not spent. */
  saved: boolean;
}

export function spends(ledger: readonly (MockTransaction & { partOf?: string })[], budgets: Budgets, today: string): Spend[] {
  // Bank text to shop, worked out once a spelling: a ledger repeats the same few hundred.
  const shops = new Map<string, readonly [string, string]>();
  return ledger.flatMap(tx => {
    const date = tx.date.slice(0, 10);
    if (tx.amount <= 0 || date > today) return [];
    const text = (tx.merchant || tx.name).trim();
    let shop = shops.get(text);
    if (!shop) shops.set(text, shop = text ? [shopId(text), canonicalMerchantName(text)] : ['', '']);
    const category = countsUnder(tx.category);
    const owner = budgets.ownerOf(category);
    return [{ payment: tx.partOf ?? tx.id, date, category, shop: shop[0], shopName: shop[1], pence: pence(tx.amount), saved: owner !== undefined && budgets.isSavings(owner) }];
  });
}

export interface Picked {
  /** YYYY-MM-DD, both ends included. Null is open. */
  from: string | null;
  to: string | null;
  category: CategoryPick | null;
  shop: string | null;
  /** Payments the search, account and kind leave. Null when none of them is set. */
  within: ReadonlySet<string> | null;
}

export interface Shop { slug: string; name: string; amount: number }

export interface SpendingView {
  total: number;
  /** How many payments that is, a split one counted once. The list can hold more: a refund counts on what it refunds. */
  payments: number;
  /** Every month there is, so the chart ignores the dates picked. */
  months: ReadonlyMap<string, number>;
  /** By lower-case name, whatever category is picked. */
  categories: ReadonlyMap<string, { name: string; amount: number }>;
  /** Biggest first, whatever shop is picked. */
  shops: Shop[];
}

export function spendingView(rows: readonly Spend[], picked: Picked): SpendingView {
  const names = picked.category && new Set(picked.category.names);
  const months = new Map<string, number>();
  const categories = new Map<string, { name: string; amount: number }>();
  const shops = new Map<string, Shop>();
  const paid = new Set<string>();
  let total = 0;
  for (const row of rows) {
    if (picked.within && !picked.within.has(row.payment)) continue;
    const inRange = (!picked.from || row.date >= picked.from) && (!picked.to || row.date <= picked.to);
    const inShop = picked.shop === null || row.shop === picked.shop;
    const key = categoryName(row.category);
    // Money put away shows once its own category is picked.
    const inCategory = names ? names.has(key) : !row.saved;
    if (inShop && inCategory) months.set(row.date.slice(0, 7), (months.get(row.date.slice(0, 7)) ?? 0) + row.pence);
    if (!inRange) continue;
    if (inShop) {
      const category = categories.get(key);
      if (category) category.amount += row.pence; else categories.set(key, { name: row.category, amount: row.pence });
    }
    if (inCategory && row.shop) {
      const shop = shops.get(row.shop);
      if (shop) shop.amount += row.pence; else shops.set(row.shop, { slug: row.shop, name: row.shopName, amount: row.pence });
    }
    if (inShop && inCategory) { total += row.pence; paid.add(row.payment); }
  }
  for (const list of [categories, shops]) for (const entry of list.values()) entry.amount /= 100;
  return {
    total: total / 100,
    payments: paid.size,
    months: new Map([...months].map(([month, sum]) => [month, sum / 100])),
    categories,
    shops: [...shops.values()].sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name)),
  };
}

export interface YearSpend { year: string; total: number; /** A usual month of it. */ aMonth: number }

/**
 * Every year there are records for, newest first. `first` and `last` are the first and last months of records, and the
 * average is over those months, so a year seen in part does not read as a cheap one.
 */
export function spentByYear(months: ReadonlyMap<string, number>, first: string, last: string): YearSpend[] {
  const totals = new Map<string, number>();
  for (const [month, amount] of months) totals.set(month.slice(0, 4), (totals.get(month.slice(0, 4)) ?? 0) + pence(amount));
  const [start, end] = [Number(first.slice(0, 4)), Number(last.slice(0, 4))];
  return Array.from({ length: Math.max(0, end - start + 1) }, (_, i) => {
    const year = String(end - i);
    const from = i === end - start ? Number(first.slice(5, 7)) : 1;
    const to = i === 0 ? Number(last.slice(5, 7)) : 12;
    const total = totals.get(year) ?? 0;
    return { year, total: total / 100, aMonth: Math.round(total / (to - from + 1)) / 100 };
  });
}

/** "£820.00 (6%) more than in 2025". Null with nothing to measure against. */
export function changeText(now: number, before: number, than: string): string | null {
  if (before <= 0) return null;
  const by = pence(now) - pence(before);
  if (by === 0) return `The same as ${than}`;
  const share = Math.round((Math.abs(by) / pence(before)) * 100);
  return `${formatGBP(Math.abs(by) / 100)} (${share < 1 ? '<1' : share.toLocaleString('en-GB')}%) ${by > 0 ? 'more' : 'less'} than ${than}`;
}

export interface CategoryRow {
  name: string;
  pick: CategoryPick;
  spent: number;
  /** Of everything spent. Null for money put away. */
  share: number | null;
  /** Null when no budget is set, or it would not be fair to measure against one. */
  budget: MonthBudget | null;
  /** The names inside it with money in them, when there is more than one. */
  lines: { name: string; pick: CategoryPick; spent: number; share: number | null }[];
}

export interface CategoryGroup {
  key: 'needs' | 'wants' | 'none' | 'savings';
  label: string;
  spent: number;
  /** Of everything spent. Null for money put away. */
  share: number | null;
  rows: CategoryRow[];
}

const GROUPS = [['needs', 'Needs'], ['wants', 'Wants'], ['none', 'No budget'], ['savings', 'Put away']] as const;
const biggest = <T extends { spent: number; name: string }>(rows: T[]): T[] => rows.sort((a, b) => b.spent - a.spent || a.name.localeCompare(b.name));

/** The categories as listed: the owner's budgets with their lines, then names no budget covers. */
export function categoryGroups(view: SpendingView, categories: readonly BudgetCategory[], budgets: Budgets, month: string | null): CategoryGroup[] {
  const grouped = new Map<CategoryGroup['key'], CategoryRow[]>();
  const isSaved = (name: string) => { const id = budgets.ownerOf(name); return id !== undefined && budgets.isSavings(id); };
  const all = [...view.categories].reduce((total, [name, { amount }]) => (isSaved(name) ? total : total + pence(amount)), 0);
  const shareOf = (key: CategoryGroup['key'], spent: number) => (key === 'savings' || all === 0 ? null : Math.round((pence(spent) / all) * 100));
  const put = (key: CategoryGroup['key'], row: CategoryRow) => { grouped.set(key, [...(grouped.get(key) ?? []), row]); };
  const covered = new Set<string>();
  for (const category of categories) {
    const names = budgets.namesOf(category.id);
    const key = category.group ?? 'none';
    names.forEach(name => covered.add(name));
    const lines = biggest(names.flatMap(name => {
      const found = view.categories.get(name);
      return found ? [{ name: found.name, pick: { label: found.name, names: [name] }, spent: found.amount, share: shareOf(key, found.amount) }] : [];
    }));
    const spent = lines.reduce((sum, line) => sum + pence(line.spent), 0) / 100;
    const set = month ? budgets.of(category.id, month) : null;
    // Some of it went into a goal, which has its own amount.
    const fair = key !== 'savings' || !month || pence(budgets.spent(category.id, month)) === pence(spent);
    const budget = set && set.amount > 0 && fair ? set : null;
    if (spent === 0 && !budget) continue;
    put(key, { name: category.name, pick: { label: category.name, names }, spent, share: shareOf(key, spent), budget, lines: lines.length > 1 ? lines : [] });
  }
  for (const [key, { name, amount }] of view.categories) {
    if (!covered.has(key)) put('none', { name, pick: { label: name, names: [key] }, spent: amount, share: shareOf('none', amount), budget: null, lines: [] });
  }
  const sum = (key: CategoryGroup['key']) => (grouped.get(key) ?? []).reduce((total, row) => total + pence(row.spent), 0);
  return GROUPS.flatMap(([key, label]) => {
    const rows = grouped.get(key);
    if (!rows) return [];
    return [{ key, label, spent: sum(key) / 100, share: shareOf(key, sum(key) / 100), rows: biggest(rows) }];
  });
}

export const samePick = (a: CategoryPick | null, b: CategoryPick): boolean =>
  a !== null && a.names.length === b.names.length && a.names.every(name => b.names.includes(name));

/** "£37.60 left of £250.00", or how far over. */
export function leftText(spent: number, budget: MonthBudget): string {
  const left = pence(budget.total) - pence(spent);
  if (left >= 0) return `${formatGBP(left / 100)} left of ${formatGBP(budget.total)}`;
  return `${formatGBP(-left / 100)} over${budget.total > 0 ? ` ${formatGBP(budget.total)}` : ''}`;
}

/** Why the month's budget is not the amount that was set. */
export function carryText({ amount, carried }: MonthBudget): string | null {
  if (carried === 0) return null;
  return carried < 0
    ? `${formatGBP(amount)} a month, less ${formatGBP(-carried)} overspent before`
    : `${formatGBP(amount)} a month, plus ${formatGBP(carried)} left over`;
}
