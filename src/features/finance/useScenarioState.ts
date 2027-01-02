/**
 * Builds the scenario engine's input from the current position.
 *
 * The engine is pure and takes every figure as an argument, which means
 * something has to decide what those figures are.
 *
 * Two of them used to be guesses — the emergency fund matched by name, a goal's
 * monthly rate averaged from recent contributions. Both are columns now, so
 * what is left here is composition rather than inference.
 */

import { useMemo } from 'react';
import { deriveFinanceChangeSummary, leftThisMonth, toISODate, type ScenarioState } from '@/lib/finance';
import { atThisMonthsPrice } from '@/lib/finance/bill-plan';
import { evidenceOf, settledBillIdsForCurrentMonth, weeksThisMonth } from '@/lib/finance/bill-schedule';
import { billPaymentsIn, billsGone } from '@/lib/finance/month-money';
import { billsThisMonth, isDueThisMonth } from './finance-defaults';
import type { MockTransaction } from './finance-types';
import { useFinanceData } from './FinanceDataContext';
import { useFinanceTotals } from './useFinanceTotals';
import { useRecurringEvidence } from './useRecurringEvidence';
import { useEverydayLedger } from './useSpendingLedger';

/** The month's money not yet spoken for, by the payments and bills Today and Budgets go by. */
function useLeftThisMonth(payments: ReadonlyMap<string, readonly MockTransaction[]>): number {
  const { recurrings } = useFinanceData();
  const { currentMonth, monthlyIncome, spendingBudget } = useFinanceTotals();
  const ledger = useEverydayLedger();
  const today = toISODate(new Date());
  return useMemo(() => {
    // Repaying a card settles spending already counted when it was spent.
    const bills = atThisMonthsPrice(recurrings.filter(bill => !bill.paysAccountId), today);
    const seen = evidenceOf(payments);
    const settled = settledBillIdsForCurrentMonth(bills, today, seen);
    const weeks = weeksThisMonth(bills, today, seen);
    const paid = billPaymentsIn(today.slice(0, 7), ledger, bills, today);
    const gone = billsGone(paid, bills.filter(bill => isDueThisMonth(bill, currentMonth) && settled.has(bill.id)), weeks);
    return leftThisMonth({
      budget: spendingBudget,
      income: monthlyIncome,
      spent: deriveFinanceChangeSummary(ledger, today).current.spending,
      bills: { left: billsThisMonth(bills, currentMonth, settled, weeks).left, ticked: gone - [...paid.values()].reduce((sum, { amount }) => sum + amount, 0) },
    });
  }, [recurrings, payments, ledger, today, currentMonth, monthlyIncome, spendingBudget]);
}

/** `payments` are the page's own bill matches, when it has them. */
export function useScenarioState(payments?: ReadonlyMap<string, readonly MockTransaction[]>): ScenarioState {
  const { bankAccounts, goals } = useFinanceData();
  const { daysRemainingInMonth, netCashFlow } = useFinanceTotals();
  const found = useRecurringEvidence(payments === undefined);
  const freeToSpend = useLeftThisMonth(payments ?? found);

  // Cash you could actually spend today. Investments are excluded on purpose:
  // selling to cover a takeaway is not what "can I afford this" means.
  const liquidAssets = bankAccounts
    .filter(a => (a.type === 'checking' || a.type === 'savings') && a.balance > 0)
    .reduce((sum, a) => sum + a.balance, 0);

  const active = goals.filter(g => g.status !== 'archived');

  // Both of these used to be inferred -- the emergency fund matched by name,
  // the monthly rate averaged from the last three contributions. They are
  // stored now, so the engine runs on stated facts rather than guesses.
  const emergencyGoal = active.find(g => g.isEmergencyFund);

  return {
    freeToSpend,
    daysRemainingInMonth,
    liquidAssets,
    emergencyFundTarget: emergencyGoal?.targetAmount ?? 0,
    monthlySurplus: Math.max(0, netCashFlow),
    goals: active.map(g => ({
      id: g.id,
      name: g.name,
      targetAmount: g.targetAmount,
      currentAmount: g.currentAmount,
      monthlyContribution: g.monthlyContribution ?? 0,
    })),
  };
}
