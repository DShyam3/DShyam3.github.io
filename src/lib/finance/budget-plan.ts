/** Trying another budget: what it leaves this month, and what every budget leaves of a month's pay. */

import { monthBudget, setBudget, type BudgetAmount, type MonthBudget } from './budget-carry';

/** Pounds added up in whole pence. */
export const addPounds = (...amounts: number[]): number => amounts.reduce((sum, amount) => sum + Math.round(amount * 100), 0) / 100;

/** The month as it would stand with `amount` saved as its budget. Earlier months keep the budgets they had. */
export function triedBudget(history: readonly BudgetAmount[], month: string, amount: number, spentIn: (month: string) => number): MonthBudget & { left: number } {
  const budget = monthBudget(setBudget(history, month, amount), month, spentIn);
  return { ...budget, left: addPounds(budget.total, -spentIn(month)) };
}

/** The next round amount up or down: fives under £100, tens from there. */
export function stepBudget(amount: number, way: 1 | -1): number {
  const step = amount < 100 || (amount === 100 && way < 0) ? 5 : 10;
  return Math.max(0, (way > 0 ? Math.floor(amount / step) + 1 : Math.ceil(amount / step) - 1) * step);
}

/** What every budget leaves of a month's pay, below nought when they come to more. Null when no pay is known. */
export const spareOfPay = (pay: number, budgeted: number): number | null => (pay > 0 ? addPounds(pay, -budgeted) : null);
