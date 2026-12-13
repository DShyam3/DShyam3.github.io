import {
  OPTIMAL_BREAK_STYLES,
  OPTIMAL_BREAK_STYLE_LABELS,
  OPTIMAL_LEAVE_BIASES,
  OPTIMAL_LEAVE_BIAS_LABELS,
  type OptimalBreakStyle,
  type OptimalLeaveBias,
  type PlanOptimalHolidaysOptions,
} from '@/lib/finance/holiday-planner';

/** How the leave plan is shaped, beyond best value or most days. Kept per leave year, in this browser. */
export interface PlanPrefs {
  bias: OptimalLeaveBias;
  breakStyle: OptimalBreakStyle;
  /** Leave days the plan leaves unbooked, 0 to 30. */
  reserveDays: number;
  extendBookedHolidays: boolean;
  /** 1 to 12; a month is never in both lists. */
  preferredMonths: number[];
  avoidMonths: number[];
  minBreakDays: number | null;
  maxBreakDays: number | null;
}

export const DEFAULT_PLAN_PREFS: PlanPrefs = {
  bias: 'balanced',
  breakStyle: 'balanced',
  reserveDays: 0,
  extendBookedHolidays: true,
  preferredMonths: [],
  avoidMonths: [],
  minBreakDays: null,
  maxBreakDays: null,
};

export const MAX_RESERVE_DAYS = 30;
export const MIN_BREAK_OPTIONS = [4, 7, 9] as const;
export const MAX_BREAK_OPTIONS = [5, 9, 12] as const;

/** The old Tax & Pay page's key, so preferences saved there carry over. */
export const planPrefsKey = (year: number) => `finance:holiday-maximiser-prefs:${year}`;

const isMonth = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 12;
const positiveWhole = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : null;

/** Whatever was stored, as valid preferences: anything unreadable falls back to the default. */
export function parsePlanPrefs(raw: unknown): PlanPrefs {
  if (!raw || typeof raw !== 'object') return DEFAULT_PLAN_PREFS;
  const o = raw as Record<string, unknown>;
  const preferredMonths = Array.isArray(o.preferredMonths) ? [...new Set(o.preferredMonths.filter(isMonth))] : [];
  const minBreakDays = positiveWhole(o.minBreakDays);
  const maxBreakDays = positiveWhole(o.maxBreakDays);
  return {
    bias: OPTIMAL_LEAVE_BIASES.includes(o.bias as OptimalLeaveBias) ? (o.bias as OptimalLeaveBias) : 'balanced',
    breakStyle: OPTIMAL_BREAK_STYLES.includes(o.breakStyle as OptimalBreakStyle) ? (o.breakStyle as OptimalBreakStyle) : 'balanced',
    reserveDays: typeof o.reserveDays === 'number' && Number.isFinite(o.reserveDays)
      ? Math.max(0, Math.min(MAX_RESERVE_DAYS, Math.floor(o.reserveDays)))
      : 0,
    extendBookedHolidays: typeof o.extendBookedHolidays === 'boolean' ? o.extendBookedHolidays : true,
    preferredMonths,
    avoidMonths: Array.isArray(o.avoidMonths)
      ? [...new Set(o.avoidMonths.filter(m => isMonth(m) && !preferredMonths.includes(m)))]
      : [],
    minBreakDays,
    // A stored shortest above the longest would leave no break to suggest.
    maxBreakDays: maxBreakDays !== null && minBreakDays !== null && maxBreakDays < minBreakDays ? null : maxBreakDays,
  };
}

/** Neither, then preferred, then avoided, then neither again. */
export function cycleMonth(p: PlanPrefs, month: number): PlanPrefs {
  if (p.preferredMonths.includes(month)) {
    return { ...p, preferredMonths: p.preferredMonths.filter(m => m !== month), avoidMonths: [...p.avoidMonths, month] };
  }
  if (p.avoidMonths.includes(month)) return { ...p, avoidMonths: p.avoidMonths.filter(m => m !== month) };
  return { ...p, preferredMonths: [...p.preferredMonths, month] };
}

/** Sets one break bound, clearing the other where the shortest would exceed the longest. */
export function withBreakBounds(p: PlanPrefs, change: { min: number | null } | { max: number | null }): PlanPrefs {
  if ('min' in change) {
    const min = change.min;
    return { ...p, minBreakDays: min, maxBreakDays: min !== null && p.maxBreakDays !== null && p.maxBreakDays < min ? null : p.maxBreakDays };
  }
  const max = change.max;
  return { ...p, maxBreakDays: max, minBreakDays: max !== null && p.minBreakDays !== null && p.minBreakDays > max ? null : p.minBreakDays };
}

export const isDefaultPlanPrefs = (p: PlanPrefs): boolean =>
  p.bias === 'balanced' && p.breakStyle === 'balanced' && p.reserveDays === 0 && p.extendBookedHolidays
  && p.preferredMonths.length === 0 && p.avoidMonths.length === 0 && p.minBreakDays === null && p.maxBreakDays === null;

/** What the planner takes from the preferences. */
export const plannerPrefs = (p: PlanPrefs): Pick<PlanOptimalHolidaysOptions,
  'bias' | 'breakStyle' | 'reserveDays' | 'extendBookedHolidays' | 'preferredMonths' | 'avoidMonths' | 'minBreakDays' | 'maxBreakDays'> => ({
  bias: p.bias,
  breakStyle: p.breakStyle,
  reserveDays: p.reserveDays,
  extendBookedHolidays: p.extendBookedHolidays,
  preferredMonths: p.preferredMonths,
  avoidMonths: p.avoidMonths,
  minBreakDays: p.minBreakDays ?? undefined,
  maxBreakDays: p.maxBreakDays ?? undefined,
});

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const shortMonth = (m: number) => SHORT_MONTHS[m - 1];
const months = (list: number[]) => [...list].sort((a, b) => a - b).map(shortMonth).join(', ');

/** One line naming every preference that is not the default; empty when none is set. */
export function planPrefsSummary(p: PlanPrefs): string {
  const parts = [
    p.bias !== 'balanced' && OPTIMAL_LEAVE_BIAS_LABELS[p.bias].shortLabel,
    p.breakStyle !== 'balanced' && OPTIMAL_BREAK_STYLE_LABELS[p.breakStyle].shortLabel,
    p.minBreakDays !== null && p.maxBreakDays !== null
      ? `${p.minBreakDays}–${p.maxBreakDays} days off a break`
      : p.minBreakDays !== null ? `${p.minBreakDays}+ days off a break`
        : p.maxBreakDays !== null && `up to ${p.maxBreakDays} days off a break`,
    p.preferredMonths.length > 0 && `prefers ${months(p.preferredMonths)}`,
    p.avoidMonths.length > 0 && `avoids ${months(p.avoidMonths)}`,
    p.reserveDays > 0 && `${p.reserveDays} day${p.reserveDays === 1 ? '' : 's'} kept back`,
    !p.extendBookedHolidays && 'booked leave left as it is',
  ];
  return parts.filter((s): s is string => typeof s === 'string').join(' · ');
}
