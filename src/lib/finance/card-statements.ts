/**
 * Credit card statement cycle estimation and upcoming full-repayment projection.
 * Pure rules over rows, in whole pence. Assumes the card is repaid in full each cycle.
 */
import { addMonths, epochDay, isoOfEpochDay } from './dates';
import type { BankAccount, MockTransaction } from './types';

export type CardStatementBasis = 'statement' | 'reconstructed' | 'current' | 'estimated' | 'unknown';

export interface CardStatementOccurrence {
  cardId: string;
  cardName: string;
  date: string;
  amount: number | null;
  basis: CardStatementBasis;
  /** Newest known repayment id, if any. */
  paymentId: string;
}

export interface CardStatementSummary {
  /** Known or inferred statement cut-off day of month (1-31). */
  statementDay: number | null;
  /** Known or inferred due day of month (1-31). */
  dueDay: number | null;
  /** Historical median full repayment when at least two observations exist. */
  typicalAmount: number | null;
  /** Settled card spending since the latest closed statement cut-off, when positive. */
  accruedSinceCutOff: number | null;
  /** Next upcoming statement or repayment on or after `today`. */
  next: CardStatementOccurrence | null;
}

const RECENT_REPAYMENTS = 6;
const MIN_CYCLE_GAP = 14;
const MAX_CYCLE_GAP = 35;
const TYPICAL_CYCLE_GAP = 25;
/** Window before a due date where a repayment without a known statement_date counts as paying it. */
const REPAYMENT_WINDOW_BEFORE = 14;
const REPAYMENT_WINDOW_AFTER = 4;
const EXACT_MATCH_PENCE = 2;

const pence = (pounds: number) => Math.round(pounds * 100);
const accountOf = (tx: MockTransaction) => tx.bankAccountId || tx.accountId || '';

/** Clamps `day` to the valid length of `YYYY-MM` (e.g. 31 in Feb -> 28/29). */
export function clampedMonthDate(month: string, day: number): string {
  const year = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  const clamped = Math.max(1, Math.min(day, new Date(Date.UTC(year, m, 0)).getUTCDate()));
  return `${month}-${String(clamped).padStart(2, '0')}`;
}

/** Shifts a weekend or UK bank holiday forward to the next working day. */
export function nextWorkingDay(date: string, bankHolidays: Readonly<Record<string, string>> = {}): string {
  const start = epochDay(date);
  if (start === undefined) return date;
  for (let offset = 0; offset <= 14; offset += 1) {
    const iso = isoOfEpochDay(start + offset);
    const weekday = new Date(`${iso}T00:00:00Z`).getUTCDay();
    if (weekday !== 0 && weekday !== 6 && !bankHolidays[iso]) return iso;
  }
  return date;
}

/**
 * Reconstructs the balance owed on a credit card at the end of `onDate`, working
 * backward from today's settled balance through settled card transactions.
 * On card accounts, purchases are positive and refunds/repayments are negative.
 */
export function balanceOnCard(
  owedNow: number,
  cardTransactions: readonly MockTransaction[],
  onDate: string,
  today: string,
): number {
  if (onDate >= today) return Math.round(owedNow * 100) / 100;
  let afterPence = 0;
  for (const tx of cardTransactions) {
    const day = tx.date.slice(0, 10);
    if (day > onDate && day <= today && Number.isFinite(tx.amount)) {
      afterPence += pence(tx.amount);
    }
  }
  return (pence(owedNow) - afterPence) / 100;
}

/** Finds the unique occurrence of `statementDay` falling 14..35 days before `dueDate`. */
function cutOffBeforeDue(dueDate: string, statementDay: number): string | null {
  const dueEpoch = epochDay(dueDate);
  if (dueEpoch === undefined) return null;
  const dueMonth = dueDate.slice(0, 7);
  for (const month of [dueMonth, addMonths(dueMonth, -1), addMonths(dueMonth, -2)]) {
    const candidate = clampedMonthDate(month, statementDay);
    const candEpoch = epochDay(candidate);
    if (candEpoch === undefined) continue;
    const gap = dueEpoch - candEpoch;
    if (gap >= MIN_CYCLE_GAP && gap <= MAX_CYCLE_GAP) return candidate;
  }
  return null;
}

