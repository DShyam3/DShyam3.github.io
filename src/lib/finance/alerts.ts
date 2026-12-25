/**
 * What the position is trying to tell you.
 *
 * Every alert is derived, never stored: it is a function of the current
 * position and today's date, so it appears when the condition is true and
 * disappears when it stops being true. Nothing to mark as read, nothing to go
 * stale, and no second source of truth to reconcile against the ledger.
 *
 * Alerts carry a code and typed data rather than a sentence. Phrasing is the
 * UI's job — the same reason `Verdict` is a code and not a paragraph — and it
 * keeps this module pure and translatable.
 */

import { monthsUntil, planGoals, savedParts } from './goal-plan';
import { exactTaxYearOf, UK_TAX_YEARS } from './uk-tax-years';

export type AlertSeverity = 'critical' | 'warning' | 'info';

export type FinanceAlert =
  /** Half the app measures against a budget that does not exist. */
  | { code: 'no_budget'; severity: 'info' }
  /** Spending has passed the budget for the month. */
  | { code: 'over_budget'; severity: 'warning'; overBy: number }
  /** Bills whose due day has already passed and are still unpaid. */
  | { code: 'bills_overdue'; severity: 'critical'; count: number; total: number }
  | { code: 'bills_due_soon'; severity: 'warning'; count: number; total: number; withinDays: number }
  /** Spendable cash has fallen below what the emergency fund should hold. It speaks for the fund's goal too, so
   *  that goal gets no `goal_off_track` of its own; `late` is there when it will also miss its date. */
  | {
      code: 'emergency_fund_short';
      severity: 'critical';
      shortfall: number;
      target: number;
      goalId?: string;
      late?: { monthsNeeded: number; monthsAvailable: number };
    }
  | { code: 'unreviewed_transactions'; severity: 'info'; count: number }
  /** At the current contribution rate the goal misses its target date. */
  | {
      code: 'goal_off_track';
      severity: 'warning';
      goalId: string;
      goalName: string;
      monthsNeeded: number;
      monthsAvailable: number;
    }
  /** Debt costing more than cash could plausibly earn, while cash beyond the
   *  emergency fund sits idle. Information, not a recommendation. */
  | {
      code: 'costly_debt_beside_cash';
      severity: 'warning';
      spareCash: number;
      costlyDebtTotal: number;
      coverable: number;
      /** Net of what the cash would have earned when `cashRatePercent` is known;
       *  gross interest otherwise. */
      annualInterestCovered: number;
      highestAprDebtName: string;
      highestAprPercent: number;
      aprThresholdPercent: number;
      /** The stated cash AER the debts were compared with; null when the
       *  fallback threshold applied. */
      cashRatePercent: number | null;
    }
  /** Share of known card limits in use is above the level scoring bands step at. */
  | {
      code: 'credit_utilisation_high';
      severity: 'warning';
      utilisationPercent: number;
      totalOwed: number;
      totalLimit: number;
      thresholdPercent: number;
      highestCardName: string;
      highestCardPercent: number;
    }
  /** Bureaus logged recently but not yet this calendar month. */
  | { code: 'credit_scores_due'; severity: 'info'; bureauNames: string[] }
  /** Payments from people that look like paying back a spend, waiting on a yes. Counts only: no names reach a model. */
  | { code: 'people_paid_back'; severity: 'info'; count: number; total: number }
  /** Shares of confirmed shared spends nobody has paid back yet. */
  | { code: 'people_share_open'; severity: 'info'; count: number; total: number }
  /** Unmatched payslips whose exact take-home reached the bank. */
  | { code: 'payslips_to_match'; severity: 'info'; count: number; total: number }
  /** The next tax year starts within a month, or has started, and the app has no rates for it. */
  | { code: 'tax_rates_missing'; severity: 'info'; taxYear: number }
  /** Tax code is non-cumulative/emergency or latest regular payslip tax drifts from expected. */
  | {
      code: 'tax_code_check';
      severity: 'warning';
      taxCode: string;
      isEmergencyCode: boolean;
      /** Income tax taken on the latest regular-gross payslip, or null when not drifted. */
      actualMonthlyTax: number | null;
      /** Expected monthly income tax from settings, or null when not drifted. */
      expectedMonthlyTax: number | null;
      /** actualMonthlyTax - expectedMonthlyTax (positive = more tax taken than expected), or null. */
      monthlyDiff: number | null;
    };

