/**
 * Copilot-style Spend Pacing & Safe-to-Spend engine.
 *
 * Supports toggling between Calendar Month and UK Payday-to-Payday cycles.
 * Builds a cumulative daily spending curve for the current cycle overlaid
 * against both the linear budget pace and the owner's own historical average
 * cumulative spend curve from previous cycles.
 */

import type { BalanceForecast } from './balance-forecast';
import { epochDay, isoOfEpochDay } from './dates';

export type SpendCycleMode = 'payday' | 'calendar';

export interface SpendPacingPoint {
  dayIndex: number;
  label: string;
  /** Actual cumulative spend up to this day (null for future days). */
  actual: number | null;
  /** Linear monthly budget target at this day (null when no budget is set). */
  budgetPace: number | null;
  /** Owner's historical average cumulative spend at this day of the cycle. */
  historicalPace: number | null;
}

export interface SpendPacingResult {
  cycleMode: SpendCycleMode;
  cycleStart: string;
  cycleEnd: string;
  totalDays: number;
  currentDayIndex: number;
  actualToDate: number;
  budgetPaceToDate: number | null;
  historicalPaceToDate: number | null;
  /** Negative means under pace (good), positive means over pace. */
  deltaVsHistorical: number | null;
  deltaVsBudget: number | null;
  series: SpendPacingPoint[];
}