/**
 * Infers the card's monthly statement cut-off day (1..31) by matching historical
 * full repayments (and any known current statement) against the reconstructed
 * card balance on each candidate day.
 */
export function inferStatementDay({
  owedNow,
  cardTransactions,
  repayments,
  statementBalance,
  statementDueDate,
  today,
}: {
  owedNow: number;
  cardTransactions: readonly MockTransaction[];
  repayments: readonly MockTransaction[];
  statementBalance?: number | null;
  statementDueDate?: string | null;
  today: string;
}): number | null {
  const settledCardTxs = cardTransactions.filter(tx => tx.date.slice(0, 10) <= today && Number.isFinite(tx.amount));
  if (settledCardTxs.length === 0) return null;

  let oldestTxDate = today;
  for (const tx of settledCardTxs) {
    const d = tx.date.slice(0, 10);
    if (d < oldestTxDate) oldestTxDate = d;
  }

  type Obs = { dueDate: string; amount: number; currentKnown: boolean };
  const obs: Obs[] = [];
  if (statementBalance !== null && statementBalance !== undefined && Number.isFinite(statementBalance) && statementDueDate) {
    obs.push({ dueDate: statementDueDate, amount: statementBalance, currentKnown: true });
  }
  const recentRepays = [...repayments]
    .filter(tx => tx.date.slice(0, 10) <= today && tx.amount > 0)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, RECENT_REPAYMENTS);
  for (const tx of recentRepays) {
    obs.push({ dueDate: tx.date.slice(0, 10), amount: tx.amount, currentKnown: false });
  }
  if (obs.length === 0) return null;

  let best: { day: number; exact: number; close: number; totalErr: number; gapDist: number } | null = null;
  for (let day = 1; day <= 31; day += 1) {
    let exact = 0;
    let close = 0;
    let currentExactWithMovement = false;
    let totalErr = 0;
    let gapDist = 0;
    let checked = 0;

    for (const item of obs) {
      const cutOff = cutOffBeforeDue(item.dueDate, day);
      if (!cutOff || cutOff > today || cutOff < oldestTxDate) continue;
      const bal = balanceOnCard(owedNow, settledCardTxs, cutOff, today);
      const err = Math.abs(pence(bal) - pence(item.amount));
      const tol = Math.max(100, Math.round(pence(item.amount) * 0.01));
      checked += 1;
      totalErr += err;
      const gap = epochDay(item.dueDate)! - epochDay(cutOff)!;
      gapDist += Math.abs(gap - TYPICAL_CYCLE_GAP);
      if (err <= EXACT_MATCH_PENCE) {
        exact += 1;
        if (item.currentKnown && settledCardTxs.some(tx => tx.date.slice(0, 10) > cutOff && tx.date.slice(0, 10) <= today)) {
          currentExactWithMovement = true;
        }
      }
      if (err <= tol) close += 1;
    }

    if (checked === 0) continue;
    const qualified = close >= 2 || currentExactWithMovement;
    if (!qualified) continue;

    if (
      !best
      || exact > best.exact
      || (exact === best.exact && close > best.close)
      || (exact === best.exact && close === best.close && totalErr < best.totalErr)
      || (exact === best.exact && close === best.close && totalErr === best.totalErr && gapDist < best.gapDist)
    ) {
      best = { day, exact, close, totalErr, gapDist };
    }
  }
  return best?.day ?? null;
}

