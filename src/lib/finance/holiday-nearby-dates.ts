/**
 * Suggests nearby dates that make a booked or planned holiday a better deal.
 *
 * Pure; see docs/finance/PLAN.md 7.I.
 */

import { calendarParts, isoOfEpochDay } from './dates';
import { resolveBankHolidaysForYear, type UkHolidayRegion } from './holiday-bank';
import { utcMidnight, type UserHoliday } from './holiday-core';

export interface NearbyDateSuggestionOptions {
  startDate: string;
  endDate: string;
  region?: UkHolidayRegion;
  /** Optional explicit/fetched bank holiday dates. */
  bankHolidays?: string[];
  /** Existing holidays (sick days and non-overlapping bookings are avoided). */
  existingHolidays?: readonly UserHoliday[];
  /** Maximum calendar days to shift the start date earlier or later (default: 7). */
  maxShiftDays?: number;
}

export interface NearbyDateSuggestion {
  /** First working day to book (`YYYY-MM-DD`). */
  startDate: string;
  /** Last working day to book (`YYYY-MM-DD`). */
  endDate: string;
  /** First calendar day off including attached weekends/bank holidays. */
  breakStartDate: string;
  /** Last calendar day off including attached weekends/bank holidays. */
  breakEndDate: string;
  leaveDays: number;
  totalDaysOff: number;
  efficiency: number;
  /** Calendar day shift relative to the original first working day (negative = earlier, positive = later). */
  shiftDays: number;
  /** Human-readable explanation of why these nearby dates are a better deal. */
  reason: string;
}

/**
 * Checks whether shifting a planned or booked holiday by up to `maxShiftDays` (default ±7 days)
 * yields a meaningfully better deal (more days off for the same leave, fewer leave days for
 * nearly the same break, or +1 day bridging into ≥3 extra days off).
 */
