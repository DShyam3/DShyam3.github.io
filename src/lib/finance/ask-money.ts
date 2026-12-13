/**
 * Treasury.sh-style deterministic "Ask Your Money" query engine.
 *
 * Answers common plain-English questions directly from local rows with zero
 * AI API key and zero hallucinated arithmetic. Designed so an optional LLM
 * layer (llm.ts) can sit on top later for open-ended phrasing without ever
 * computing numbers itself (REHAUL_PLAN.md 7.P).
 */

import { canonicalMerchantName, resolveMerchant } from './merchant';
import type { SubscriptionRadarSummary } from './subscription-lifecycle';
import type { HistoricalNetWorthResult, UkTaxWrapperProgress } from './net-worth-history';
import type { SafeToSpendUntilPayday } from './pacing';

export interface AskMoneyAnswer {
  headline: string;
  detail: string;
  rows?: Array<{ label: string; value: string }>;
}

export interface AskMoneyContext {
  spendingLedger: readonly { name: string; merchant?: string | null; category?: string | null; amount: number; date: string }[];
  subscriptions: SubscriptionRadarSummary;
  netWorth: HistoricalNetWorthResult;
  taxWrappers: UkTaxWrapperProgress;
  safeToSpend: SafeToSpendUntilPayday | null;
  today: string;
}

const gbp = (n: number): string =>
  `£${Math.abs(n).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const round2 = (n: number): number => Math.round(n * 100) / 100;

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
    return {
      headline: `Tax year ${tw.taxYearLabel}: ${gbp(tw.isaUsed)} / £20,000 ISA · ${gbp(tw.pensionUsed)} / £60,000 Pension`,
      detail: `${gbp(tw.isaRemaining)} ISA headroom and ${gbp(tw.pensionRemaining)} Pension headroom remaining (since ${tw.taxYearStart}).`,
      rows: [
        { label: 'ISA used', value: `${gbp(tw.isaUsed)} of ${gbp(tw.isaLimit)}` },
        { label: 'Pension used (EE + ER)', value: `${gbp(tw.pensionUsed)} of ${gbp(tw.pensionLimit)}` },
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
      detail: `${assetsText} Current accounts ${sts.startBalance < 0 ? '-' : ''}${gbp(sts.startBalance)} minus ${gbp(sts.billsBeforePayday)} bills before payday and ${gbp(sts.liveCreditCardDebt)} card balances.`,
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
    const byMerchant = new Map<string, { label: string; spend: number; count: number }>();
    for (const tx of ctx.spendingLedger) {
      if (tx.amount <= 0) continue;
      if (yearFilter && !tx.date.startsWith(`${yearFilter}-`)) continue;
      const raw = (tx.merchant || tx.name || '').trim();
      const slug = resolveMerchant(raw).slug;
      if (!slug) continue;
      const existing = byMerchant.get(slug);
      if (existing) {
        existing.spend += tx.amount;
        existing.count += 1;
      } else {
        byMerchant.set(slug, { label: canonicalMerchantName(raw), spend: tx.amount, count: 1 });
      }
    }
    const top = [...byMerchant.values()].sort((a, b) => b.spend - a.spend).slice(0, 6);
    const scope = yearFilter ? `in ${yearFilter}` : 'all time';
    return {
      headline: top.length > 0 ? `Top merchant ${scope}: ${top[0]!.label} (${gbp(top[0]!.spend)})` : `No spending found ${scope}`,
      detail: `Ranked by transfer-excluded spending ${scope}.`,
      rows: top.map(item => ({
        label: `${item.label} (${item.count} visits)`,
        value: gbp(round2(item.spend)),
      })),
    };
  }

  // 6. Fallback: search by merchant or category keyword (optional year filter)
  const keyword = lower
    .replace(/\b(how much|did i|spend|spent|on|in|for|at|total|my|show|me|all time|this year|20\d{2})\b/g, ' ')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (keyword.length >= 2) {
    let spend = 0;
    let count = 0;
    for (const tx of ctx.spendingLedger) {
      if (tx.amount <= 0) continue;
      if (yearFilter && !tx.date.startsWith(`${yearFilter}-`)) continue;
      const hay = `${tx.merchant ?? ''} ${tx.name} ${tx.category ?? ''}`.toLowerCase();
      if (hay.includes(keyword)) {
        spend += tx.amount;
        count += 1;
      }
    }
    const scope = yearFilter ? `in ${yearFilter}` : 'across your ledger';
    if (count > 0) {
      return {
        headline: `${gbp(round2(spend))} on "${keyword}" ${scope}`,
        detail: `${count} ${count === 1 ? 'transaction' : 'transactions'} · average ${gbp(round2(spend / count))}.`,
      };
    }
  }

  return {
    headline: `No direct match for "${q}"`,
    detail: 'Try asking about "Active subscriptions", "Top merchants 2026", "Compare 2024 vs 2025", "ISA & Pension", "Net worth", or a merchant/category name.',
  };
}
