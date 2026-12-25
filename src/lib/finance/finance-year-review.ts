/**
 * A calendar year in review: cash flow, merchants, subscriptions and net
 * worth, composed from modules that already own each figure.
 *
 * Nothing is recomputed here that cash-flow.ts, merchant-spend.ts or
 * net-worth-milestones.ts already answer, so the review cannot disagree with
 * the surfaces it summarises. The ledger is the spending ledger (transfers
 * removed, refunds netted); sign is positive = out, negative = in.
 *
 * Left out, on purpose:
 *  - Future months: only months up to `today`'s month count, so a partial
 *    year reports `monthsCovered` rather than padding the rest with zeros.
 *  - Net worth is null, not zero, when the series has no point to anchor
 *    both ends of the year (a start without an end is not a change).
 *  - Subscriptions are only the payments the caller names; no recurring
 *    charge is guessed from the ledger here.
 *
 * Money is summed in integer pence and converted once at the end.
 */

import {
  monthlyCashFlow, summariseCashFlow, type CashFlowTransaction,
} from './cash-flow';
import { resolveMerchant } from './merchant';
import { merchantSpendByYear, type MerchantSpend } from './merchant-spend';
import { netWorthMilestones, type NetWorthMilestone } from './net-worth-milestones';
import type { NetWorthHistoryPoint } from './net-worth-history';
import type { MockTransaction } from './types';

export interface FinanceYearReviewInput {
  year: number;
  /** YYYY-MM-DD; the one "now" the review reads. */
  today: string;
  ledger: readonly MockTransaction[];
  netWorthSeries: readonly NetWorthHistoryPoint[];
  /** Every payment of a subscription, in any year. */
  subscriptionPaymentIds: ReadonlySet<string>;
  /** Whole payments, for the shops: `ledger` may hold a split payment as its parts. */
  payments?: readonly MockTransaction[];
  /** Card account ids, so card rows follow the people-parsing card rule. */
  cardAccountIds?: ReadonlySet<string>;
  /** People-page hidden fingerprints: a hidden payee counts as a merchant, as on Merchants. */
  dismissed?: ReadonlySet<string>;
}

export interface YearReviewCategory { name: string; amount: number; sharePercent: number }
export interface YearReviewMonth { key: string; spend: number }

export interface YearReviewNetWorth {
  start: number;
  end: number;
  change: number;
  /** change / |start| * 100, 1dp; null when start is 0. */
  changePercent: number | null;
  milestones: NetWorthMilestone[];
}

export interface FinanceYearReview {
  year: number;
  income: number;
  spend: number;
  net: number;
  savingsRatePercent: number | null;
  /** Elapsed months counted. */
  monthsCovered: number;
  /** The year is today's year, so later months are not yet counted. */
  isPartial: boolean;
  topCategories: YearReviewCategory[];
  biggestMonth: YearReviewMonth | null;
  quietestMonth: YearReviewMonth | null;
  /** Shares are of `spend` (all spending, people included), as in topCategories. */
  topMerchants: MerchantSpend[];
  /** Gross £ paid to people in the year; not in any merchant. */
  peopleSpend: number;
  merchantCount: number;
  subscriptionSpend: number;
  /** subscriptionSpend / spend * 100, 1dp; null when spend is 0. */
  subscriptionShareOfSpend: number | null;
  netWorth: YearReviewNetWorth | null;
}

const toPence = (amount: number): number => Math.round(amount * 100);
const round1 = (n: number): number => Math.round(n * 10) / 10;