/** Median of recent positive repayment amounts (in GBP). Null when fewer than two exist. */
export function typicalStatementAmount(
  repayments: readonly MockTransaction[],
  knownStatementBalance?: number | null,
): number | null {
  const values = [...repayments]
    .filter(tx => tx.amount > 0)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, RECENT_REPAYMENTS)
    .map(tx => pence(tx.amount));
  if (values.length < 2 && knownStatementBalance !== null && knownStatementBalance !== undefined && knownStatementBalance > 0) {
    values.unshift(pence(knownStatementBalance));
  }
  if (values.length < 2) return null;
  values.sort((a, b) => a - b);
  const mid = Math.floor(values.length / 2);
  const medianPence = values.length % 2 === 1
    ? values[mid]!
    : Math.round((values[mid - 1]! + values[mid]!) / 2);
  return medianPence / 100;
}

/** True when a repayment has already settled the card's stored statement. */
export function isKnownStatementPaid(
  card: Pick<BankAccount, 'statementBalance' | 'statementDate' | 'statementDueDate'>,
  repayments: readonly MockTransaction[],
  today: string,
): boolean {
  const due = card.statementDueDate;
  if (!due) return true;
  if (due < today) return true;
  const dueEpoch = epochDay(due);
  if (dueEpoch === undefined) return true;

  const startDate = card.statementDate ?? isoOfEpochDay(dueEpoch - REPAYMENT_WINDOW_BEFORE);
  const paidPence = repayments.reduce((sum, tx) => {
    const day = tx.date.slice(0, 10);
    if (tx.amount > 0 && day > startDate && day <= due && day <= today) {
      return sum + pence(tx.amount);
    }
    return sum;
  }, 0);

  if (card.statementBalance === null || card.statementBalance === undefined) {
    return paidPence > 0;
  }
  if (card.statementBalance <= 0) return true;
  return paidPence >= Math.round(pence(card.statementBalance) * 0.95);
}

/** True when `repayments` already contains a payment covering `targetDate`. */
function hasRepaymentNear(repayments: readonly MockTransaction[], targetDate: string, today: string): boolean {
  const target = epochDay(targetDate);
  if (target === undefined) return false;
  return repayments.some(tx => {
    const day = tx.date.slice(0, 10);
    if (day > today) return false;
    const d = epochDay(day);
    return d !== undefined && d >= target - REPAYMENT_WINDOW_BEFORE && d <= target + REPAYMENT_WINDOW_AFTER;
  });
}

/** Net settled spend on the card after `cutOff` (excluding repayments that pay the card). */
function spendSinceCutOff(
  cardTransactions: readonly MockTransaction[],
  repaymentIds: ReadonlySet<string>,
  ownMoney: ReadonlySet<string> | undefined,
  cutOff: string,
  today: string,
): number {
  let sum = 0;
  for (const tx of cardTransactions) {
    const day = tx.date.slice(0, 10);
    if (day <= cutOff || day > today || !Number.isFinite(tx.amount)) continue;
    if (repaymentIds.has(tx.id)) continue;
    if (tx.amount < 0 && ownMoney?.has(tx.id)) continue;
    // Fallback when transfer links are unavailable: skip repayment credits by description.
    if (!ownMoney && tx.amount < 0 && /\b(payment|thank you|direct debit|dd|faster payment)\b/i.test(`${tx.name} ${tx.merchant ?? ''}`)) continue;
    sum += pence(tx.amount);
  }
  return Math.max(0, sum) / 100;
}

export interface ProjectCardStatementsInput {
  card: BankAccount;
  today: string;
  from: string;
  to: string;
  /** All transactions (filtered to this card inside). */
  allPayments: readonly MockTransaction[];
  /** Repayments known to pay this card (outflow legs from current accounts). */
  repayments: readonly MockTransaction[];
  /** Transaction ids confirmed/auto-linked as transfers between own accounts. */
  ownMoney?: ReadonlySet<string>;
  /** Usual due day detected from repayment history when no `statementDueDate` is stored. */
  historicalDueDay?: number | null;
  /** True when a payment to this card has not yet reached the card's own balance. */
  isBehind?: boolean;
  bankHolidays?: Readonly<Record<string, string>>;
}

