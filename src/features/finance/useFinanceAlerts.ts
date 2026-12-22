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
import { useEverydayLedger } from './useSpendingLedger';
import { cashRateOf, deriveAlerts, deriveFinanceChangeSummary, rateInForce, type FinanceAlert } from '@/lib/finance';
import { settledBillIdsForCurrentMonth } from '@/lib/finance/bill-schedule';
import { taxYearOf } from '@/lib/finance/payslip';
import { findPayslipTransactionCandidates, unambiguousPayslipMatches } from '@/lib/finance/payslip-reconciliation';
import { calculateFinance } from './finance-calcs';
import { isDueThisMonth } from './finance-defaults';
import { usePeople } from './next/income/usePeople';
import { useReviewLists, type ReviewLists } from './next/spending/useReviewLists';

/** `review` is passed where the page already has it: building it walks the whole ledger. */
export function useFinanceAlerts(today: string, review?: ReviewLists): FinanceAlert[] {
  const {
    recurrings, goals, bankAccounts, debts, creditBureaus, creditScores,
    payslips, payslipReconciliations, mockTransactions, settings, unloaded, recurringDataReady, transferExclusionsFailed,
  } = useFinanceData();
  const { budgetFailed, spendingBudget, currentMonth } = useFinanceTotals();
  const everydayLedger = useEverydayLedger();
  const recurringEvidence = useRecurringEvidence(true);
  const { suggestions, openShares } = usePeople(today);
  // Review's own list, so its page never opens on a different number.
  const own = useReviewLists(review === undefined);
  const { unfiled } = review ?? own;
  // Month to date from the bank, against needs and wants: the same two figures Today's tiles show.
  const spentThisMonth = useMemo(() => deriveFinanceChangeSummary(everydayLedger, today).current.spending, [everydayLedger, today]);

  const bankSettledBillIds = useMemo(() => {
    const evidenceDates = new Map<string, string>();
    for (const [billId, tx] of recurringEvidence) {
      evidenceDates.set(billId, tx.date);
    }
    return settledBillIdsForCurrentMonth(recurrings, today, evidenceDates);
  }, [recurrings, today, recurringEvidence]);

  const payslipsToMatch = useMemo(() => {
    if (payslips.length === 0) return { count: 0, total: 0 };
    const matchedSlipIds = new Set(payslipReconciliations.map(r => r.payslipId));
    const matchedTxIds = new Set(payslipReconciliations.map(r => r.transactionId));
    const openTxs = mockTransactions.filter(t => !matchedTxIds.has(t.id));
    const candidates = new Map(
      payslips
        .filter(p => !matchedSlipIds.has(p.id))
        .map(p => [p.id, findPayslipTransactionCandidates(p, openTxs)]),
    );
    const clear = unambiguousPayslipMatches(candidates, matchedSlipIds);
    const slipById = new Map(payslips.map(p => [p.id, p]));
    const total = clear.reduce((sum, m) => sum + (slipById.get(m.payslipId)?.net ?? 0), 0);
    return { count: clear.length, total };
  }, [payslips, payslipReconciliations, mockTransactions]);

  const taxCheck = useMemo(() => {
    const taxCode = settings.taxCode ?? '';
    if (settings.grossSalary <= 0) {
      return taxCode.trim() ? { taxCode, actualMonthlyTax: null, expectedMonthlyTax: null } : undefined;
    }
    const calc = calculateFinance(settings);
    const expectedMonthlyTax = (calc.incomeTax + calc.benefitTaxDeduction) / 12;
    const expectedMonthlyGross = settings.grossSalary / 12;
    const currentTaxYear = taxYearOf(today);
    const latestRegular = payslips
      .filter(
        p =>
          taxYearOf(p.payDate) === currentTaxYear &&
          Math.abs(p.gross - expectedMonthlyGross) / expectedMonthlyGross <= 0.05,
      )
      .sort((a, b) => b.payDate.localeCompare(a.payDate))[0];
    return {
      taxCode,
      actualMonthlyTax: latestRegular ? latestRegular.incomeTax : null,
      expectedMonthlyTax,
    };
  }, [settings, payslips, today]);

  const liquidAssets = bankAccounts
    .filter(a => (a.type === 'checking' || a.type === 'savings') && a.balance > 0)
    .reduce((sum, a) => sum + a.balance, 0);

  const active = goals.filter(g => g.status !== 'archived');
  const emergency = active.find(g => g.isEmergencyFund);

  return deriveAlerts(
    {
      hasBudget: spendingBudget > 0 || (budgetFailed ? null : false),
      totalBudget: spendingBudget,
      totalSpent: spentThisMonth,
      liquidAssets,
      cashRatePercent: cashRateOf(bankAccounts),
      // With no accounts loaded, cash reads as £0 and the fund as wholly missing.
      emergencyFundTarget: unloaded.includes('bank_accounts') ? 0 : emergency?.targetAmount ?? 0,
      unreviewedCount: unfiled.payments,
      // With no bank evidence (useRecurringEvidence), a bill the bank has already taken would read as late.
      bills: !recurringDataReady || transferExclusionsFailed ? [] : recurrings.map(r => ({
        id: r.id,
        name: r.name,
        amount: r.amount,
        dueDate: r.dueDate,
        isPaid: bankSettledBillIds.has(r.id),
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
        .filter(a => a.type === 'credit' && !a.closedOn)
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
      payslipsToMatch,
      taxCheck,
    },
    today,
  );
}
