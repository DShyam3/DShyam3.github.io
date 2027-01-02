/** The figures the Cash flow page adds to lib/finance/cash-flow. Sums are in whole pence. */

import type { CashFlowCategoryTotal, CashFlowMonth, CashFlowTransaction, CashFlowYear } from '@/lib/finance/cash-flow';
import { addMonths, getDaysInMonth } from '@/lib/finance/dates';
import { shopLabelOf, shopSlugOf } from '@/lib/finance/merchant-category';
import type { NetWorthHistoryPoint } from '@/lib/finance/net-worth-history';
import type { MockTransaction } from '@/lib/finance/types';

const pence = (n: number) => Math.round(n * 100);
const pounds = (p: number) => p / 100;
const share = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);
const categoryOf = (name: string | undefined) => name?.trim() || 'Other';

/** The same mapping as the old Cash Flow surface, so the two agree to the penny. */
export const toCashRows = (ledger: readonly MockTransaction[]): CashFlowTransaction[] =>
  ledger.map(tx => ({
    id: tx.id,
    date: tx.date,
    name: tx.name,
    amount: tx.amount,
    category: tx.category,
    accountId: tx.bankAccountId || tx.accountId || null,
    payer: tx.merchant || tx.name,
  }));

export type RangeMode = 'month' | '3m' | '12m' | 'year' | 'custom';
export interface CashRange { startMonth: string; endMonth: string; from: string; to: string }

const lastDay = (key: string) => `${key}-${getDaysInMonth(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1)}`;

export function cashRange(
  mode: RangeMode,
  today: string,
  year: number,
  custom: { start: string; end: string },
): CashRange {
  const now = today.slice(0, 7);
  const [startMonth, endMonth] =
    mode === 'month' ? [now, now]
    : mode === '3m' ? [addMonths(now, -2), now]
    : mode === '12m' ? [addMonths(now, -11), now]
    : mode === 'year' ? [`${year}-01`, `${year}-12`]
    : [custom.start || `${today.slice(0, 4)}-01`, custom.end || now];
  const end = lastDay(endMonth);
  return { startMonth, endMonth, from: `${startMonth}-01`, to: end < today ? end : today };
}

/** The same calendar span a year earlier. A month's last day stays the last day, so 29 February is neither lost nor invented. */
export function yearBefore(from: string, to: string): { from: string; to: string } {
  const back = (iso: string) => {
    const month = `${Number(iso.slice(0, 4)) - 1}-${iso.slice(5, 7)}`;
    const end = lastDay(month);
    const same = `${month}-${iso.slice(8)}`;
    return iso === lastDay(iso.slice(0, 7)) || same > end ? end : same;
  };
  return { from: back(from), to: back(to) };
}

export interface EarlierSpend { total: number; byCategory: Map<string, number> }

/** Spending by category between two days; null when no row at all falls in them. */
export function spendBetween(rows: readonly CashFlowTransaction[], from: string, to: string): EarlierSpend | null {
  const byCategory = new Map<string, number>();
  let total = 0;
  let any = false;
  for (const row of rows) {
    if (row.date < from || row.date > to) continue;
    any = true;
    const p = pence(row.amount);
    if (!(p > 0)) continue;
    const name = categoryOf(row.category);
    total += p;
    byCategory.set(name, (byCategory.get(name) ?? 0) + p);
  }
  if (!any) return null;
  return { total: pounds(total), byCategory: new Map([...byCategory].map(([k, v]) => [k, pounds(v)])) };
}

/** Percent up or down on the earlier span, 1dp; null when it had nothing. */
export const changePercent = (now: number, earlier: number): number | null =>
  earlier > 0 ? Math.round(((now - earlier) / earlier) * 1000) / 10 : null;

export interface SpendRow { name: string; amount: number; share: number; aMonth: number; earlier: number }

/** The biggest categories, and the rest both added up and listed. `rest.earlier` also counts categories with nothing now. */
export function spendRows(
  categories: readonly CashFlowCategoryTotal[],
  spend: number,
  months: number,
  earlier: EarlierSpend | null,
  limit = 10,
): { top: SpendRow[]; others: SpendRow[]; rest: SpendRow | null } {
  const row = (name: string, amount: number, before: number): SpendRow => ({
    name,
    amount,
    share: share(amount, spend),
    aMonth: months > 0 ? pounds(Math.round(pence(amount) / months)) : 0,
    earlier: before,
  });
  const all = categories.map(c => row(c.name, c.amount, earlier?.byCategory.get(c.name) ?? 0));
  const top = all.slice(0, limit);
  const others = all.slice(limit);
  if (others.length === 0) return { top, others, rest: null };
  const amount = others.reduce((sum, r) => sum + pence(r.amount), 0);
  const before = pence(earlier?.total ?? 0) - top.reduce((sum, r) => sum + pence(r.earlier), 0);
  return { top, others, rest: row('Everything else', pounds(amount), pounds(before)) };
}

