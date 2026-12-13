/**
 * Net worth milestones: the months worth remarking on in a net worth history.
 *
 * Derived only from the series passed in -- no month is interpolated, and a
 * gap in the series is not filled; "previous month" means the previous point.
 * Points whose month is not a strict YYYY-MM or whose netWorth is not finite
 * are ignored. Two points in one month are not merged: the later in sort
 * order stands as that month's neighbour, which a well-formed series never
 * has.
 *
 * Kinds, in the order they sort within a month:
 *  - crossed_zero: net worth >= 0 where the previous point was < 0.
 *  - new_level: the first month a `step` boundary above every earlier level
 *    is reached. Level is the boundary (floor division, so it works below
 *    zero). A dip and recovery to a level already reached emits nothing.
 *    Level 0 is never emitted: crossing into it is crossed_zero.
 *  - largest_rise: the single biggest month-on-month increase (> 0); earliest
 *    on a tie; at most one.
 *
 * Money is rounded to pence on the one subtraction made (the rise).
 */

import type { NetWorthHistoryPoint } from './net-worth-history';

export type NetWorthMilestoneKind = 'crossed_zero' | 'new_level' | 'largest_rise';

export interface NetWorthMilestone {
  /** YYYY-MM. */
  month: string;
  kind: NetWorthMilestoneKind;
  /** crossed_zero: 0. new_level: the boundary. largest_rise: the increase. */
  level: number;
  netWorth: number;
}

const KIND_ORDER: Record<NetWorthMilestoneKind, number> = { crossed_zero: 0, new_level: 1, largest_rise: 2 };
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const round2 = (n: number): number => Math.round(n * 100) / 100;

export function netWorthMilestones(
  series: readonly NetWorthHistoryPoint[],
  step = 10_000,
): NetWorthMilestone[] {
  const points = series
    .filter(p => MONTH_RE.test(p.month) && Number.isFinite(p.netWorth))
    .slice()
    .sort((a, b) => a.month.localeCompare(b.month));
  if (points.length < 2 || !(step > 0)) return [];

  const out: NetWorthMilestone[] = [];
  let best = Math.floor(points[0].netWorth / step) * step;
  let bestRise = 0;
  let bestRisePoint: NetWorthHistoryPoint | undefined;

  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const cur = points[i];
    if (prev.netWorth < 0 && cur.netWorth >= 0) {
      out.push({ month: cur.month, kind: 'crossed_zero', level: 0, netWorth: cur.netWorth });
    }
    const level = Math.floor(cur.netWorth / step) * step;
    if (level > best) {
      // Level 0 is already said by crossed_zero.
      if (level !== 0) out.push({ month: cur.month, kind: 'new_level', level, netWorth: cur.netWorth });
      best = level;
    }
    const rise = round2(cur.netWorth - prev.netWorth);
    if (rise > bestRise) {
      bestRise = rise;
      bestRisePoint = cur;
    }
  }
  if (bestRisePoint) {
    out.push({ month: bestRisePoint.month, kind: 'largest_rise', level: bestRise, netWorth: bestRisePoint.netWorth });
  }

  return out.sort((a, b) => a.month.localeCompare(b.month) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
}

/** A milestone in words; `money` is the app's pound formatter, which keeps a minus sign. */
export const describeMilestone = (m: NetWorthMilestone, money: (pounds: number) => string): string =>
  m.kind === 'new_level' ? `Reached ${money(m.level)}`
    : m.kind === 'crossed_zero' ? 'Net worth went above zero'
      : `Largest monthly rise, +${money(m.level)}`;