/**
 * Projects full-repayment dates and amounts for one open credit card across `[from, to]`
 * (on days `>= today`), plus a summary of its inferred/known cycle for the card's detail view.
 */
export function projectCardStatements({
  card,
  today,
  from,
  to,
  allPayments,
  repayments,
  ownMoney,
  historicalDueDay = null,
  isBehind = false,
  bankHolidays = {},
}: ProjectCardStatementsInput): { occurrences: CardStatementOccurrence[]; summary: CardStatementSummary } {
  const empty: { occurrences: CardStatementOccurrence[]; summary: CardStatementSummary } = {
    occurrences: [],
    summary: { statementDay: null, dueDay: null, typicalAmount: null, accruedSinceCutOff: null, next: null },
  };
  if (card.type !== 'credit' || card.closedOn) return empty;
  const todayEpoch = epochDay(today);
  const fromEpoch = epochDay(from);
  const toEpoch = epochDay(to);
  if (todayEpoch === undefined || fromEpoch === undefined || toEpoch === undefined || fromEpoch > toEpoch) return empty;

  const rawOwed = -card.balance;
  const owedNow = Math.max(0, rawOwed);
  const pendingNow = Math.max(0, card.pendingBalance ?? 0);
  const cardTxs = allPayments.filter(tx => accountOf(tx) === card.id);
  const repaymentIds = new Set(repayments.map(tx => tx.id));
  const latestPaymentId = [...repayments].sort((a, b) => b.date.localeCompare(a.date))[0]?.id ?? '';

  const knownDueDate = card.statementDueDate || null;
  const shiftedFromHistory = knownDueDate && historicalDueDay
    && knownDueDate === nextWorkingDay(clampedMonthDate(knownDueDate.slice(0, 7), historicalDueDay), bankHolidays);
  const dueDay = shiftedFromHistory
    ? historicalDueDay
    : knownDueDate ? Number(knownDueDate.slice(8, 10)) : historicalDueDay;
  if (!dueDay || dueDay < 1 || dueDay > 31) return empty;

  const knownPaid = knownDueDate ? isKnownStatementPaid(card, repayments, today) : true;
  const activeKnownStatement = Boolean(knownDueDate && !knownPaid);

  const statementDay = card.statementDate
    ? Number(card.statementDate.slice(8, 10))
    : inferStatementDay({
      owedNow: rawOwed,
      cardTransactions: cardTxs,
      repayments,
      statementBalance: activeKnownStatement ? card.statementBalance : null,
      statementDueDate: activeKnownStatement ? knownDueDate : null,
      today,
    });

  const typical = typicalStatementAmount(repayments, activeKnownStatement ? card.statementBalance : null);

  // Build upcoming due dates from today through `to` (always starting from `today` so index 0 is the next due).
  const dates: { date: string; isActiveKnown: boolean }[] = [];
  const startMonth = today.slice(0, 7);
  const endMonth = to.slice(0, 7);

  if (activeKnownStatement && knownDueDate! >= today) {
    dates.push({ date: knownDueDate!, isActiveKnown: true });
  }

  let cursor = activeKnownStatement && knownDueDate! >= today
    ? addMonths(knownDueDate!.slice(0, 7), 1)
    : startMonth;
  let guard = 0;
  while (cursor <= endMonth && guard < 36) {
    guard += 1;
    const raw = clampedMonthDate(cursor, dueDay);
    const shifted = nextWorkingDay(raw, bankHolidays);
    if (shifted >= today && shifted <= to && !dates.some(d => d.date === shifted) && !hasRepaymentNear(repayments, shifted, today)) {
      dates.push({ date: shifted, isActiveKnown: false });
    }
    cursor = addMonths(cursor, 1);
  }
  // If `activeKnownStatement` was beyond `to`, filter it out after indexing below.

  // Find the latest cut-off that already closed on or before `today` (for open-cycle accrued spend).
  const firstDue = dates[0]?.date ?? null;
  const closedCutOff = (() => {
    const inferred = statementDay && firstDue ? cutOffBeforeDue(firstDue, statementDay) : null;
    if (card.statementDate && card.statementDate <= today) {
      if (activeKnownStatement) return card.statementDate;
      if (firstDue) {
        const gap = (epochDay(firstDue) ?? 0) - (epochDay(card.statementDate) ?? 0);
        if (gap >= MIN_CYCLE_GAP && gap <= MAX_CYCLE_GAP && (!inferred || card.statementDate >= inferred)) {
          return card.statementDate;
        }
      }
    }
    return inferred && inferred <= today ? inferred : null;
  })();

  const settledSinceCutOff = closedCutOff && !isBehind ? spendSinceCutOff(cardTxs, repaymentIds, ownMoney, closedCutOff, today) : null;
  const accruedRaw = !isBehind
    ? (settledSinceCutOff !== null ? Math.round((settledSinceCutOff + pendingNow) * 100) / 100 : pendingNow > 0 ? pendingNow : null)
    : null;
  const accruedSinceCutOff = accruedRaw !== null && accruedRaw > 0 ? accruedRaw : null;

  let firstIsClosed = false;
  const allOccurrences: CardStatementOccurrence[] = dates.map(({ date, isActiveKnown }, index) => {
    if (isActiveKnown && card.statementBalance !== null && card.statementBalance !== undefined) {
      firstIsClosed = true;
      return {
        cardId: card.id,
        cardName: card.name,
        date,
        amount: card.statementBalance,
        basis: 'statement',
        paymentId: latestPaymentId,
      };
    }

    if (index === 0) {
      const daysUntil = (epochDay(date) ?? todayEpoch) - todayEpoch;
      const cut = statementDay ? cutOffBeforeDue(date, statementDay) : null;
      if (!isBehind && cut && cut <= today) {
        firstIsClosed = true;
        const reconstructed = Math.max(0, balanceOnCard(rawOwed, cardTxs, cut, today));
        return {
          cardId: card.id,
          cardName: card.name,
          date,
          amount: reconstructed,
          basis: 'reconstructed',
          paymentId: latestPaymentId,
        };
      }
      if (!isBehind && daysUntil <= TYPICAL_CYCLE_GAP) {
        return {
          cardId: card.id,
          cardName: card.name,
          date,
          amount: owedNow > 0 ? owedNow : null,
          basis: owedNow > 0 ? 'current' : 'unknown',
          paymentId: latestPaymentId,
        };
      }
      // Next payment is more than one statement cycle away (statement hasn't cut yet).
      const floor = !isBehind ? Math.max(Math.round((owedNow + pendingNow) * 100) / 100, accruedSinceCutOff ?? 0) : 0;
      const guess = typical !== null ? Math.max(floor, typical) : floor > 0 ? floor : null;
      return {
        cardId: card.id,
        cardName: card.name,
        date,
        amount: guess,
        basis: guess !== null ? 'estimated' : 'unknown',
        paymentId: latestPaymentId,
      };
    }

    // Future months (index >= 1): only floor `index === 1` with open-cycle accrued spend when `index === 0`
    // is already a closed statement (otherwise `index === 0` is itself the open cycle).
    if (index === 1 && firstIsClosed && accruedSinceCutOff !== null) {
      const guess = typical !== null ? Math.max(accruedSinceCutOff, typical) : accruedSinceCutOff;
      return {
        cardId: card.id,
        cardName: card.name,
        date,
        amount: guess,
        basis: 'estimated',
        paymentId: latestPaymentId,
      };
    }

    return {
      cardId: card.id,
      cardName: card.name,
      date,
      amount: typical,
      basis: typical !== null ? 'estimated' : 'unknown',
      paymentId: latestPaymentId,
    };
  });

  const inRange = allOccurrences.filter(o => o.date >= from && o.date <= to);
  return {
    occurrences: inRange,
    summary: {
      statementDay,
      dueDay,
      typicalAmount: typical,
      accruedSinceCutOff,
      next: allOccurrences[0] ?? null,
    },
  };
}
