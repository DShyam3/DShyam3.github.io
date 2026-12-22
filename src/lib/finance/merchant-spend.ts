/**
 * Merchant spend by calendar year (or over all years): who the money went to,
 * what came back, and how that moved against the year before.
 *
 * Input is the app's spending ledger: confirmed transfers already removed and
 * refunds already netted into the rows (useSpendingLedger). Sign convention is
 * the one cash-flow.ts uses: amount > 0 is money out, amount < 0 is money in.
 * A merchant's figure is GROSS spend: the sum of its positive rows. Negative
 * rows are ignored here (an employer that is also a brand pays in; matched
 * refunds are already netted in the ledger, and cash-flow.ts counts every
 * negative row as income). A merchant's `sharePercent` is of `total +
 * peopleSpend` ("of spending"). That sum is close to Cash flow's "Out" but not
 * equal: this counts future-dated rows, which Cash flow skips, and skips rows
 * with no name, which Cash flow counts.
 *
 * Left out, on purpose:
 *  - People (parsePayee rows not hidden on the People page): counted in
 *    `peopleSpend`, never in `merchants` or `total`.
 *  - Rows whose date is not a real YYYY-MM-DD calendar date, and rows with
 *    neither `merchant` nor `name` (nothing to group on). Never defaulted into
 *    an 'Unknown' bucket: a figure is a row that happened or it is absent.
 *  - A payer with no spend in the year (an employer: money in only). It is not
 *    a merchant, so every kept spend is a positive amount of money out.
 *
 * Money is summed in integer pence and converted back once at the end, the
 * same convention as cash-flow.ts.
 */

import type { MockTransaction } from './types';
import { canonicalMerchantName, resolveMerchant } from './merchant';
import { hideFingerprint, parsePayee } from './people';

export type MerchantSpendRow = Pick<MockTransaction, 'id' | 'date' | 'amount' | 'merchant' | 'name' | 'category'> & {
  accountId?: string;
  bankAccountId?: string;
};

export interface MerchantSpend {
  /** resolveMerchant's slug: spellings of a known brand share one, as in the merchant history and subscriptions. */
  slug: string;
  label: string;
  /** Sum of positive amounts in the year. */
  spend: number;
  /** Count of positive rows. */
  visits: number;
  /** spend / visits, 2dp. */
  average: number;
  /** Date of the latest row (any sign) in the year. */
  lastDate: string;
  /** Category with the most positive spend; ties by name asc; missing -> 'Other'. */
  topCategory: string;
  /** Same gross spend for year - 1 (0 when absent). */
  previousSpend: number;
  /** (spend - previousSpend) / previousSpend * 100, 1dp; null when previousSpend is 0. */
  changePercent: number | null;
  /** spend / (total + peopleSpend) * 100, 1dp: a share of all spending, as Year review shows it. */
  sharePercent: number;
}

export interface MerchantYearSpend {
  /** A calendar year, or 'all': every row dated on or before `today`, with no previous period (previous figures are 0). */
  year: number | 'all';
  /** Spend desc, then label asc. */
  merchants: MerchantSpend[];
  /** Sum of the kept merchants' spend. */
  total: number;
  /**
   * Sum over all merchants of their year - 1 spend. When `today` is passed and falls in `year`, this and every
   * `previousSpend` count year - 1 only up to the same calendar day (29 Feb as 28 Feb); otherwise the whole year.
   */
  previousTotal: number;
  merchantCount: number;
  /** Gross £ out to people (parsePayee rows) in the year; kept out of `merchants` and `total`. */
  peopleSpend: number;
  /** Distinct people paid in the year. */
  peopleCount: number;
  /** Count of payments to people. */
  peopleVisits: number;
  /** total + peopleSpend. */
  allSpend: number;
  /** peopleSpend / allSpend * 100, 1dp. */
  peopleSharePercent: number;
}

const toPence = (amount: number): number => Math.round(amount * 100);
const fromPence = (pence: number): number => pence / 100;
const round1 = (amount: number): number => Math.round(amount * 10) / 10;

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** The year of a real calendar date (rejects 2026-02-30), else undefined. */
const yearOfDate = (date: string): number | undefined => {
  const match = ISO_DATE_RE.exec(date);
  if (!match) return undefined;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) {
    return undefined;
  }
  return year;
};

const groupingName = (row: MerchantSpendRow): string => (row.merchant?.trim() || row.name?.trim() || '');

interface Bucket {
  spendP: number;
  visits: number;
  categoryP: Map<string, number>;
  latest: MerchantSpendRow | undefined;
}

const emptyBucket = (): Bucket => ({ spendP: 0, visits: 0, categoryP: new Map(), latest: undefined });

const isLater = (a: MerchantSpendRow, b: MerchantSpendRow): boolean =>
  a.date > b.date || (a.date === b.date && a.id > b.id);

/** Calendar years that have any positive (money out) row dated on or before `today`, newest first. */
export function spendYears(rows: readonly MerchantSpendRow[], today: string): number[] {
  const years = new Set<number>();
  for (const row of rows) {
    const year = yearOfDate(row.date);
    if (year === undefined || row.date > today || !Number.isFinite(row.amount) || toPence(row.amount) <= 0) continue;
    years.add(year);
  }
  return Array.from(years).sort((a, b) => b - a);
}

