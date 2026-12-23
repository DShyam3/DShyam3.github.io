/**
 * Every derived figure the finance surfaces share.
 *
 * These were plain consts in FinancePage, which is why Home and Income could
 * not be split out (REHAUL_PLAN.md 7.2c-i): each read a handful, so each would
 * have needed them as props. As a hook, every surface builds its own from the
 * provider and none takes a prop for a number it can derive.
 *
 * Cheap by construction -- reductions over at most a few hundred rows -- so it
 * is not memoised. If that stops being true, memoise here rather than at the
 * call sites.
 */

import { useMemo } from 'react';
import { calculateNetWorth, getDaysInMonth } from '@/lib/finance';
import { useFinanceData } from './FinanceDataContext';
import { toISODate } from '@/lib/finance/dates';
import { partsTotal, savedParts } from '@/lib/finance/goal-plan';
import { makeBudgetMath } from './finance-defaults';
import { paydaysMet } from '@/lib/finance/pay-received';
import { calculateFinance, getNextPaydayDetails } from './finance-calcs';

export function useFinanceTotals() {
  const {
    settings,
    budgetCategories,
    bankAccounts,
    investmentHoldings,
    recurrings,
    debts,
    goals,
    bankHolidaysList,
    received,
    breakdownRateMode,
    unloaded,
    budgets,
  } = useFinanceData();
  const budgetFailed = unloaded.includes('budget_categories');

  return useMemo(() => {
    const { isItemActive, getCategoryBudget, getCategorySpent } = makeBudgetMath(
      settings.activeSavingsTypes,
      bankAccounts,
      recurrings,
      goals,
    );

    const results = calculateFinance(settings);
    const breakdownRates =
      breakdownRateMode === 'normal'
        ? results.breakdown.standard
        : breakdownRateMode === 'including_leave'
        ? results.breakdown.includingLeave
        : results.breakdown.excludingLeave;
    const breakdownWorkingDays =
      breakdownRateMode === 'normal'
        ? results.workingDaysStandard
        : breakdownRateMode === 'including_leave'
        ? results.workingDaysIncludingLeave
        : results.workingDaysExcludingLeave;
    const nextPayday = getNextPaydayDetails(settings, bankHolidaysList, paydaysMet(received.pays));
    /** What goals get a month, as Plan has it. */
    const goalsBudget = partsTotal(savedParts(goals));
    /** Every category, and the goals. */
    const totalBudget = budgetCategories.reduce((sum, cat) => sum + getCategoryBudget(cat), goalsBudget);
    /** Needs and wants this month, with what earlier months left or overspent. `amount` alone says whether one is set. */
    const spendingBudget = budgets.spending(toISODate(new Date()).slice(0, 7));
    const totalSpent = budgetCategories.reduce((sum, cat) => sum + getCategorySpent(cat), 0);
    const currentMonth = new Date().getMonth() + 1;
    const allBudgetItems = budgetCategories.flatMap(cat =>
      (cat.items || []).filter(item => isItemActive(item, cat)).map(item => ({
        id: item.id,
        label: `${cat.name} > ${item.name}${item.provider ? ` · ${item.provider}` : ''}`
      }))
    );
    const { totalAssets, totalDebt, netWorth } = calculateNetWorth(bankAccounts, debts, investmentHoldings);
    const monthlyIncome = results.netTakeHome / 12;
    const netCashFlow = monthlyIncome - totalSpent - goalsBudget;
    const hasBudget = totalBudget > 0;
    const todayDateObj = new Date();
    const daysInMonth = getDaysInMonth(todayDateObj.getFullYear(), todayDateObj.getMonth());
    const daysRemainingInMonth = Math.max(1, daysInMonth - todayDateObj.getDate() + 1);

    return {
      allBudgetItems,
      breakdownRates,
      breakdownWorkingDays,
      budgetFailed,
      currentMonth,
      daysRemainingInMonth,
      goalsBudget,
      hasBudget,
      monthlyIncome,
      netCashFlow,
      netWorth,
      nextPayday,
      results,
      spendingBudget,
      todayDateObj,
      totalAssets,
      totalBudget,
      totalDebt,
      totalSpent,
      isItemActive,
      getCategoryBudget,
      getCategorySpent,
    };
  }, [
    settings,
    budgetCategories,
    bankAccounts,
    investmentHoldings,
    recurrings,
    debts,
    goals,
    bankHolidaysList,
    received,
    breakdownRateMode,
    budgetFailed,
    budgets,
  ]);
}
