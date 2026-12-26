/**
 * Treasury.sh-style deterministic "Ask Your Money" query engine.
 *
 * Answers common plain-English questions directly from local rows with zero
 * AI API key and zero hallucinated arithmetic. Designed so an optional LLM
 * layer (llm.ts) can sit on top later for open-ended phrasing without ever
 * computing numbers itself (docs/finance/HISTORY.md 7.P).
 */

import { merchantSpendByYear, type MerchantSpendRow } from './merchant-spend';
import type { SubscriptionRadarSummary } from './subscription-lifecycle';
import { missingEmployerPensionNote, type HistoricalNetWorthResult, type UkTaxWrapperProgress } from './net-worth-history';
import type { SafeToSpendUntilPayday } from './pacing';

export interface AskMoneyAnswer {
  headline: string;
  detail: string;
  rows?: Array<{ label: string; value: string }>;
}

export interface AskMoneyContext {
  spendingLedger: readonly MerchantSpendRow[];
  /** The same money with a split payment as its parts, for a question about a category. */
  categoryLedger?: readonly (MerchantSpendRow & { partOf?: string })[];
  /** Card account ids and the People page's hidden fingerprints, so Top merchants agrees with Merchants. */
  cardAccountIds?: ReadonlySet<string>;
  dismissed?: ReadonlySet<string>;
  subscriptions: SubscriptionRadarSummary;
  netWorth: HistoricalNetWorthResult;
  taxWrappers: UkTaxWrapperProgress;
  safeToSpend: SafeToSpendUntilPayday | null;
  today: string;
}

const gbp = (n: number): string =>
  `£${Math.abs(n).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const round2 = (n: number): number => Math.round(n * 100) / 100;

/** Words as they are compared: McDonald's, MCDONALDS and McDonald’s are one, and M&S is "m s". */
const plain = (text: string): string =>
  text.toLowerCase().replace(/['\u2019`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The month a question names, and the question without it. With no year it is the latest one that has begun. */
const monthAsked = (lower: string, today: string): { key: string; label: string; rest: string } | null => {
  const relative = /\b(this|last) month\b/.exec(lower);
  const named = /\b(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)(uary|ruary|ch|il|e|y|ust|tember|ober|ember)?\b(?:\s+(20\d{2})\b)?/.exec(lower);
  let year = Number(today.slice(0, 4));
  let index = Number(today.slice(5, 7)) - 1;
  let words: string;
  if (relative) {
    words = relative[0];
    if (relative[1] === 'last') index -= 1;
    if (index < 0) { index = 11; year -= 1; }
  } else if (named) {
    const at = MONTHS.findIndex(name => name.toLowerCase().startsWith(named[1]!.slice(0, 3)));
    const word = named[1]! + (named[2] ?? '');
    if (word !== MONTHS[at]!.toLowerCase() && word !== 'sept' && word.length > 3) return null;
    words = named[0];
    const stated = named[3] ?? /\b(20\d{2})\b/.exec(lower)?.[1];
    if (stated) year = Number(stated);
    else if (at > index) year -= 1;
    index = at;
  } else return null;
  return {
    key: `${year}-${String(index + 1).padStart(2, '0')}`,
    label: `${MONTHS[index]} ${year}`,
    rest: lower.replace(words, ' '),
  };
};

