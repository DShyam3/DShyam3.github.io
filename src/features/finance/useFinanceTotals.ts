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
import { settledBillIdsForCurrentMonth, weeksThisMonth } from '@/lib/finance/bill-schedule';
import { toISODate } from '@/lib/finance/dates';
import { billsThisMonth, makeBudgetMath } from './finance-defaults';
import { calculateFinance, getNextPaydayDetails } from './finance-calcs';

export function useFinanceTotals() {
  const {
    settings,
    budgetCategories,
    bankAccounts,
    investmentHoldings,
    recurrings,
    debts,
    bankHolidaysList,
    breakdownRateMode,
    unloaded,
  } = useFinanceData();
  const budgetFailed = unloaded.includes('budget_categories');

  return useMemo(() => {
    const { isItemActive, getCategoryBudget, getCategorySpent } = makeBudgetMath(
      settings.activeSavingsTypes,
      bankAccounts,
      recurrings,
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
    const nextPayday = getNextPaydayDetails(settings, bankHolidaysList);
    const totalBudget = budgetCategories.reduce((sum, cat) => sum + getCategoryBudget(cat), 0);
    /** The budget for needs and wants. Money set aside to save is not there to spend. */
    const spendingBudget = budgetCategories.reduce((sum, cat) => sum + (cat.group === 'savings' ? 0 : getCategoryBudget(cat)), 0);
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
    const netCashFlow = monthlyIncome - totalSpent;
    const today = toISODate(new Date());
    const unpaidRecurrings = billsThisMonth(
      recurrings, currentMonth, settledBillIdsForCurrentMonth(recurrings, today), weeksThisMonth(recurrings, today),
    ).left;
    const hasBudget = totalBudget > 0;
    /** Why there is no budget to measure against; null when there is one. */
    const budgetNote = hasBudget ? null : budgetFailed ? 'Budget did not load' : 'No budget set';
    const freeToSpend = (hasBudget ? totalBudget : monthlyIncome) - totalSpent - unpaidRecurrings;
    const todayDateObj = new Date();
    const daysInMonth = getDaysInMonth(todayDateObj.getFullYear(), todayDateObj.getMonth());
    const daysRemainingInMonth = Math.max(1, daysInMonth - todayDateObj.getDate() + 1);

    return {
      allBudgetItems,
      breakdownRates,
      breakdownWorkingDays,
      budgetFailed,
      budgetNote,
      currentMonth,
      daysRemainingInMonth,
      freeToSpend,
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
    bankHolidaysList,
    breakdownRateMode,
    budgetFailed,
  ]);
}
