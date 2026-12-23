/** Changing the budgets: the list as it would be saved, what that does to payments already filed, and how amounts read. Pure. */

import { paymentMoves, type Budgets } from '@/lib/finance/budget-carry';
import { savingsAmount } from '../../finance-defaults';
import type { BudgetCategory, BudgetItem, MockTransaction } from '../../finance-types';
import { formatGBP, formatWholeGBP, poundsOf } from '../../utils/calculations';

/** The amount goes with a new category only. One there is keeps its own, whatever it was when the form opened. */
export type CategoryEdit = Pick<BudgetCategory, 'name' | 'group' | 'emoji'> & { budgeted?: number };
export type LineEdit = Pick<BudgetItem, 'name' | 'emoji' | 'provider' | 'everyWeeks'>;

export const withCategory = (all: BudgetCategory[], was: BudgetCategory | null, next: CategoryEdit): BudgetCategory[] =>
  (was ? all.map(c => (c.id === was.id ? { ...c, ...next } : c)) : [...all, { id: `cat_${Date.now()}`, items: [], budgeted: 0, ...next }]);

export const withLines = (all: BudgetCategory[], id: string, change: (items: BudgetItem[]) => BudgetItem[]): BudgetCategory[] =>
  all.map(c => (c.id === id ? { ...c, items: change(c.items) } : c));

export const withLine = (all: BudgetCategory[], category: BudgetCategory, was: BudgetItem | null, next: LineEdit, amount: number): BudgetCategory[] => {
  const amounts = category.group === 'savings' ? { budgeted: amount, spent: amount } : { budgeted: was?.budgeted ?? 0, spent: amount };
  const line = { ...(was ?? { id: `item_${Date.now()}` }), ...next, ...amounts };
  return withLines(all, category.id, items => (was ? items.map(i => (i.id === was.id ? line : i)) : [...items, line]));
};

/** A savings line's amount is its share of the budget. Any other line's is what it usually costs, which What if reads. */
export const lineAmount = (line: BudgetItem, group: BudgetCategory['group']): number => (group === 'savings' ? savingsAmount(line) : line.spent);

/** How often a line can come round, in weeks. */
export const EVERY_WEEKS = [1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 13, 26, 52] as const;
export const everyText = (weeks: number | undefined): string =>
  (weeks === undefined ? 'every month' : weeks === 1 ? 'every week' : weeks === 13 ? 'every 3 months' : weeks === 26 ? 'every 6 months' : weeks === 52 ? 'once a year' : `every ${weeks} weeks`);

/** What a change does to payments already filed and to what earlier months left, worked out from the change itself. Empty when nothing. */
export function effectOf(
  { budgetCategories, budgets, categoryLedger, datedBudget }: {
    budgetCategories: BudgetCategory[];
    budgets: Budgets;
    categoryLedger: readonly (MockTransaction & { partOf?: string })[];
    datedBudget: (next: BudgetCategory[]) => BudgetCategory[];
  },
  next: BudgetCategory[],
  month: string,
): string {
  const nameOf = (id: string) => [...next, ...budgetCategories].find(c => c.id === id)?.name.trim();
  const lost = datedBudget(next).filter(c => c.history?.[0]?.from === month && budgets.of(c.id, month).carried !== 0);
  return [
    ...paymentMoves(budgetCategories, next, categoryLedger).map(({ from, to, payments }) => {
      const many = `${payments.toLocaleString('en-GB')} ${payments === 1 ? 'payment' : 'payments'} will`;
      return from === undefined ? `${many} count in ${nameOf(to!)}.` : to === undefined ? `${many} stop counting in ${nameOf(from)}.` : `${many} move from ${nameOf(from)} to ${nameOf(to)}.`;
    }),
    lost.length > 0 && `What earlier months left or overspent in ${lost.map(c => c.name.trim()).join(' and ')} will no longer count.`,
  ].filter(Boolean).join(' ');
}

/** Budgeted first, then spent on with no budget, then empty, each as the owner has them. By what is saved, so a row holds still while an amount is tried. */
export function inOrder<R extends { was: { amount: number }; spent: number }>(rows: readonly R[]): R[] {
  const rank = (row: R) => (row.was.amount > 0 ? 0 : row.spent > 0 ? 1 : 2);
  return [...rows].sort((a, b) => rank(a) - rank(b));
}

/** An amount as typed. Blank is nought, and null is not an amount. */
export const amountIn = (text: string): number | null => (text.trim() ? poundsOf(text) : 0);
export const asTyped = (amount: number): string => (Number.isInteger(amount) ? String(amount) : amount.toFixed(2));

/** To the pound, for reading at a glance. Under a pound keeps its pence, so nothing real reads as £0. */
export const glance = (amount: number): string => {
  const size = Math.abs(amount);
  return size > 0 && size < 1 ? formatGBP(size) : formatWholeGBP(size);
};
export const pounds = (amount: number): string => `${amount < 0 ? '−' : ''}${formatGBP(Math.abs(amount))}`;
export const signed = (amount: number, format: (size: number) => string): string => `${amount < 0 ? '−' : '+'}${format(Math.abs(amount))}`;