export interface PayerShare { name: string; amount: number; share: number }

/** Money in by payer over the elapsed months, grouped as cashFlowSankey groups its sources. */
export function payerShares(months: readonly CashFlowMonth[], rows: readonly CashFlowTransaction[]): PayerShare[] {
  const keys = new Set(months.filter(m => !m.isFuture).map(m => m.key));
  const groups = new Map<string, { total: number; largest: number; date: string; raw: string }>();
  let total = 0;
  for (const row of rows) {
    const p = -pence(row.amount);
    if (!(p > 0) || !keys.has(row.date.slice(0, 7))) continue;
    const raw = row.payer?.trim() || row.name;
    const slug = shopSlugOf(raw);
    const group = groups.get(slug) ?? { total: 0, largest: 0, date: '', raw };
    group.total += p;
    total += p;
    if (p > group.largest || (p === group.largest && row.date > group.date)) {
      Object.assign(group, { largest: p, date: row.date, raw });
    }
    groups.set(slug, group);
  }
  return [...groups.values()]
    .map(g => ({ name: shopLabelOf(g.raw), amount: pounds(g.total), share: share(g.total, total) }))
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
}

/** The first `limit` payers, the others as one row. */
export function foldPayers(payers: readonly PayerShare[], limit = 6): { shown: PayerShare[]; others: PayerShare | null } {
  const rest = payers.slice(limit);
  if (rest.length === 0) return { shown: [...payers], others: null };
  const amount = rest.reduce((sum, p) => sum + pence(p.amount), 0);
  const total = payers.reduce((sum, p) => sum + pence(p.amount), 0);
  return { shown: payers.slice(0, limit), others: { name: 'Everyone else', amount: pounds(amount), share: share(amount, total) } };
}

export interface MonthCause { key: string; side: 'in' | 'out'; name: string; excess: number }

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/** Why a finished month stood out: at most three, the largest first. */
export function monthCauses(months: readonly CashFlowMonth[], rows: readonly CashFlowTransaction[]): MonthCause[] {
  // A month with no rows was not recorded, so it must not drag the median to zero.
  const finished = months.filter(m => !m.isFuture && !m.isCurrent && (m.income > 0 || m.spend > 0));
  if (finished.length < 3) return [];
  const causes: MonthCause[] = [];
  const sides = [
    { side: 'in' as const, total: (m: CashFlowMonth) => m.income, parts: (m: CashFlowMonth) => payerShares([m], rows) },
    { side: 'out' as const, total: (m: CashFlowMonth) => m.spend, parts: (m: CashFlowMonth) => m.categories },
  ];
  for (const { side, total, parts } of sides) {
    const usual = median(finished.map(m => pence(total(m))));
    const byMonth = finished.map(m => new Map(parts(m).map(p => [p.name, pence(p.amount)])));
    const usualOf = new Map<string, number>();
    for (const month of byMonth) {
      for (const name of month.keys()) {
        if (!usualOf.has(name)) usualOf.set(name, median(byMonth.map(other => other.get(name) ?? 0)));
      }
    }
    finished.forEach((m, i) => {
      const over = pence(total(m)) - usual;
      if (!(pence(total(m)) > usual * 1.1)) return;
      let best: { name: string; excess: number } | null = null;
      for (const [name, amount] of byMonth[i]) {
        const excess = amount - (usualOf.get(name) ?? 0);
        if (!best || excess > best.excess) best = { name, excess };
      }
      if (best && best.excess >= over / 2) causes.push({ key: m.key, side, name: best.name, excess: pounds(best.excess) });
    });
  }
  return causes.sort((a, b) => b.excess - a.excess).slice(0, 3);
}

export interface MonthReview { usualIn: number; usualOut: number; changed: { name: string; spent: number; usual: number }[] }

/** Less than this either way is no change worth a line. */
const CHANGED_PENCE = 1000;

/**
 * A finished month beside a usual one: the middle of the months given before it, for what came in, what went out and
 * each category, most changed first. `nameOf` says which name a category goes under. Null for a month still running, or with fewer than three before it to compare.
 */