export interface AlertBill {
  id: string;
  name: string;
  amount: number;
  /** Day of the month it falls due. */
  dueDate: number;
  isPaid: boolean;
  dueThisMonth: boolean;
}

export interface AlertGoal {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  monthlyContribution: number;
  /** YYYY-MM-DD, or empty when the goal has no deadline. */
  targetDate: string;
  isEmergencyFund?: boolean;
}

export interface AlertDebt {
  id: string;
  name: string;
  type: 'mortgage' | 'student' | 'auto' | 'personal' | 'credit' | 'other';
  repaymentType: 'amortising' | 'income_contingent' | 'pcp';
  /** Outstanding, positive. */
  balance: number;
  /** Annual percentage rate, e.g. 24.9. */
  aprPercent: number;
}

export interface AlertCreditCard {
  id: string;
  name: string;
  /** Ledger sign: negative = owed, positive = in credit. */
  balance: number;
  /** Null when unknown -- never treat as zero. */
  creditLimit: number | null;
}

export interface AlertCreditBureau {
  /** Display name, as the bureau is labelled on screen. */
  name: string;
  /** YYYY-MM-DD of every score logged for it. Empty = not tracked. */
  scoreDates: string[];
}

/**
 * What the cash beside a debt earns, as AER percent: the best rate among the
 * current and savings accounts holding money, so clearing debt with that cash
 * gives up at most this. Known only when every one of them states its rate; one
 * unstated account could hold most of the cash at any rate, so then it is null
 * and the costly-debt rule falls back to its fixed bound.
 */
export const cashRateOf = (
  accounts: readonly { type: string; balance: number; interestRate?: number | null }[],
): number | null => {
  const holding = accounts.filter(a => (a.type === 'checking' || a.type === 'savings') && a.balance > 0);
  if (holding.length === 0) return null;
  const rates = holding.map(a => a.interestRate);
  if (!rates.every((r): r is number => typeof r === 'number' && Number.isFinite(r) && r >= 0)) return null;
  return Math.max(...rates);
};

export interface AlertInput {
  /** Null when the budget did not load, so whether one is set is unknown. */
  hasBudget: boolean | null;
  totalBudget: number;
  totalSpent: number;
  liquidAssets: number;
  emergencyFundTarget: number;
  unreviewedCount: number;
  bills: AlertBill[];
  goals: AlertGoal[];
  debts: AlertDebt[];
  creditCards: AlertCreditCard[];
  creditBureaus: AlertCreditBureau[];
  /** What the spare cash earns, from `cashRateOf`; null when that is not known. */
  cashRatePercent: number | null;
  /** From the People matcher; absent where it is not run. */
  people?: { paidBackCount: number; paidBackTotal: number; openCount: number; openTotal: number };
  /** Unmatched payslips whose exact take-home reached the bank. */
  payslipsToMatch?: { count: number; total: number };
  /** Tax code and latest regular payslip income tax vs expected, for spotting emergency codes or tax drift. */
  taxCheck?: {
    taxCode: string;
    actualMonthlyTax: number | null;
    expectedMonthlyTax: number | null;
  };
}

/** A bill falling due within this many days counts as imminent. */
const DUE_SOON_DAYS = 7;

// Fallback only, for when no account states its rate. It sits comfortably above
// what easy-access cash has paid in the UK in recent years (Bank Rate peaked at
// 5.25% in 2023), so a debt at or above it costs more than the cash beside it
// can earn. When a cash rate is known, debts are compared with that instead.
export const COSTLY_DEBT_APR_PERCENT = 10;

/** GBP/year. Below this, a year's saved interest is noise, not guidance. */
export const MIN_ANNUAL_INTEREST_WORTH_NOTING = 25;