export function answerFinanceQuestion(rawQuery: string, ctx: AskMoneyContext): AskMoneyAnswer {
  const q = rawQuery.trim();
  const lower = q.toLowerCase();
  if (!q) {
    return {
      headline: 'Ask anything about your 2020–now ledger',
      detail: 'Try "Active subscriptions", "Top merchants 2026", "Compare 2024 vs 2025", "ISA & Pension", or any merchant name.',
    };
  }

  // 1. Subscriptions
  if (/\b(subscription|subscriptions|subs|recurring)\b/.test(lower)) {
    const active = ctx.subscriptions.subscriptions.filter(s => s.status !== 'cancelled');
    return {
      headline: `${ctx.subscriptions.activeCount} active subscriptions · ${gbp(ctx.subscriptions.monthlyBurn)}/mo (${gbp(ctx.subscriptions.annualBurn)}/yr)`,
      detail: `${ctx.subscriptions.cancelledCount} cancelled subscriptions detected historically · ${gbp(ctx.subscriptions.lifetimeTotal)} lifetime total.`,
      rows: active.slice(0, 6).map(s => ({
        label: `${s.canonicalName} (${s.frequency})`,
        value: `${gbp(s.currentAmount)} · ${gbp(s.lifetimeSpend)} lifetime`,
      })),
    };
  }

  // 2. ISA / Pension / Tax wrappers
  if (/\b(isa|pension|allowance|tax wrapper)\b/.test(lower)) {
    const tw = ctx.taxWrappers;
    const missing = missingEmployerPensionNote(tw.payslipsWithoutEmployerPension);
    return {
      headline: `Tax year ${tw.taxYearLabel}: ${gbp(tw.isaUsed)} / £20,000 ISA · ${gbp(tw.pensionUsed)} / £60,000 Pension`,
      detail: `${gbp(tw.isaRemaining)} ISA headroom and ${gbp(tw.pensionRemaining)} Pension headroom remaining (since ${tw.taxYearStart}).${missing ? ` ${missing}` : ''}`,
      rows: [
        { label: 'ISA used', value: `${gbp(tw.isaUsed)} of ${gbp(tw.isaLimit)}` },
        { label: 'Pension used (yours + employer)', value: `${gbp(tw.pensionUsed)} of ${gbp(tw.pensionLimit)}` },
      ],
    };
  }

  // 3. Net worth / safe to spend
  if (/\b(net worth|wealth|safe to spend|disposable|where do i stand)\b/.test(lower)) {
    const nw = ctx.netWorth;
    const sts = ctx.safeToSpend;
    const netWorthText = `Net worth: ${nw.currentNetWorth < 0 ? '-' : ''}${gbp(nw.currentNetWorth)}`;
    const assetsText = `Assets ${gbp(nw.currentAssets)} minus liabilities ${gbp(nw.currentLiabilities)}.`;
    const rows = [
      { label: 'Total assets', value: gbp(nw.currentAssets) },
      { label: 'Total liabilities', value: gbp(nw.currentLiabilities) },
    ];
    if (sts === null) {
      return { headline: `${netWorthText} · Safe to spend is not available yet.`, detail: assetsText, rows };
    }
    return {
      headline: `${netWorthText} · Safe to spend: ${sts.safeToSpend < 0 ? '-' : ''}${gbp(sts.safeToSpend)}`,
      detail: `${assetsText} Current accounts ${sts.startBalance < 0 ? '-' : ''}${gbp(sts.startBalance)} minus ${gbp(sts.billsBeforePayday)} bills before payday and ${gbp(sts.cardDebtCounted)} card balances.`,
      rows: [...rows, { label: 'Safe to spend', value: `${sts.safeToSpend < 0 ? '-' : ''}${gbp(sts.safeToSpend)}` }],
    };
  }

  // 4. Year-vs-year comparison (e.g. "Compare 2024 vs 2025")
  const yearsMentioned = [...lower.matchAll(/\b(20\d{2})\b/g)].map(m => m[1]!);
  if (yearsMentioned.length >= 2) {
    const [y1, y2] = [yearsMentioned[0]!, yearsMentioned[1]!];
    const sumYear = (yr: string) => {
      let spend = 0;
      let income = 0;
      for (const tx of ctx.spendingLedger) {
        if (!tx.date.startsWith(`${yr}-`)) continue;
        if (tx.amount > 0) spend += tx.amount;
        else income += Math.abs(tx.amount);
      }
      return { spend: round2(spend), income: round2(income), net: round2(income - spend) };
    };
    const a = sumYear(y1);
    const b = sumYear(y2);
    const diff = round2(b.spend - a.spend);
    return {
      headline: `${y2} spending is ${gbp(b.spend)} (${diff >= 0 ? '+' : '-'}${gbp(diff)} vs ${y1})`,
      detail: `${y1}: ${gbp(a.income)} in, ${gbp(a.spend)} out · ${y2}: ${gbp(b.income)} in, ${gbp(b.spend)} out.`,
      rows: [
        { label: `${y1} net saved`, value: `${a.net < 0 ? '-' : '+'}${gbp(a.net)}` },
        { label: `${y2} net saved`, value: `${b.net < 0 ? '-' : '+'}${gbp(b.net)}` },
      ],
    };
  }

  // 5. Top merchants (optional year filter)
  const yearFilter = yearsMentioned[0] ?? (/\bthis year\b/.test(lower) ? ctx.today.slice(0, 4) : null);
  if (/\b(top merchants|most spent|biggest merchants|where.*spend)\b/.test(lower)) {
    // Same ranking as the Merchants tab (people left out), so the two agree. One calendar year.
    const year = Number(yearFilter ?? ctx.today.slice(0, 4));
    const top = merchantSpendByYear(ctx.spendingLedger, year, ctx.cardAccountIds, ctx.dismissed).merchants.slice(0, 6);
    const scope = `in ${year}`;
    return {
      headline: top.length > 0 ? `Top merchant ${scope}: ${top[0]!.label} (${gbp(top[0]!.spend)})` : `No spending found ${scope}`,
      detail: `Ranked by transfer-excluded spending ${scope}, payments to people left out.`,
      rows: top.map(item => ({
        label: `${item.label} (${item.visits} visits)`,
        value: gbp(round2(item.spend)),
      })),
    };
  }

  // 6. Fallback: search by merchant or category keyword, with a year or a month if one is named
  const month = monthAsked(lower, ctx.today);
  const search = (text: string, within: string | null, scope: string): AskMoneyAnswer | null => {
    const keyword = plain(text)
      .replace(/\b(how much|did i|spend|spent|on|in|for|at|total|my|show|me|all time|this year|20\d{2})\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    // A month and nothing else asks for everything spent in it.
    if (keyword.length < 2 && !(keyword === '' && within?.length === 7)) return null;
    let spend = 0;
    const payments = new Set<string>();
    const rows: readonly (MerchantSpendRow & { partOf?: string })[] = ctx.categoryLedger ?? ctx.spendingLedger;
    for (const tx of rows) {
      if (tx.amount <= 0) continue;
      if (within && !tx.date.startsWith(`${within}-`)) continue;
      // From the start of a word: "m s" is M&S, not the middle of "gym subscription".
      if (` ${plain(`${tx.merchant ?? ''} ${tx.name} ${tx.category ?? ''}`)}`.includes(` ${keyword}`)) {
        spend += tx.amount;
        payments.add(tx.partOf ?? tx.id);
      }
    }
    const count = payments.size;
    if (count === 0) return null;
    return {
      headline: keyword ? `${gbp(round2(spend))} on "${keyword}" ${scope}` : `${gbp(round2(spend))} spent ${scope}`,
      detail: `${count} ${count === 1 ? 'transaction' : 'transactions'} · average ${gbp(round2(spend / count))}.`,
    };
  };
  const everything = () => search(lower, yearFilter, yearFilter ? `in ${yearFilter}` : 'across your ledger');
  let found: AskMoneyAnswer | null;
  if (month) {
    const named = search(month.rest, null, '');
    // A shop can have a month in its name, so its whole name is tried first.
    found = (named && everything()) ?? search(month.rest, month.key, `in ${month.label}`)
      ?? (named ? { headline: `Nothing in ${month.label}`, detail: 'It does appear in other months.' } : null)
      ?? everything();
  } else {
    found = everything();
  }
  if (found) return found;

  return {
    headline: `No direct match for "${q}"`,
    detail: 'Try asking about "Active subscriptions", "Top merchants 2026", "Compare 2024 vs 2025", "ISA & Pension", "Net worth", or a merchant/category name.',
  };
}