export function suggestBetterNearbyDates(
  options: NearbyDateSuggestionOptions,
): NearbyDateSuggestion | null {
  const startParts = calendarParts(options.startDate);
  const endParts = calendarParts(options.endDate);
  if (!startParts || !endParts || endParts.epoch < startParts.epoch) return null;
  const maxShiftDays = Math.max(1, Math.min(14, Math.floor(options.maxShiftDays ?? 7)));
  const region = options.region ?? 'england-and-wales';

  const bhSet = new Set<string>();
  for (const y of new Set([startParts.year - 1, startParts.year, endParts.year, endParts.year + 1])) {
    for (const d of resolveBankHolidaysForYear(y, region, options.bankHolidays).dates) bhSet.add(d);
  }
  const isWeekendOrBh = (iso: string): boolean => {
    const wd = utcMidnight(iso).getUTCDay();
    return wd === 0 || wd === 6 || bhSet.has(iso);
  };

  // Current working days inside [startDate, endDate]
  const curWorkEpochs: number[] = [];
  for (let ep = startParts.epoch; ep <= endParts.epoch; ep++) {
    if (!isWeekendOrBh(isoOfEpochDay(ep))) curWorkEpochs.push(ep);
  }
  const curLeave = curWorkEpochs.length;
  if (curLeave === 0 || curLeave > 30) return null;

  const firstWorkEpoch = curWorkEpochs[0];
  const lastWorkEpoch = curWorkEpochs[curWorkEpochs.length - 1];

  const expandBreak = (firstEp: number, lastEp: number): { startEp: number; endEp: number } => {
    let s = firstEp;
    while (isWeekendOrBh(isoOfEpochDay(s - 1))) s--;
    let e = lastEp;
    while (isWeekendOrBh(isoOfEpochDay(e + 1))) e++;
    return { startEp: s, endEp: e };
  };

  const curBreak = expandBreak(firstWorkEpoch, lastWorkEpoch);
  const curDaysOff = curBreak.endEp - curBreak.startEp + 1;
  const curEff = curDaysOff / curLeave;

  // Avoid sick days always, and avoid other booked holidays that don't overlap this trip
  const blockedEpochs = new Set<number>();
  for (const hol of options.existingHolidays ?? []) {
    const hs = calendarParts(hol.startDate);
    const he = calendarParts(hol.endDate);
    if (!hs || !he || he.epoch < hs.epoch) continue;
    const overlapsSelf = hol.type !== 'sick' && hs.epoch <= endParts.epoch && he.epoch >= startParts.epoch;
    if (overlapsSelf) continue;
    for (let ep = hs.epoch; ep <= he.epoch; ep++) {
      if (!isWeekendOrBh(isoOfEpochDay(ep))) blockedEpochs.add(ep);
    }
  }

  const targetCounts = [curLeave, ...(curLeave >= 3 ? [curLeave - 1] : []), curLeave + 1];
  let best: (NearbyDateSuggestion & { score: number }) | null = null;

  const scanMin = curBreak.startEp - maxShiftDays;
  const scanMax = firstWorkEpoch + maxShiftDays;

  for (const targetLeave of targetCounts) {
    for (let candStart = scanMin; candStart <= scanMax; candStart++) {
      if (candStart === firstWorkEpoch && targetLeave === curLeave) continue;
      // Candidate must begin on a working day
      if (isWeekendOrBh(isoOfEpochDay(candStart))) continue;

      const workEps: number[] = [];
      let blocked = false;
      for (let ep = candStart; workEps.length < targetLeave && ep <= candStart + targetLeave * 3 + 10; ep++) {
        if (isWeekendOrBh(isoOfEpochDay(ep))) continue;
        if (blockedEpochs.has(ep)) {
          blocked = true;
          break;
        }
        workEps.push(ep);
      }
      if (blocked || workEps.length !== targetLeave) continue;

      const candFirst = workEps[0];
      const candLast = workEps[workEps.length - 1];
      const candBreak = expandBreak(candFirst, candLast);
      const breakShift = candBreak.startEp - curBreak.startEp;
      if (Math.abs(breakShift) > maxShiftDays) continue;
      const candDaysOff = candBreak.endEp - candBreak.startEp + 1;
      const candEff = candDaysOff / targetLeave;

      // Must meaningfully improve on the current choice
      const sameLeaveBetter =
        targetLeave === curLeave &&
        (candDaysOff >= curDaysOff + 2 || (candDaysOff >= curDaysOff + 1 && candEff >= curEff + 0.15));
      const fewerLeaveBetter =
        targetLeave === curLeave - 1 &&
        candDaysOff >= curDaysOff - 1 &&
        candEff >= curEff + 0.1;
      const oneMoreBigJump =
        targetLeave === curLeave + 1 &&
        candDaysOff - curDaysOff >= 3 &&
        candEff >= curEff + 0.1;

      if (!sameLeaveBetter && !fewerLeaveBetter && !oneMoreBigJump) continue;

      const score =
        (fewerLeaveBetter ? 260 : 0) +
        (candDaysOff - curDaysOff) * 45 +
        (candEff - curEff) * 160 -
        Math.abs(breakShift) * 6;

      if (!best || score > best.score) {
        const shiftText =
          breakShift === 0
            ? 'Adjust dates'
            : breakShift < 0
              ? `Shift ${Math.abs(breakShift)} ${Math.abs(breakShift) === 1 ? 'day' : 'days'} earlier`
              : `Shift ${breakShift} ${breakShift === 1 ? 'day' : 'days'} later`;
        const effStr = `${(Math.round(candEff * 10) / 10).toFixed(1)}×`;
        const benefit = fewerLeaveBetter
          ? `saves 1 day of leave (${candDaysOff} days off, ${effStr})`
          : sameLeaveBetter
            ? `+${candDaysOff - curDaysOff} extra days off for the same leave (${effStr})`
            : `+1 leave day adds +${candDaysOff - curDaysOff} days off (${effStr})`;

        best = {
          startDate: isoOfEpochDay(candFirst),
          endDate: isoOfEpochDay(candLast),
          breakStartDate: isoOfEpochDay(candBreak.startEp),
          breakEndDate: isoOfEpochDay(candBreak.endEp),
          leaveDays: targetLeave,
          totalDaysOff: candDaysOff,
          efficiency: Math.round(candEff * 100) / 100,
          shiftDays: breakShift,
          reason: `${shiftText}: ${benefit}`,
          score,
        };
      }
    }
  }

  if (!best) return null;
  const { score: _score, ...suggestion } = best;
  return suggestion;
}