export function monthReview(month: CashFlowMonth, before: readonly CashFlowMonth[], nameOf = (name: string) => name): MonthReview | null {
  const known = before.filter(m => m.income > 0 || m.spend > 0);
  if (month.isCurrent || month.isFuture || known.length < 3) return null;
  const usual = (of: (m: CashFlowMonth) => number) => Math.round(median(known.map(m => pence(of(m)))));
  const sums = new Map([month, ...known].map(m => [m, new Map<string, number>()] as const));
  for (const [m, byName] of sums) for (const c of m.categories) byName.set(nameOf(c.name), (byName.get(nameOf(c.name)) ?? 0) + pence(c.amount));
  const spentOn = (m: CashFlowMonth, name: string) => pounds(sums.get(m)!.get(name) ?? 0);
  const changed = [...new Set([...sums.values()].flatMap(byName => [...byName.keys()]))]
    .map(name => ({ name, spent: pence(spentOn(month, name)), usual: usual(m => spentOn(m, name)) }))
    .filter(c => Math.abs(c.spent - c.usual) >= CHANGED_PENCE)
    .sort((a, b) => Math.abs(b.spent - b.usual) - Math.abs(a.spent - a.usual) || a.name.localeCompare(b.name))
    .map(c => ({ name: c.name, spent: pounds(c.spent), usual: pounds(c.usual) }));
  return { usualIn: pounds(usual(m => m.income)), usualOut: pounds(usual(m => m.spend)), changed };
}

/** Money moved between own accounts in the range; a linked pair counts once. */
export function ownMoneyMoved(
  transactions: readonly { id: string; date: string; amount: number }[],
  excludedIds: ReadonlySet<string>,
  pairs: readonly { outflowId: string; inflowId: string }[],
  from: string,
  to: string,
): number {
  const moved = transactions.filter(tx => tx.date >= from && tx.date <= to && excludedIds.has(tx.id));
  const inRange = new Set(moved.map(tx => tx.id));
  const counted = new Set(pairs.filter(p => inRange.has(p.outflowId)).map(p => p.inflowId));
  return pounds(moved.reduce((sum, tx) => (counted.has(tx.id) ? sum : sum + Math.abs(pence(tx.amount))), 0));
}

export interface ChartColumn { key: string; year: number; month: number | null; income: number; spend: number; net: number; soFar: boolean }

/** A column a month, or a year past 14 months; months still to come are left out. */
export function chartColumns(months: readonly CashFlowMonth[], years: readonly CashFlowYear[]): ChartColumn[] {
  const elapsed = months.filter(m => !m.isFuture);
  if (elapsed.length <= 14) {
    return elapsed.map(m => ({ key: m.key, year: m.year, month: m.month, income: m.income, spend: m.spend, net: m.net, soFar: m.isCurrent }));
  }
  const current = elapsed.find(m => m.isCurrent)?.year;
  return [...years].reverse().map(y => ({
    key: String(y.year), year: y.year, month: null, income: y.income, spend: y.spend, net: y.net, soFar: y.year === current,
  }));
}

/** The month that kept the most, among months with anything recorded. */
export function bestMonth(months: readonly CashFlowMonth[]): CashFlowMonth | null {
  let best: CashFlowMonth | null = null;
  for (const m of months) {
    if (m.isFuture || (m.income === 0 && m.spend === 0)) continue;
    if (!best || m.net > best.net) best = m;
  }
  return best;
}

const stepAtOrBelow = (value: number) => {
  const size = value >= 10_000 ? 10_000 : 1_000;
  return Math.floor(value / size) * size;
};

/** The highest round step of net worth first reached in `year`, and when. */
export function netWorthStepPassed(
  series: readonly NetWorthHistoryPoint[],
  year: number,
  todayMonth: string,
): { step: number; month: string } | null {
  const points = series
    .filter(p => Number.isFinite(p.netWorth) && p.month <= todayMonth && Number(p.month.slice(0, 4)) <= year)
    .sort((a, b) => a.month.localeCompare(b.month));
  let high: number | undefined;
  let passed: { step: number; month: string } | null = null;
  for (const point of points) {
    // The first point on record is where things stood, not a crossing.
    if (high !== undefined && point.netWorth > high && point.month.startsWith(`${year}-`)) {
      const step = stepAtOrBelow(point.netWorth);
      if (step > 0 && step > high) passed = { step, month: point.month };
    }
    high = high === undefined ? point.netWorth : Math.max(high, point.netWorth);
  }
  return passed;
}
