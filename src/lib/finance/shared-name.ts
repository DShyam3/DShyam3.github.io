/**
 * Subscriptions the bank's wording hides: several under one name, as an app store bills them, or one under several
 * names, as when the town printed after the shop or the card changes. Told apart by price, and followed by the day.
 * shortcut: two at one price in one shop are not found, and something bought once at a bill's price counts as its
 * payment; put the day in the bill's key if either ever shows up.
 *
 * Known brands only. With anyone else the same price twice is as likely a habit, or a friend.
 */
import { epochDay } from './dates';
import { brandOf, merchantCategoryFor } from './merchant-category';

export interface Charge {
  id: string;
  name: string;
  merchant?: string | null;
  /** Positive is money out. */
  amount: number;
  /** What the bank took, where `amount` is no longer that. */
  bankAmount?: number;
  /** YYYY-MM-DD. */
  date: string;
}

/** Shops people go back to by habit, where a price repeats by chance. */
export const NON_SUBSCRIPTION_SLUGS: ReadonlySet<string> = new Set([
  'tesco', 'sainsburys', 'asda', 'morrisons', 'lidl', 'aldi', 'waitrose', 'marks-and-spencer',
  'co-op', 'iceland', 'ocado', 'tfl', 'uber', 'uber-eats', 'deliveroo', 'just-eat',
  'pret-a-manger', 'starbucks', 'costa', 'caffe-nero', 'greggs', 'mcdonalds', 'boots', 'amazon',
  // A cash machine.
  'stadtsparkasse-munchen',
]);
const HABITS: ReadonlySet<string | null> = new Set(['Food & Drink', 'Transportation']);

/** Payments needed before a rhythm is one. */
const ENOUGH = 3;
/** Banks move a payment past a weekend or a holiday. */
const DAY_SLIP = 4;
/** With a new price, the day is what says it is the same subscription. */
const NEW_PRICE_SLIP = 2;
const RECENT = 6;
/** A yearly payment keeps its date to within a week, and below this price two a year apart are as likely chance. */
const YEAR_SLIP = 7;
const YEARLY_FROM_PENCE = 2000;

/** The same on every page, whatever was paid back since. */
export const pricePence = (row: Pick<Charge, 'amount' | 'bankAmount'>): number => Math.round((row.bankAmount ?? row.amount) * 100);
/**
 * Which payment, oldest first, says the price now: the newest, unless it is over twice a price that had settled. That
 * is as likely something else bought there, until it comes again. An opening offer ends the same way, so five at least.
 */
export const pricedAt = (prices: readonly number[]): number => {
  const last = prices.length - 1;
  return last >= 4 && prices[last - 1] === prices[last - 2] && prices[last]! > prices[last - 1]! * 2 ? last - 1 : last;
};
const dayOf = (row: Pick<Charge, 'date'>): number => Number(row.date.slice(8, 10));
const daysApart = (a: number, b: number): number => { const off = Math.abs(a - b); return Math.min(off, 31 - off); };
const gapDays = (from: Charge, to: Charge): number => epochDay(to.date)! - epochDay(from.date)!;
const aMonthLater = (gap: number): boolean => gap >= 25 && gap <= 35;

const oldestFirst = (a: Charge, b: Charge) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id);

const brands = new Map<string, string | null>();
/** The known brand a payment went to, or null for an unknown one or a shop people go back to by habit. */
export const subscriptionBrand = (row: Pick<Charge, 'name' | 'merchant'>): string | null => {
  const text = (row.merchant?.trim() || row.name).trim();
  if (!brands.has(text)) {
    const slug = brandOf(text)?.slug ?? null;
    brands.set(text, slug && !NON_SUBSCRIPTION_SLUGS.has(slug) && !HABITS.has(merchantCategoryFor(text)) ? slug : null);
  }
  return brands.get(text)!;
};

/** The day of the month most of the latest payments left on, the earliest of any that tie. */
export const commonDay = (rows: readonly Pick<Charge, 'date'>[]): number | undefined => {
  const days = rows.slice(-RECENT).map(dayOf);
  const times = (day: number) => days.filter(other => other === day).length;
  return [...days].sort((a, b) => times(b) - times(a) || a - b)[0];
};

/** The monthly payments among those of one price, oldest first, or null. Most of them have to keep the day. */
const monthlyAmong = <T extends Charge>(rows: readonly T[]): T[] | null => {
  if (rows.length < ENOUGH) return null;
  const near = (day: number) => rows.filter(row => daysApart(dayOf(row), day) <= DAY_SLIP);
  const exact = (day: number) => rows.filter(row => dayOf(row) === day).length;
  const usual = [...new Set(rows.map(dayOf))].sort((a, b) => near(b).length - near(a).length || exact(b) - exact(a) || a - b)[0]!;
  const onDay = near(usual);
  const kept: T[] = [];
  for (const row of onDay) {
    const last = kept[kept.length - 1];
    if (!last || gapDays(last, row) >= 25) kept.push(row);
    else if (daysApart(dayOf(row), usual) < daysApart(dayOf(last), usual)) kept[kept.length - 1] = row;
  }
  const steady = kept.slice(1).filter((row, i) => aMonthLater(gapDays(kept[i]!, row))).length;
  return kept.length >= ENOUGH && steady >= (kept.length - 1) * 0.8 && onDay.length * 3 >= rows.length * 2 ? kept : null;
};

