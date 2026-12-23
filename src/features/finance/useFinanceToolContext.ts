/**
 * Assembles everything the tools are allowed to see.
 *
 * This is the boundary. A tool cannot reach past the context it is handed, so
 * what is built here is exactly what an assistant can ever learn — no raw
 * table access, no tokens, no other profile. Widening a tool's reach means
 * widening this object deliberately rather than by accident.
 */

import { useFinanceData } from './FinanceDataContext';
import { useFinanceTotals } from './useFinanceTotals';
import { useScenarioState } from './useScenarioState';
import { useFinanceAlerts } from './useFinanceAlerts';
import { toISODate, type FinanceToolContext } from '@/lib/finance';
import { planGoals, savedParts } from '@/lib/finance/goal-plan';

export function useFinanceToolContext(): FinanceToolContext {
  const { goals } = useFinanceData();
  const {
    hasBudget, budgetFailed, totalBudget, totalSpent, monthlyIncome,
    netWorth, totalAssets, totalDebt, daysRemainingInMonth, nextPayday,
  } = useFinanceTotals();
  const scenario = useScenarioState();
  // The local day: toISOString() is the UTC day, yesterday until 01:00 in BST.
  const alerts = useFinanceAlerts(toISODate(new Date()));

  const plan = planGoals(goals, savedParts(goals), 600);

  return {
    position: {
      freeToSpend: scenario.freeToSpend,
      hasBudget: hasBudget || (budgetFailed ? null : false),
      totalBudget,
      totalSpent,
      monthlyIncome,
      netWorth,
      totalAssets,
      totalDebt,
      daysUntilPayday: nextPayday?.daysRemaining ?? 0,
      daysRemainingInMonth,
    },
    scenario,
    alerts,
    goals: goals
      .filter(g => g.status !== 'archived')
      .map(g => ({
        id: g.id,
        name: g.name,
        targetAmount: g.targetAmount,
        currentAmount: g.currentAmount,
        monthlyContribution: g.monthlyContribution ?? 0,
        isEmergencyFund: g.isEmergencyFund ?? false,
        monthsToTarget: g.currentAmount >= g.targetAmount ? 0 : plan.doneIn.get(g.id) ?? null,
      })),
  };
}
