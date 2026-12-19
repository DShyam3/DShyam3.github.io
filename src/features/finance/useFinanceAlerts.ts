/**
 * Feeds the alert engine from the current position.
 *
 * Composition only — every rule lives in `lib/finance/alerts`, so what shows on
 * screen is the same set a tool would return.
 */

import { useMemo } from 'react';
import { useFinanceData } from './FinanceDataContext';
import { useFinanceTotals } from './useFinanceTotals';
import { useRecurringEvidence } from './useRecurringEvidence';
import { cashRateOf, countTransactionExceptions, deriveAlerts, rateInForce, type FinanceAlert } from '@/lib/finance';
import { settledBillIdsForCurrentMonth } from '@/lib/finance/bill-schedule';
import { isDueThisMonth } from './finance-defaults';
import { usePeople } from './next/income/usePeople';

export function useFinanceAlerts(today: string): FinanceAlert[] {
  const { recurrings, spendingLedger, goals, bankAccounts, debts, creditBureaus, creditScores } =
    useFinanceData();
  const { hasBudget, budgetFailed, totalBudget, totalSpent, currentMonth } = useFinanceTotals();
  const recurringEvidence = useRecurringEvidence(true);
  const { suggestions, openShares } = usePeople(today);

  const bankSettledBillIds = useMemo(() => {
    const evidenceDates = new Map<string, string>();
    for (const [billId, tx] of recurringEvidence) {
      evidenceDates.set(billId, tx.date);
    }
    return settledBillIdsForCurrentMonth(recurrings, today, evidenceDates);
  }, [recurrings, today, recurringEvidence]);

  const liquidAssets = bankAccounts
    .filter(a => (a.type === 'checking' || a.type === 'savings') && a.balance > 0)
    .reduce((sum, a) => sum + a.balance, 0);

  const active = goals.filter(g => g.status !== 'archived');
  const emergency = active.find(g => g.isEmergencyFund);

  return deriveAlerts(
    {
      hasBudget: hasBudget || (budgetFailed ? null : false),
      totalBudget,
      totalSpent,
      liquidAssets,
      cashRatePercent: cashRateOf(bankAccounts),
      emergencyFundTarget: emergency?.targetAmount ?? 0,
      unreviewedCount: countTransactionExceptions(spendingLedger),
      bills: recurrings.map(r => ({
        id: r.id,
        name: r.name,
        amount: r.amount,
        dueDate: r.dueDate,
        isPaid: r.isPaid || bankSettledBillIds.has(r.id),
        dueThisMonth: isDueThisMonth(r, currentMonth),
      })),
      goals: active.map(g => ({
        id: g.id,
        name: g.name,
        targetAmount: g.targetAmount,
        currentAmount: g.currentAmount,
        monthlyContribution: g.monthlyContribution ?? 0,
        targetDate: g.targetDate || '',
      })),
      // The rate in force today, not the one the debt was opened at: a card
      // whose promotional 0% has ended is charging its standard rate now.
      debts: debts.map(d => ({
        id: d.id,
        name: d.name,
        type: d.type,
        repaymentType: d.repaymentType,
        balance: d.balance,
        aprPercent: rateInForce(d.ratePeriods, d.interestRate, today),
      })),
      creditCards: bankAccounts
        .filter(a => a.type === 'credit')
        .map(a => ({ id: a.id, name: a.name, balance: a.balance, creditLimit: a.creditLimit ?? null })),
      creditBureaus: creditBureaus.map(b => ({
        name: b.label,
        scoreDates: (creditScores[b.key] ?? []).map(s => s.date),
      })),
      people: {
        paidBackCount: suggestions.length,
        paidBackTotal: suggestions.reduce((n, m) => n + m.inflowAmount, 0),
        openCount: openShares.length,
        openTotal: openShares.reduce((n, o) => n + o.shareAmount * (o.split - 1 - o.paidShares), 0),
      },
    },
    today,
  );
}