/**
 * Yearly subscriptions among payments nothing monthly claimed, oldest first. A shop that bills many things under one
 * name gets a new price most years, so the date says which is which: three in a row, or two at one price.
 */
export function yearlyByDate<T extends Charge>(rows: readonly T[]): T[][] {
  // Worked out once for each payment: every pair at a brand is compared.
  const byBrand = new Map<string, { row: T; pence: number; day: number }[]>();
  for (const row of [...rows].sort(oldestFirst)) {
    const pence = pricePence(row);
    const brand = pence >= YEARLY_FROM_PENCE ? subscriptionBrand(row) : null;
    if (brand === null) continue;
    if (!byBrand.has(brand)) byBrand.set(brand, []);
    byBrand.get(brand)!.push({ row, pence, day: epochDay(row.date) ?? 0 });
  }
  return [...byBrand.values()].flatMap(left => {
    const found: T[][] = [];
    const used = new Set<(typeof left)[number]>();
    for (const first of left) {
      if (used.has(first)) continue;
      const series = [first];
      for (;;) {
        const last = series[series.length - 1]!;
        const off = (one: typeof last) => Math.abs(one.day - last.day - 365);
        const next = left
          .filter(one => off(one) <= YEAR_SLIP && !used.has(one) && Math.max(one.pence, last.pence) <= Math.min(one.pence, last.pence) * 1.5)
          .sort((a, b) => Number(b.pence === last.pence) - Number(a.pence === last.pence) || off(a) - off(b))[0];
        if (!next) break;
        series.push(next);
      }
      if (series.length < ENOUGH && !(series.length === 2 && series[0]!.pence === series[1]!.pence)) continue;
      // The same price at other times of the year is something else, paid more often.
      const prices = new Set(series.map(one => one.pence));
      if (left.some(one => prices.has(one.pence) && !series.includes(one))) continue;
      for (const one of series) used.add(one);
      found.push(series.map(one => one.row));
    }
    return found;
  });
}

/** How well a payment carries a subscription on into the next month, lowest best, or null when it does not. */
const carriesOn = (series: readonly Charge[], next: Charge): number | null => {
  const last = series[series.length - 1]!;
  if (!aMonthLater(gapDays(last, next))) return null;
  const off = daysApart(commonDay(series)!, dayOf(next));
  const [was, now] = [pricePence(last), pricePence(next)];
  if (was === now) return off <= DAY_SLIP ? off : null;
  // Always behind the same price, however late that came.
  return off <= NEW_PRICE_SLIP && Math.max(was, now) <= Math.min(was, now) * 2 ? DAY_SLIP + 1 + off : null;
};

/**
 * Monthly subscriptions found by price among `loose` payments, which have no rhythm of their own under one name,
 * with those in `steady`, which do. Any of them is then followed through a new name, card or price.
 */
export function subscriptionsByPrice<T extends Charge>(loose: readonly T[], steady: readonly (readonly T[])[] = []): T[][] {
  const pools = new Map<string, T[]>();
  for (const row of [...loose].sort(oldestFirst)) {
    const slug = subscriptionBrand(row);
    if (slug) pools.set(slug, [...(pools.get(slug) ?? []), row]);
  }
  const found: T[][] = [];
  const known = new Map<string, T[][]>();
  for (const rows of steady) {
    const slug = subscriptionBrand(rows[rows.length - 1]!);
    if (slug) known.set(slug, [...(known.get(slug) ?? []), [...rows]]);
    else found.push([...rows]);
  }

  for (const slug of new Set([...pools.keys(), ...known.keys()])) {
    const pool = pools.get(slug) ?? [];
    const series = known.get(slug) ?? [];
    const byPrice = new Map<number, T[]>();
    for (const row of pool) byPrice.set(pricePence(row), [...(byPrice.get(pricePence(row)) ?? []), row]);
    for (const rows of byPrice.values()) {
      const monthly = monthlyAmong(rows);
      if (monthly) series.push(monthly);
    }
    const used = new Set(series.flat());
    const single = pool.filter(row => !used.has(row)).map(row => [row]);
    for (;;) {
      let best: { from: T[]; to: T[]; off: number } | null = null;
      for (const from of series) {
        for (const to of [...series, ...single]) {
          const off = from === to ? null : carriesOn(from, to[0]!);
          if (off !== null && (!best || off < best.off)) best = { from, to, off };
        }
      }
      if (!best) break;
      best.from.push(...best.to);
      for (const list of [series, single]) if (list.includes(best.to)) list.splice(list.indexOf(best.to), 1);
    }
    found.push(...series);
  }
  return found;
}