export function financeYearReview(input: FinanceYearReviewInput): FinanceYearReview {
  const { year, today, ledger, netWorthSeries, subscriptionPaymentIds } = input;
  const todayMonth = today.slice(0, 7);

  // Same mapping as the Cash flow page, so the two agree to the penny.
  const rows: CashFlowTransaction[] = ledger.map(tx => ({
    id: tx.id,
    date: tx.date,
    name: tx.name,
    amount: tx.amount,
    category: tx.category,
    accountId: tx.bankAccountId || tx.accountId || null,
    payer: tx.merchant || tx.name,
  }));
  const months = monthlyCashFlow(rows, `${year}-01`, `${year}-12`, todayMonth);
  const summary = summariseCashFlow(months);

  const spendMonths = months.filter(m => !m.isFuture && m.spend > 0);
  let biggest: YearReviewMonth | null = null;
  let quietest: YearReviewMonth | null = null;
  for (const m of spendMonths) {
    if (!biggest || m.spend > biggest.spend) biggest = { key: m.key, spend: m.spend };
    if (!quietest || m.spend < quietest.spend) quietest = { key: m.key, spend: m.spend };
  }

  const merchantYear = merchantSpendByYear(input.payments ?? ledger, year, input.cardAccountIds, input.dismissed);
  const shops = new Set(merchantYear.merchants.map(m => m.slug));
  const subscriptionPence = (input.payments ?? ledger)
    .filter(tx => subscriptionPaymentIds.has(tx.id) && tx.amount > 0 && tx.date.startsWith(`${year}-`) && tx.date <= today
      // A person paid every month is not a subscription.
      && shops.has(resolveMerchant((tx.merchant?.trim() || tx.name).trim()).slug))
    .reduce((sum, tx) => sum + toPence(tx.amount), 0);

  return {
    year,
    income: summary.income,
    spend: summary.spend,
    net: summary.net,
    savingsRatePercent: summary.savingsRatePercent,
    monthsCovered: summary.months,
    isPartial: today.startsWith(`${year}-`),
    topCategories: summary.categories.slice(0, 5).map(c => ({
      name: c.name,
      amount: c.amount,
      sharePercent: summary.spend > 0 ? round1((c.amount / summary.spend) * 100) : 0,
    })),
    biggestMonth: biggest,
    quietestMonth: quietest,
    topMerchants: merchantYear.merchants.slice(0, 5).map(m => ({
      ...m,
      sharePercent: summary.spend > 0 ? round1((m.spend / summary.spend) * 100) : 0,
    })),
    peopleSpend: merchantYear.peopleSpend,
    merchantCount: merchantYear.merchantCount,
    subscriptionSpend: subscriptionPence / 100,
    subscriptionShareOfSpend: summary.spend > 0 ? round1((subscriptionPence / 100 / summary.spend) * 100) : null,
    netWorth: yearNetWorth(year, todayMonth, netWorthSeries),
  };
}

function yearNetWorth(
  year: number,
  todayMonth: string,
  series: readonly NetWorthHistoryPoint[],
): YearReviewNetWorth | null {
  const sorted = series.slice().sort((a, b) => a.month.localeCompare(b.month));
  const prefix = `${year}-`;
  const inYear = sorted.filter(p => p.month.startsWith(prefix) && Number.isFinite(p.netWorth));
  const opening = sorted.find(p => p.month === `${year - 1}-12` && Number.isFinite(p.netWorth));
  const start = opening ?? inYear[0];
  const elapsed = inYear.filter(p => p.month <= todayMonth);
  const end = elapsed[elapsed.length - 1];
  if (!start || !end) return null;

  // The global series' largest_rise is the largest ever; the review wants this year's.
  const milestones: NetWorthMilestone[] = netWorthMilestones(sorted)
    .filter(m => m.month.startsWith(prefix) && m.kind !== 'largest_rise');
  const path = [start, ...elapsed.filter(p => p.month > start.month && p.month <= end.month)];
  let rise: NetWorthMilestone | undefined;
  for (let i = 1; i < path.length; i++) {
    const level = Math.round((path[i].netWorth - path[i - 1].netWorth) * 100) / 100;
    if (level > 0 && (!rise || level > rise.level)) {
      rise = { month: path[i].month, kind: 'largest_rise', level, netWorth: path[i].netWorth };
    }
  }
  if (rise) {
    milestones.push(rise);
    milestones.sort((a, b) => a.month.localeCompare(b.month));
  }

  const change = Math.round((end.netWorth - start.netWorth) * 100) / 100;
  return {
    start: start.netWorth,
    end: end.netWorth,
    change,
    changePercent: start.netWorth === 0 ? null : round1((change / Math.abs(start.netWorth)) * 100),
    milestones,
  };
}