// Where UK credit scoring bands commonly step, per commonly cited bureau
// guidance -- not a regulation, and not the same figure every bureau uses.
export const CREDIT_UTILISATION_THRESHOLD_PERCENT = 30;

/** Months a bureau can go unlogged and still be reminded about. Past this it
 *  reads as a service no longer used, and goes quiet until logged again. */
export const CREDIT_SCORE_LAPSE_MONTHS = 2;

/** GBP/month. Below this, a monthly income tax difference is PAYE rounding noise. */
export const TAX_CODE_DRIFT_MONTHLY_THRESHOLD = 25;

/** True for UK non-cumulative (W1/M1/X) or flat-rate emergency codes (0T/BR/D0/D1). */
export const isEmergencyTaxCode = (code: string): boolean => {
  const clean = code.trim().toUpperCase();
  if (!clean) return false;
  return /^(?:0T|BR|D0|D1)(?:\b|$)|(?:W1|M1|X)$/.test(clean);
};

const SEVERITY_ORDER: Record<AlertSeverity, number> = { critical: 0, warning: 1, info: 2 };

const round2 = (n: number) => Math.round(n * 100) / 100;

export interface CreditUse { owed: number; limit: number; percent: number }

/**
 * How much of the cards' limits is in use, the most used card first. Null when
 * no card has a known limit: such a card is left out entirely -- neither owed
 * nor limit counts -- rather than assuming a limit or treating it as maxed.
 */
