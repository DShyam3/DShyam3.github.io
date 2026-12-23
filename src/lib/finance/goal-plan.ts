/**
 * When each savings goal is reached, and what its money does afterwards. The one sum behind any date a goal is
 * given. Pure, and no clock: months are counted from this one, so 1 is next month's money.
 *
 * A finished goal's money passes to the goals still open, in proportion to what each already gets. That is an
 * assumption, and a page showing these dates has to say so. A goal with nothing going in never gets any.
 */

import { categoryName } from './budget-carry';
import { epochDay, isoOfEpochDay } from './dates';

export interface PlannedGoal {
  id: string;
  targetAmount: number;
  currentAmount: number;
  monthlyContribution?: number;
  status?: 'active' | 'archived';
}

export type NamedGoal = PlannedGoal & { name: string };

/** Pounds a month, by goal. */
export type GoalParts = ReadonlyMap<string, number>;

/** Something bought with what is put away, so the goals wait until it is paid for. */
export interface PlannedSpend {
  amount: number;
  /** Months from now. 0 is this month, paid for from next month's money. */
  month: number;
}

const pence = (pounds: number): number => (Number.isFinite(pounds) ? Math.round(pounds * 100) : 0);
const leftOf = (goal: PlannedGoal): number => Math.max(0, pence(goal.targetAmount) - pence(goal.currentAmount));

/** Neither archived nor full. */
export const isSaving = (goal: PlannedGoal): boolean => goal.status !== 'archived' && leftOf(goal) > 0;

/** The names of the goals that get money each month. A savings line of the same name is that goal's amount, so it does not count again. */
export const heldByGoals = (goals: readonly NamedGoal[]): ReadonlySet<string> =>
  new Set(goals.filter(goal => isSaving(goal) && pence(goal.monthlyContribution ?? 0) > 0).map(goal => categoryName(goal.name)));

/** What each open goal gets a month, as saved. */
export const savedParts = (goals: readonly PlannedGoal[]): Map<string, number> =>
  new Map(goals.filter(isSaving).map(goal => [goal.id, Math.max(0, pence(goal.monthlyContribution ?? 0)) / 100]));

export const partsTotal = (parts: GoalParts): number => [...parts.values()].reduce((sum, part) => sum + pence(part), 0) / 100;

/** `total` units shared by weight, the odd ones to the largest remainders. Equal shares when no weight is above nought. */
function split(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  const by = sum > 0 ? weights : weights.map(() => 1);
  const all = sum > 0 ? sum : weights.length;
  const shares = by.map(weight => Math.floor((total * weight) / all));
  let odd = total - shares.reduce((a, b) => a + b, 0);
  const next = by.map((weight, i) => ({ i, rest: ((total * weight) / all) % 1 })).sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (const { i } of next) if (odd > 0) { shares[i]! += 1; odd -= 1; }
  return shares;
}

/** A new monthly total, shared as the parts are now. Whole pounds when the total is, and the same parts back when it has not changed. */
export function shareOut(parts: GoalParts, total: number): Map<string, number> {
  const to = Math.max(0, pence(total));
  const now = [...parts.values()].map(pence);
  if (to === now.reduce((a, b) => a + b, 0)) return new Map(parts);
  const unit = to % 100 === 0 ? 100 : 1;
  const shares = split(to / unit, now);
  return new Map([...parts.keys()].map((id, i) => [id, (shares[i]! * unit) / 100]));
}

export interface GoalPlan {
  /** Months from now until each open goal is reached, or null when it is not within the months asked for. */
  doneIn: ReadonlyMap<string, number | null>;
  /** The month the last goal with money going in is reached. Null when one of them is not, or none has any. */
  allDoneIn: number | null;
  /** Pounds left for no goal, month by month from next month. */
  over: readonly number[];
}

/** Runs the parts forward, a month at a time. */
export function planGoals(goals: readonly PlannedGoal[], parts: GoalParts, months: number, spend: PlannedSpend | null = null): GoalPlan {
  const rows = goals.filter(isSaving).map(goal => ({ id: goal.id, left: leftOf(goal), part: Math.max(0, pence(parts.get(goal.id) ?? 0)) }));
  const total = rows.reduce((sum, row) => sum + row.part, 0);
  const doneIn = new Map<string, number | null>(rows.map(row => [row.id, null]));
  const over: number[] = [];
  let owed = Math.max(0, pence(spend?.amount ?? 0));
  let open = rows.filter(row => row.part > 0);
  const funded = open.map(row => row.id);
  for (let month = 1; month <= months; month += 1) {
    let flow = total;
    if (spend && month >= spend.month) {
      const taken = Math.min(flow, owed);
      flow -= taken;
      owed -= taken;
    }
    while (flow > 0 && open.length > 0) {
      const shares = split(flow, open.map(row => row.part));
      flow = 0;
      open.forEach((row, i) => {
        const put = Math.min(row.left, shares[i]!);
        row.left -= put;
        flow += shares[i]! - put;
        if (row.left === 0) doneIn.set(row.id, month);
      });
      open = open.filter(row => row.left > 0);
    }
    over.push(flow / 100);
  }
  const dates = funded.map(id => doneIn.get(id) ?? null);
  return { doneIn, over, allDoneIn: dates.length > 0 && dates.every(date => date !== null) ? Math.max(...dates as number[]) : null };
}