export interface LiquidCashBreakdown {
  checkingCash: number;
  savingsCash: number;
  cashAndSavings: number;
  liveCreditCardDebt: number;
  /** Owed on overdrawn current and savings accounts. Apart from the card debt, which Safe to spend reads on its own. */
  overdrawn: number;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

const clampedDay = (year: number, month1: number, day: number): string => {
  const lastDay = new Date(Date.UTC(year, month1, 0)).getUTCDate();
  const d = Math.min(Math.max(1, day), lastDay);
  return `${year}-${String(month1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};

const cycleBounds = (
  today: string,
  cycleMode: SpendCycleMode,
  payDayOfMonth: number,
): { start: string; end: string } => {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7)); // 1..12

  if (cycleMode === 'calendar' || payDayOfMonth <= 1) {
    const start = `${year}-${String(month).padStart(2, '0')}-01`;
    const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const end = `${year}-${String(month).padStart(2, '0')}-${String(last).padStart(2, '0')}`;
    return { start, end };
  }

  // Payday cycle: if today >= payDay, started this month; else started last month.
  let startYear = year;
  let startMonth = month;
  if (today < clampedDay(year, month, payDayOfMonth)) {
    startMonth -= 1;
    if (startMonth < 1) {
      startMonth = 12;
      startYear -= 1;
    }
  }
  const start = clampedDay(startYear, startMonth, payDayOfMonth);
  let nextMonth = startMonth + 1;
  let nextYear = startYear;
  if (nextMonth > 12) {
    nextMonth = 1;
    nextYear += 1;
  }
  const nextStart = clampedDay(nextYear, nextMonth, payDayOfMonth);
  const endDay = (epochDay(nextStart) ?? 0) - 1;
  return { start, end: isoOfEpochDay(endDay) };
};

/**
 * Infers the owner's actual payday day-of-month from payslips first, then from
 * recurring salary deposits (inflows >= £800), falling back to an explicitly
 * configured pay day. Never invents a default when none is known.
 */
export function inferPaydayFromRecords(params: {
  payslips?: readonly { payDate: string }[];
  transactions?: readonly { date: string; amount: number; category?: string }[];
  fallbackPayDay?: number | null;
}): { dayOfMonth: number | null; source: 'payslips' | 'deposits' | 'settings' | 'none' } {
  const modalDay = (dates: readonly string[]): number | null => {
    if (dates.length < 2) return null;
    const counts = new Map<number, number>();
    for (const d of dates.slice(0, 6)) {
      const day = Number(d.slice(8, 10));
      if (Number.isInteger(day) && day >= 1 && day <= 31) {
        counts.set(day, (counts.get(day) ?? 0) + 1);
      }
    }
    let bestDay: number | null = null;
    let bestCount = 0;
    for (const [day, count] of counts) {
      if (count > bestCount) {
        bestCount = count;
        bestDay = day;
      }
    }
    return bestDay;
  };

  if (params.payslips && params.payslips.length >= 2) {
    const sorted = [...params.payslips]
      .map(p => p.payDate)
      .filter(Boolean)
      .sort((a, b) => b.localeCompare(a));
    const fromSlips = modalDay(sorted);
    if (fromSlips !== null) return { dayOfMonth: fromSlips, source: 'payslips' };
  }

  if (params.transactions && params.transactions.length > 0) {
    const salaryDates = params.transactions
      .filter(tx => tx.amount <= -800 && (!tx.category || /income|salary|pay/i.test(tx.category)))
      .map(tx => tx.date)
      .sort((a, b) => b.localeCompare(a));
    const fromDeposits = modalDay(salaryDates);
    if (fromDeposits !== null) return { dayOfMonth: fromDeposits, source: 'deposits' };
  }

  if (params.fallbackPayDay && params.fallbackPayDay >= 1 && params.fallbackPayDay <= 31) {
    return { dayOfMonth: params.fallbackPayDay, source: 'settings' };
  }

  return { dayOfMonth: null, source: 'none' };
}

/**
 * Computes Copilot-style cumulative spend pacing for the current cycle.
 */
export function computeSpendPacing(params: {
  transactions: readonly { date: string; amount: number }[];
  today: string;
  cycleMode: SpendCycleMode;
  payDayOfMonth?: number | null;
  monthlyBudget?: number | null;
  /** First day the bank records cover, when `transactions` has had rows taken out. */
  recordsStart?: string;
}): SpendPacingResult {
  const { transactions, today, cycleMode, payDayOfMonth, monthlyBudget, recordsStart } = params;
  const effectiveMode: SpendCycleMode = cycleMode === 'payday' && payDayOfMonth && payDayOfMonth >= 1 ? 'payday' : 'calendar';
  const { start, end } = cycleBounds(today, effectiveMode, payDayOfMonth ?? 1);
  const hasBudget = typeof monthlyBudget === 'number' && Number.isFinite(monthlyBudget) && monthlyBudget >= 0;
  const startDay = epochDay(start) ?? 0;
  const endDay = epochDay(end) ?? startDay;
  const todayDay = Math.min(endDay, Math.max(startDay, epochDay(today) ?? startDay));
  const totalDays = Math.max(1, endDay - startDay + 1);
  const currentDayIndex = todayDay - startDay + 1;

  // Daily spend in current cycle
  const currentDaily = new Array<number>(totalDays).fill(0);
  // The six real cycles before this one, newest first. Fixed 30-day blocks would
  // slide rent paid on the 1st to the end of a block and pull the usual pace down.
  const histStarts: number[] = [];
  while (histStarts.length < 6) {
    const before = isoOfEpochDay((histStarts.at(-1) ?? startDay) - 1);
    histStarts.push(epochDay(cycleBounds(before, effectiveMode, payDayOfMonth ?? 1).start)!);
  }
  const histDailyTotals = new Array<number>(totalDays).fill(0);
  const histActiveCycles = new Set<number>();

  // A cycle the records start part-way through is not a full one to compare with.
  // Three days' grace: a month whose first payment is on the 2nd is still a whole month.
  let ledgerStart = epochDay(recordsStart ?? '') ?? Infinity;
  for (const tx of transactions) ledgerStart = Math.min(ledgerStart, epochDay(tx.date) ?? Infinity);

  for (const tx of transactions) {
    if (tx.amount <= 0) continue;
    const d = epochDay(tx.date);
    if (d === undefined || d > todayDay) continue;
    if (d >= startDay && d <= todayDay) {
      currentDaily[d - startDay] += tx.amount;
    } else {
      const cycleStart = histStarts.find(s => d >= s);
      if (cycleStart === undefined || cycleStart < ledgerStart - 3) continue;
      histDailyTotals[Math.min(totalDays - 1, d - cycleStart)] += tx.amount;
      histActiveCycles.add(cycleStart);
    }
  }

  const histCount = histActiveCycles.size;
  const series: SpendPacingPoint[] = [];
  let runningActual = 0;
  let runningHist = 0;

  for (let i = 0; i < totalDays; i += 1) {
    const dayNumber = i + 1;
    const iso = isoOfEpochDay(startDay + i);
    const label = `${Number(iso.slice(8, 10))}`;
    if (dayNumber <= currentDayIndex) {
      runningActual += currentDaily[i]!;
    }
    if (histCount > 0) {
      runningHist += histDailyTotals[i]! / histCount;
    }
    const budgetPace = hasBudget ? round2(((monthlyBudget as number) / totalDays) * dayNumber) : null;
    series.push({
      dayIndex: dayNumber,
      label,
      actual: dayNumber <= currentDayIndex ? round2(runningActual) : null,
      budgetPace,
      historicalPace: histCount > 0 ? round2(runningHist) : null,
    });
  }

  const todayPoint = series[currentDayIndex - 1]!;
  const actualToDate = todayPoint.actual ?? 0;
  const budgetPaceToDate = todayPoint.budgetPace;
  const historicalPaceToDate = todayPoint.historicalPace;

  return {
    cycleMode: effectiveMode,
    cycleStart: start,
    cycleEnd: end,
    totalDays,
    currentDayIndex,
    actualToDate,
    budgetPaceToDate,
    historicalPaceToDate,
    deltaVsHistorical: historicalPaceToDate !== null ? round2(actualToDate - historicalPaceToDate) : null,
    deltaVsBudget: budgetPaceToDate !== null ? round2(actualToDate - budgetPaceToDate) : null,
    series,
  };
}

/**
 * The biggest single payment between two dates, inclusive: usually the reason
 * the spending curve jumps. The earliest wins a tie; null when nothing was spent.
 */
export function largestPayment<T extends { date: string; amount: number; partOf?: string }>(
  transactions: readonly T[],
  from: string,
  to: string,
): T | null {
  // The parts of a split payment are one payment again here.
  const pence = new Map<string, number>();
  for (const tx of transactions) if (tx.partOf) pence.set(tx.partOf, (pence.get(tx.partOf) ?? 0) + Math.round(tx.amount * 100));
  let largest: T | null = null;
  for (const row of transactions) {
    if (!(row.amount > 0) || row.date < from || row.date > to) continue;
    const tx = row.partOf ? { ...row, amount: pence.get(row.partOf)! / 100 } : row;
    if (!largest || tx.amount > largest.amount || (tx.amount === largest.amount && tx.date < largest.date)) largest = tx;
  }
  return largest;
}

/**
 * Single source of truth for active liquid balances (checking, savings, live
 * credit card debt and overdrafts). Closed accounts are always excluded. An overdrawn account holds no cash and is owed instead.
 */
export function computeLiquidCash(
  accounts: readonly { type: string; balance: number; closedOn?: string | null }[],
): LiquidCashBreakdown {
  const active = accounts.filter(a => !a.closedOn);
  const checkingCash = round2(
    active
      .filter(a => a.type === 'checking')
      .reduce((sum, a) => sum + Math.max(0, a.balance), 0),
  );
  const savingsCash = round2(
    active
      .filter(a => a.type === 'savings')
      .reduce((sum, a) => sum + Math.max(0, a.balance), 0),
  );
  const cashAndSavings = round2(checkingCash + savingsCash);
  const liveCreditCardDebt = round2(
    active
      .filter(a => a.type === 'credit')
      .reduce((sum, a) => sum + Math.max(0, -a.balance), 0),
  );
  const overdrawn = round2(
    active
      .filter(a => a.type === 'checking' || a.type === 'savings')
      .reduce((sum, a) => sum + Math.max(0, -a.balance), 0),
  );
  return {
    checkingCash,
    savingsCash,
    cashAndSavings,
    liveCreditCardDebt,
    overdrawn,
  };
}

export interface SafeToSpendUntilPayday {
  /** startBalance - billsBeforePayday - cardDebtCounted, exactly; may be negative. */
  safeToSpend: number;
  startBalance: number;
  billsBeforePayday: number;
  /** Total owed on open credit cards. */
  liveCreditCardDebt: number;
  /** Card debt already inside billsBeforePayday: per card, min(owed, in-window bills that pay it). */
  cardDebtInBills: number;
  /** Card debt subtracted on top of the bills: per card, max(0, owed - repaid in window). */
  cardDebtCounted: number;
  nextPayday: string | null;
  /** The payday (exclusive), or the last day of the month (inclusive) when none is known. */
  until: string;
  overdueCount: number;
  overdueTotal: number;
  unplacedCount: number;
  /** Bills left out of the cash forecast (not paid from a current account) dated inside the window. */
  excludedCount: number;
  /** Safe to spend shared over the days until `until`, rounded down; null when there is nothing to share. */
  perDay: number | null;
}

/**
 * Safe to spend until the next payday: the current accounts' balance now, less
 * the bills the forecast places before pay lands, less card balances owed.
 * Null when the forecast is unavailable: no figure is better than a guessed one.
 */
export function safeToSpendUntilPayday(params: {
  forecast: BalanceForecast;
  accounts: readonly { id?: string; type: string; balance: number; closedOn?: string | null }[];
  today: string;
}): SafeToSpendUntilPayday | null {
  const { forecast, accounts, today } = params;
  if (forecast.available !== true) return null;
  const { liveCreditCardDebt } = computeLiquidCash(accounts);
  const nextPayday = forecast.events.find(e => e.kind === 'pay' && e.date >= today)?.date ?? null;
  const [y, m] = today.split('-').map(Number);
  const monthEnd = isoOfEpochDay(Math.floor(Date.UTC(y, m, 0) / 86_400_000));
  const until = nextPayday ?? monthEnd;
  const inWindow = (d: string): boolean => d >= today && (nextPayday ? d < until : d <= until);

  const billsBeforePayday = round2(forecast.events.filter(e => e.kind === 'bill' && inWindow(e.date)).reduce((s, e) => s + e.amount, 0));
  let inBillsP = 0;
  let countedP = 0;
  for (const c of accounts) {
    if (c.type !== 'credit' || c.closedOn) continue;
    const owedP = Math.max(0, Math.round(-c.balance * 100));
    const repaidP = c.id === undefined ? 0 : forecast.events
      .filter(e => e.kind === 'bill' && inWindow(e.date) && e.paysAccountId === c.id)
      .reduce((s, e) => s + Math.round(e.amount * 100), 0);
    inBillsP += Math.min(owedP, repaidP);
    countedP += Math.max(0, owedP - repaidP);
  }
  const cardDebtCounted = countedP / 100;
  const safeToSpend = round2(forecast.startBalance - billsBeforePayday - cardDebtCounted);
  // Payday itself is not a day to get through; the last day of the month is.
  const daysLeft = epochDay(until)! - epochDay(today)! + (nextPayday ? 0 : 1);
  return {
    safeToSpend,
    perDay: safeToSpend > 0 && daysLeft > 0 ? Math.floor(Math.round(safeToSpend * 100) / daysLeft) / 100 : null,
    startBalance: forecast.startBalance,
    billsBeforePayday,
    liveCreditCardDebt,
    cardDebtInBills: inBillsP / 100,
    cardDebtCounted,
    nextPayday,
    until,
    overdueCount: forecast.overdue.length,
    overdueTotal: round2(forecast.overdue.reduce((s, o) => s + o.amount, 0)),
    unplacedCount: forecast.unplaced.length,
    excludedCount: forecast.excluded.filter(o => inWindow(o.date)).length,
  };
}