export function creditUse(cards: readonly AlertCreditCard[]): (CreditUse & { cards: (CreditUse & { id: string; name: string })[] }) | null {
  const known = cards.flatMap(({ id, name, balance, creditLimit }) => {
    if (creditLimit === null || !Number.isFinite(creditLimit) || creditLimit <= 0) return [];
    const owed = Math.max(0, -balance);
    return [{ id, name, owed, limit: creditLimit, share: owed / creditLimit }];
  });
  if (known.length === 0) return null;
  const owed = round2(known.reduce((s, c) => s + c.owed, 0));
  const limit = round2(known.reduce((s, c) => s + c.limit, 0));
  return {
    owed,
    limit,
    percent: Math.round((owed / limit) * 100),
    cards: known
      .sort((a, b) => b.share - a.share || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
      .map(({ share, ...card }) => ({ ...card, percent: Math.round(share * 100) })),
  };
}

/**
 * Derives every alert that currently applies, most serious first.
 *
 * `today` is passed rather than read from the clock so the same position gives
 * the same alerts whenever it is evaluated.
 */
export const deriveAlerts = (input: AlertInput, today: string): FinanceAlert[] => {
  const alerts: FinanceAlert[] = [];
  const dayOfMonth = Number(today.slice(8, 10));

  const emergencyShortfall = round2(
    Math.max(0, input.emergencyFundTarget - input.liquidAssets),
  );
  const short: Extract<FinanceAlert, { code: 'emergency_fund_short' }> | null = input.emergencyFundTarget > 0 && emergencyShortfall > 0
    ? { code: 'emergency_fund_short', severity: 'critical', shortfall: emergencyShortfall, target: input.emergencyFundTarget }
    : null;
  if (short) alerts.push(short);

  const dueThisMonth = input.bills.filter(b => b.dueThisMonth && !b.isPaid);

  const overdue = dueThisMonth.filter(b => b.dueDate < dayOfMonth);
  if (overdue.length > 0) {
    alerts.push({
      code: 'bills_overdue',
      severity: 'critical',
      count: overdue.length,
      total: round2(overdue.reduce((s, b) => s + b.amount, 0)),
    });
  }

  const soon = dueThisMonth.filter(
    b => b.dueDate >= dayOfMonth && b.dueDate - dayOfMonth <= DUE_SOON_DAYS,
  );
  if (soon.length > 0) {
    alerts.push({
      code: 'bills_due_soon',
      severity: 'warning',
      count: soon.length,
      total: round2(soon.reduce((s, b) => s + b.amount, 0)),
      withinDays: DUE_SOON_DAYS,
    });
  }

  // Only meaningful against a budget that exists; "over £0" is not a fact about
  // spending, it is a fact about configuration, and no_budget says that better.
  if (input.hasBudget && input.totalSpent > input.totalBudget) {
    alerts.push({
      code: 'over_budget',
      severity: 'warning',
      overBy: round2(input.totalSpent - input.totalBudget),
    });
  }

  // The same dates Plan gives: a finished goal's money moves on to the rest.
  const plan = planGoals(input.goals, savedParts(input.goals), 600);
  for (const goal of input.goals) {
    const saidAbove = goal.isEmergencyFund ? short : null;
    if (saidAbove) saidAbove.goalId = goal.id;
    const remaining = goal.targetAmount - goal.currentAmount;
    if (remaining <= 0 || goal.monthlyContribution <= 0) continue;
    const monthsAvailable = monthsUntil(today, goal.targetDate);
    if (monthsAvailable === null) continue;
    const monthsNeeded = plan.doneIn.get(goal.id) ?? Math.ceil(remaining / goal.monthlyContribution);
    if (monthsNeeded > monthsAvailable && saidAbove) {
      saidAbove.late = { monthsNeeded, monthsAvailable };
    } else if (monthsNeeded > monthsAvailable) {
      alerts.push({
        code: 'goal_off_track',
        severity: 'warning',
        goalId: goal.id,
        goalName: goal.name,
        monthsNeeded,
        monthsAvailable,
      });
    }
  }

  // Costly debt beside idle cash. Without an emergency fund target there is no
  // way to tell which cash is spare, so the rule stays silent.
  if (input.emergencyFundTarget > 0) {
    const spareCash = round2(input.liquidAssets - input.emergencyFundTarget);
    if (spareCash > 0) {
      // "Clear it with cash" is a different question for both of these,
      // whatever their APR: a student loan is income-contingent and may be
      // written off, so cash paid in can be cash that was never owed; a
      // mortgage carries early-repayment charges and overpayment caps.
      const cashRate =
        input.cashRatePercent !== null &&
        Number.isFinite(input.cashRatePercent) &&
        input.cashRatePercent >= 0
          ? input.cashRatePercent
          : null;
      const eligible = input.debts
        .filter(
          d =>
            d.repaymentType !== 'income_contingent' &&
            d.type !== 'student' &&
            d.type !== 'mortgage' &&
            d.balance > 0 &&
            Number.isFinite(d.aprPercent) &&
            // Equal rates save nothing, so a known cash rate needs a strict excess.
            (cashRate === null
              ? d.aprPercent >= COSTLY_DEBT_APR_PERCENT
              : d.aprPercent > cashRate),
        )
        .sort(
          (a, b) =>
            b.aprPercent - a.aprPercent || b.balance - a.balance || a.id.localeCompare(b.id),
        );

      if (eligible.length > 0) {
        // Greedy allocation, highest APR first: spare cash would clear the
        // most expensive balance before the next, so that is the interest it
        // could plausibly cover.
        let remaining = spareCash;
        let annualInterestCovered = 0;
        for (const debt of eligible) {
          const allocated = Math.min(remaining, debt.balance);
          // One year's simple interest at today's balance and rate -- an
          // approximation, not a schedule.
          // With a known cash rate, less what that cash would have earned.
          annualInterestCovered += (allocated * (debt.aprPercent - (cashRate ?? 0))) / 100;
          remaining -= allocated;
        }
        annualInterestCovered = round2(annualInterestCovered);
        const costlyDebtTotal = round2(eligible.reduce((s, d) => s + d.balance, 0));

        if (annualInterestCovered >= MIN_ANNUAL_INTEREST_WORTH_NOTING) {
          alerts.push({
            code: 'costly_debt_beside_cash',
            severity: 'warning',
            spareCash,
            costlyDebtTotal,
            coverable: round2(Math.min(spareCash, costlyDebtTotal)),
            annualInterestCovered,
            highestAprDebtName: eligible[0].name,
            highestAprPercent: eligible[0].aprPercent,
            aprThresholdPercent: cashRate ?? COSTLY_DEBT_APR_PERCENT,
            cashRatePercent: cashRate,
          });
        }
      }
    }
  }

  // Compare the rounded, displayed percentage rather than the raw ratio so
  // the number shown and the reason the alert fired never disagree.
  const use = creditUse(input.creditCards);
  if (use && use.percent > CREDIT_UTILISATION_THRESHOLD_PERCENT) {
    alerts.push({
      code: 'credit_utilisation_high',
      severity: 'warning',
      utilisationPercent: use.percent,
      totalOwed: use.owed,
      totalLimit: use.limit,
      thresholdPercent: CREDIT_UTILISATION_THRESHOLD_PERCENT,
      highestCardName: use.cards[0].name,
      highestCardPercent: use.cards[0].percent,
    });
  }

  if (input.hasBudget === false) {
    alerts.push({ code: 'no_budget', severity: 'info' });
  }

  if (input.unreviewedCount > 0) {
    alerts.push({
      code: 'unreviewed_transactions',
      severity: 'info',
      count: input.unreviewedCount,
    });
  }

  // Scores refresh monthly, so a bureau is due once a new month starts without
  // one. Never logged, or lapsed past the window, means it is not tracked, and
  // there is no dismiss to silence it, so it stays quiet.
  const dueBureaus = input.creditBureaus
    .filter(b => {
      if (b.scoreDates.length === 0) return false;
      const latest = b.scoreDates.reduce((a, d) => (d > a ? d : a));
      const ahead = monthsUntil(today, latest);
      return ahead !== null && -ahead >= 1 && -ahead <= CREDIT_SCORE_LAPSE_MONTHS;
    })
    .map(b => b.name);
  if (dueBureaus.length > 0) {
    alerts.push({ code: 'credit_scores_due', severity: 'info', bureauNames: dueBureaus });
  }

  const people = input.people;
  if (people && people.paidBackCount > 0) {
    alerts.push({ code: 'people_paid_back', severity: 'info', count: people.paidBackCount, total: round2(people.paidBackTotal) });
  }
  if (people && people.openCount > 0) {
    alerts.push({ code: 'people_share_open', severity: 'info', count: people.openCount, total: round2(people.openTotal) });
  }

  if (input.payslipsToMatch && input.payslipsToMatch.count > 0) {
    alerts.push({
      code: 'payslips_to_match',
      severity: 'info',
      count: input.payslipsToMatch.count,
      total: round2(input.payslipsToMatch.total),
    });
  }

  const inAMonth = new Date(`${today}T00:00:00`);
  inAMonth.setMonth(inAMonth.getMonth() + 1);
  const nextTaxYear = exactTaxYearOf(inAMonth);
  if (nextTaxYear > UK_TAX_YEARS[UK_TAX_YEARS.length - 1]!) {
    alerts.push({ code: 'tax_rates_missing', severity: 'info', taxYear: nextTaxYear });
  }

  if (input.taxCheck) {
    const taxCode = input.taxCheck.taxCode.trim().toUpperCase();
    const emergency = isEmergencyTaxCode(taxCode);
    const { actualMonthlyTax, expectedMonthlyTax } = input.taxCheck;
    const diff =
      actualMonthlyTax !== null &&
      expectedMonthlyTax !== null &&
      Number.isFinite(actualMonthlyTax) &&
      Number.isFinite(expectedMonthlyTax) &&
      expectedMonthlyTax > 0
        ? round2(actualMonthlyTax - expectedMonthlyTax)
        : null;
    const hasDrift = diff !== null && Math.abs(diff) >= TAX_CODE_DRIFT_MONTHLY_THRESHOLD;
    if (emergency || hasDrift) {
      alerts.push({
        code: 'tax_code_check',
        severity: 'warning',
        taxCode,
        isEmergencyCode: emergency,
        actualMonthlyTax: hasDrift ? round2(actualMonthlyTax as number) : null,
        expectedMonthlyTax: hasDrift ? round2(expectedMonthlyTax as number) : null,
        monthlyDiff: hasDrift ? diff : null,
      });
    }
  }

  return alerts.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
};