export function merchantSpendByYear(
  rows: readonly MerchantSpendRow[],
  year: number | 'all',
  cardAccountIds?: ReadonlySet<string>,
  /** The People page's hidden fingerprints: a hidden payee stays a merchant. */
  dismissed?: ReadonlySet<string>,
  /** YYYY-MM-DD: cuts the previous year to date (see `previousTotal`), and ends 'all'. */
  today?: string,
): MerchantYearSpend {
  const previousYear = year === 'all' ? undefined : year - 1;
  // Like for like while the year is still under way.
  const previousEnd = previousYear !== undefined && today?.startsWith(`${year}-`)
    ? `${previousYear}-${today.slice(5) === '02-29' ? '02-28' : today.slice(5)}`
    : undefined;
  let peopleP = 0;
  let peopleVisits = 0;
  const peopleKeys = new Set<string>();
  const current = new Map<string, Bucket>();
  const previous = new Map<string, Bucket>();

  for (const row of rows) {
    const rowYear = yearOfDate(row.date);
    if (rowYear === undefined) continue;
    const isCurrent = year === 'all' ? today === undefined || row.date <= today : rowYear === year;
    if (!isCurrent && (rowYear !== previousYear || (previousEnd !== undefined && row.date > previousEnd))) continue;
    if (!Number.isFinite(row.amount)) continue;
    const name = groupingName(row);
    if (!name) continue;
    const slug = resolveMerchant(name).slug;
    if (!slug) continue;
    const pence = toPence(row.amount);
    if (pence <= 0) continue;
    const isCard = (row.accountId !== undefined && cardAccountIds?.has(row.accountId) === true)
      || (row.bankAccountId !== undefined && cardAccountIds?.has(row.bankAccountId) === true);
    const person = parsePayee(row, isCard);
    if (person && !dismissed?.has(hideFingerprint(person.key))) {
      if (isCurrent) { peopleP += pence; peopleVisits += 1; peopleKeys.add(person.key); }
      continue;
    }

    const target = isCurrent ? current : previous;
    const bucket = target.get(slug) ?? emptyBucket();
    target.set(slug, bucket);
    bucket.spendP += pence;
    bucket.visits += 1;
    const category = row.category?.trim() || 'Other';
    bucket.categoryP.set(category, (bucket.categoryP.get(category) ?? 0) + pence);
    if (!bucket.latest || isLater(row, bucket.latest)) bucket.latest = row;
  }

  const previousSpendP = (slug: string): number => previous.get(slug)?.spendP ?? 0;

  const kept = Array.from(current, ([slug, b]) => ({ slug, b })).filter(({ b }) => b.spendP > 0);
  const totalP = kept.reduce((sum, k) => sum + k.b.spendP, 0);
  const allSpendP = totalP + peopleP;

  const merchants: MerchantSpend[] = kept.map(({ slug, b }) => {
    const latest = b.latest as MerchantSpendRow;
    const topCategory = Array.from(b.categoryP, ([name, p]) => ({ name, p }))
      .sort((x, y) => y.p - x.p || x.name.localeCompare(y.name))[0]?.name ?? 'Other';
    const prevP = previousSpendP(slug);
    return {
      slug,
      label: canonicalMerchantName(groupingName(latest)),
      spend: fromPence(b.spendP),
      visits: b.visits,
      average: Math.round(b.spendP / b.visits) / 100,
      lastDate: latest.date,
      topCategory,
      previousSpend: fromPence(prevP),
      changePercent: prevP > 0 ? round1(((b.spendP - prevP) / prevP) * 100) : null,
      sharePercent: allSpendP > 0 ? round1((b.spendP / allSpendP) * 100) : 0,
    };
  }).sort((a, b) => b.spend - a.spend || a.label.localeCompare(b.label));

  let previousTotalP = 0;
  for (const b of previous.values()) previousTotalP += b.spendP;

  return {
    year,
    merchants,
    total: fromPence(totalP),
    previousTotal: fromPence(previousTotalP),
    merchantCount: merchants.length,
    peopleSpend: fromPence(peopleP),
    peopleCount: peopleKeys.size,
    peopleVisits,
    allSpend: fromPence(allSpendP),
    peopleSharePercent: allSpendP > 0 ? round1((peopleP / allSpendP) * 100) : 0,
  };
}

/** The merchants below the first `shown` rows, added up. */
export function merchantRemainder(data: MerchantYearSpend, shown: number) {
  const rest = data.merchants.slice(shown);
  const spendP = rest.reduce((sum, m) => sum + toPence(m.spend), 0);
  const allSpendP = toPence(data.allSpend);
  return {
    count: rest.length,
    visits: rest.reduce((sum, m) => sum + m.visits, 0),
    spend: fromPence(spendP),
    sharePercent: allSpendP > 0 ? round1((spendP / allSpendP) * 100) : 0,
  };
}
