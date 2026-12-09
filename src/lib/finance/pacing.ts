/**
 * Copilot-style Spend Pacing & Safe-to-Spend engine.
 *
 * Supports toggling between Calendar Month and UK Payday-to-Payday cycles.
 * Builds a cumulative daily spending curve for the current cycle overlaid
 * against both the linear budget pace and the owner's own historical average
 * cumulative spend curve from previous cycles.
 */

import { epochDay, isoOfEpochDay } from './dates';

export type SpendCycleMode = 'payday' | 'calendar';

export interface SpendPacingPoint {
  dayIndex: number;
  label: string;
  /** Actual cumulative spend up to this day (null for future days). */
  actual: number | null;
  /** Linear monthly budget target at this day. */
  budgetPace: number;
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
  budgetPaceToDate: number;
  historicalPaceToDate: number | null;
  /** Negative means under pace (good), positive means over pace. */
  deltaVsHistorical: number | null;
  deltaVsBudget: number;
  series: SpendPacingPoint[];
}

export interface SafeToSpendBreakdown {
  checkingCash: number;
  unpaidBills: number;
  liveCreditCardDebt: number;
  safeToSpend: number;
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
  const day = Number(today.slice(8, 10));

  if (cycleMode === 'calendar' || payDayOfMonth <= 1) {
    const start = `${year}-${String(month).padStart(2, '0')}-01`;
    const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const end = `${year}-${String(month).padStart(2, '0')}-${String(last).padStart(2, '0')}`;
    return { start, end };
  }

  // Payday cycle: if today >= payDay, started this month; else started last month.
  let startYear = year;
  let startMonth = month;
  if (day < payDayOfMonth) {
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
 * Computes Copilot-style cumulative spend pacing for the current cycle.
 */
export function computeSpendPacing(params: {
  transactions: readonly { date: string; amount: number }[];
  today: string;
  cycleMode: SpendCycleMode;
  payDayOfMonth?: number;
  monthlyBudget: number;
}): SpendPacingResult {
  const { transactions, today, cycleMode, payDayOfMonth = 25, monthlyBudget } = params;
  const { start, end } = cycleBounds(today, cycleMode, payDayOfMonth);
  const startDay = epochDay(start) ?? 0;
  const endDay = epochDay(end) ?? startDay;
  const todayDay = Math.min(endDay, Math.max(startDay, epochDay(today) ?? startDay));
  const totalDays = Math.max(1, endDay - startDay + 1);
  const currentDayIndex = todayDay - startDay + 1;

  // Daily spend in current cycle
  const currentDaily = new Array<number>(totalDays).fill(0);
  // Historical cycles (previous 6 cycles of equal length walking back from startDay)
  const histCycles = 6;
  const histStartDay = startDay - histCycles * 30;
  const histDailyTotals = new Array<number>(totalDays).fill(0);
  const histActiveBuckets = new Set<number>();

  for (const tx of transactions) {
    if (tx.amount <= 0) continue;
    const d = epochDay(tx.date);
    if (d === undefined || d > todayDay) continue;
    if (d >= startDay && d <= todayDay) {
      currentDaily[d - startDay] += tx.amount;
    } else if (d >= histStartDay && d < startDay) {
      const daysBack = startDay - d;
      const bucket = Math.floor((daysBack - 1) / 30);
      const offsetInCycle = 30 - ((daysBack - 1) % 30) - 1;
      const clampedIdx = Math.min(totalDays - 1, Math.max(0, offsetInCycle));
      histDailyTotals[clampedIdx] += tx.amount;
      histActiveBuckets.add(bucket);
    }
  }

  const histCount = histActiveBuckets.size;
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
    const budgetPace = round2((monthlyBudget / totalDays) * dayNumber);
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
    cycleMode,
    cycleStart: start,
    cycleEnd: end,
    totalDays,
    currentDayIndex,
    actualToDate,
    budgetPaceToDate,
    historicalPaceToDate,
    deltaVsHistorical: historicalPaceToDate !== null ? round2(actualToDate - historicalPaceToDate) : null,
    deltaVsBudget: round2(actualToDate - budgetPaceToDate),
    series,
  };
}

/**
 * True disposable cash: Checking cash minus unpaid bills and live credit card
 * balances so you never accidentally spend money already owed on cards.
 */
export function computeSafeToSpend(params: {
  accounts: readonly { type: string; balance: number; closedOn?: string | null }[];
  unpaidBillsAmount: number;
}): SafeToSpendBreakdown {
  const active = params.accounts.filter(a => !a.closedOn);
  const checkingCash = round2(
    active
      .filter(a => a.type === 'checking')
      .reduce((sum, a) => sum + Math.max(0, a.balance), 0),
  );
  const liveCreditCardDebt = round2(
    active
      .filter(a => a.type === 'credit')
      .reduce((sum, a) => sum + Math.max(0, -a.balance), 0),
  );
  const unpaidBills = round2(Math.max(0, params.unpaidBillsAmount));
  return {
    checkingCash,
    unpaidBills,
    liveCreditCardDebt,
    safeToSpend: round2(checkingCash - unpaidBills - liveCreditCardDebt),
  };
}