/** The money left for no goal, a year at a time from now: what the retirement estimate can add. */
export const overByYear = (over: readonly number[]): number[] => {
  const years: number[] = [];
  for (let at = 0; at < over.length; at += 12) years.push(over.slice(at, at + 12).reduce((sum, amount) => sum + pence(amount), 0) / 100);
  return years;
};

/** Amounts are offered to the nearest £5 up. */
const STEP = 5;

/** The least one goal needs a month to be reached in `by` months, the others keeping theirs. Null when `by` is this month or gone. */
export function neededFor(id: string, goals: readonly PlannedGoal[], parts: GoalParts, by: number, spend: PlannedSpend | null = null): number | null {
  const goal = goals.find(g => g.id === id);
  if (!goal || !isSaving(goal) || by < 1) return null;
  const enough = (steps: number) => (planGoals(goals, new Map(parts).set(id, steps * STEP), by, spend).doneIn.get(id) ?? null) !== null;
  let high = Math.max(1, Math.ceil(leftOf(goal) / 100 / by / STEP));
  // A spend taken first can ask for more than the goal alone does. When it falls in the last month nothing before it helps.
  for (let tries = 0; !enough(high); tries += 1) { if (tries > 30) return null; high *= 2; }
  let low = 0;
  while (high - low > 1) { const middle = Math.floor((low + high) / 2); if (enough(middle)) high = middle; else low = middle; }
  return high * STEP;
}

/** Months from `today` to the month of `date`, or null for no date. */
export const monthsUntil = (today: string, date: string | undefined): number | null => {
  const [year, month] = (date ?? '').split('-').map(Number);
  const [thisYear, thisMonth] = today.split('-').map(Number);
  return year && month && thisYear && thisMonth ? (year - thisYear) * 12 + month - thisMonth : null;
};

export interface PlannedMove {
  /** YYYY-MM-DD. */
  date: string;
  kind: 'put' | 'spend';
  /** Always the positive figure; both leave the current accounts. */
  amount: number;
}

/**
 * The days money is put away: the working day after the first pay of each month, less what has gone in since that pay.
 * A day that has passed is not made up for. With a spend tried, it goes first
 * and what is put away after it is less until it is paid for. It counts from the 1st of its month, or today, so the
 * lowest day is never made to look better by a late one.
 */
export function plannedMoves({ today, paydays, bankHolidays, total, paidIn, spend = null }: {
  today: string;
  /** In order: pay still to come, and what has come since the start of last month, whose day may be yet to come. */
  paydays: readonly string[];
  bankHolidays: readonly string[];
  /** Pounds put away a month. */
  total: number;
  /** Money already put away: not taken again. */
  paidIn: readonly { date: string; amount: number }[];
  spend?: PlannedSpend | null;
}): PlannedMove[] {
  const holidays = new Set(bankHolidays);
  const moves: PlannedMove[] = [];
  let owed = Math.max(0, pence(spend?.amount ?? 0));
  if (spend && owed > 0) {
    const first = Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - 1 + spend.month;
    moves.push({ date: spend.month <= 0 ? today : `${Math.floor(first / 12)}-${String((first % 12) + 1).padStart(2, '0')}-01`, kind: 'spend', amount: owed / 100 });
  }
  const months = new Set<string>();
  for (const payday of paydays) {
    const month = payday.slice(0, 7);
    let day = epochDay(payday);
    if (months.has(month) || day === undefined) continue;
    months.add(month);
    // Day 0 was a Thursday, so 2 and 3 days on are the weekend.
    do day += 1; while (day % 7 === 2 || day % 7 === 3 || holidays.has(isoOfEpochDay(day)));
    const date = isoOfEpochDay(day);
    if (date < today) continue;
    let put = Math.max(0, paidIn.reduce((left, paid) => (paid.date >= payday ? left - pence(paid.amount) : left), pence(total)));
    if (spend && (monthsUntil(today, date) ?? 0) >= spend.month) { const taken = Math.min(put, owed); put -= taken; owed -= taken; }
    if (put > 0) moves.push({ date, kind: 'put', amount: put / 100 });
  }
  return moves.sort((a, b) => a.date.localeCompare(b.date));
}
