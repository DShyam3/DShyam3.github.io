import { lazy } from 'react';
import { sectionChunks } from './section-chunks';
import {
  pathForSurface,
  SURFACES,
  TAB_LABELS,
  tabFromPath,
  surfaceForTab,
  pathForTab,
  type SurfaceKey,
  type TabKey,
} from './surfaces';
import { assignPaidPeriod, isRecurringPaidForPeriod } from '@/lib/finance/recurring-detection';
import {
  investmentActivityId,
  type ImportedInvestmentActivity,
  type InvestmentImportProvider,
} from '@/lib/finance';
import type {
  BudgetCategory,
  BudgetItem,
  InvestmentActivity,
  RecurringBill,
  RecurringTemplate,
} from '@/features/finance/finance-types';

export {
  pathForSurface,
  SURFACES,
  TAB_LABELS,
  tabFromPath,
  surfaceForTab,
  pathForTab,
  sectionChunks,
  type SurfaceKey,
  type TabKey,
};

export const SpendingPage = lazy(sectionChunks.transactions);
export const ReviewPage = lazy(sectionChunks.review);
export const BillsPage = lazy(sectionChunks.recurrings);
export const SubscriptionsPage = lazy(sectionChunks.subscriptions);
export const CashFlowPage = lazy(sectionChunks['cash-flow']);
export const MerchantsPage = lazy(sectionChunks.merchants);
export const PlanPage = lazy(sectionChunks.goals);
export const TransfersSurface = lazy(sectionChunks.transfers);
export const BudgetsPage = lazy(sectionChunks.budget);
export const AccountsSurface = lazy(sectionChunks.accounts);
export const DebtsSurface = lazy(sectionChunks.debts);
export const StudentLoanSurface = lazy(sectionChunks['student-loan']);
export const IncomeSurface = lazy(sectionChunks['tax-income']);
export const TodaySurface = lazy(sectionChunks.dashboard);
export const InvestmentsTab = lazy(() => sectionChunks.investments().then(m => ({ default: m.InvestmentsTab })));

export const autoCategorizeRecurring = (name: string, recurringTemplates: RecurringTemplate[]) => {
  const cleanName = name.trim().toLowerCase();
  const match = recurringTemplates.find(t =>
    cleanName.includes(t.name.toLowerCase()) || t.name.toLowerCase().includes(cleanName)
  );
  return match || null;
};

/** A broker file's trades as they are saved: the id makes importing an overlapping period safe. */
export const importedTrades = (
  trades: readonly ImportedInvestmentActivity[],
  accountId: string,
  provider: InvestmentImportProvider,
): InvestmentActivity[] => trades.map(({ sourceRow: _row, ...trade }) => ({
  ...trade,
  provider,
  accountId,
  id: investmentActivityId(provider, accountId, trade),
}));

export function buildAddedRecurringBill(
  newRecurring: Omit<RecurringBill, 'id' | 'amount'> & { amount: number },
  budgetCategories: BudgetCategory[],
  recurringTemplates: RecurringTemplate[],
  todayISO: string,
): { created: RecurringBill; updatedBudget: BudgetCategory[]; budgetChanged: boolean } {
  let updatedBudget = [...budgetCategories];
  let budgetChanged = false;
  let finalLinkedBudgetItemId = newRecurring.linkedBudgetItemId;

  const template = autoCategorizeRecurring(newRecurring.name, recurringTemplates);
  const resolvedEmoji = newRecurring.emoji || template?.emoji || '💸';
  const resolvedCategory = newRecurring.category || template?.category || 'Subscriptions';
  const resolvedTag = newRecurring.tag || template?.tag || newRecurring.name.toUpperCase().replace(/[^A-Z0-9]/g, '');

  if ((!newRecurring.status || newRecurring.status === 'active') && (finalLinkedBudgetItemId === 'create' || (!finalLinkedBudgetItemId && newRecurring.name))) {
    const targetCatName = template?.budgetCategoryName || template?.category || 'Subscriptions';
    const targetCatId = targetCatName.toLowerCase();
    const targetCat = updatedBudget.find(
      c => c.id === targetCatId || c.name.toLowerCase() === targetCatId,
    );
    if (targetCat) {
      const existingItem = targetCat.items.find(i => i.name.toLowerCase() === newRecurring.name.toLowerCase());
      if (existingItem) {
        finalLinkedBudgetItemId = existingItem.id;
      } else {
        const newItemId = 'item_' + Date.now();
        const newBudgetItem: BudgetItem = {
          id: newItemId,
          name: newRecurring.name,
          budgeted: 0,
          spent: 0,
          provider: newRecurring.provider?.trim() || undefined,
        };
        updatedBudget = updatedBudget.map(c =>
          c.id === targetCat.id ? { ...c, items: [...c.items, newBudgetItem] } : c,
        );
        finalLinkedBudgetItemId = newItemId;
        budgetChanged = true;
      }
    }
  }

  const schedule = { ...newRecurring, amount: newRecurring.amount, dueMonth: newRecurring.dueMonth || 1, id: '' } as RecurringBill;
  const paidForDueDate = newRecurring.lastPaidDate ? assignPaidPeriod(schedule, newRecurring.lastPaidDate) : undefined;
  const created: RecurringBill = {
    ...newRecurring,
    amount: newRecurring.amount,
    dueMonth: newRecurring.dueMonth || 1,
    paidForDueDate,
    isPaid: isRecurringPaidForPeriod({ ...schedule, paidForDueDate }, todayISO),
    id: crypto.randomUUID(),
    emoji: resolvedEmoji,
    category: resolvedCategory,
    tag: resolvedTag,
    linkedBudgetItemId: finalLinkedBudgetItemId || undefined,
    linkedAccountId: newRecurring.linkedAccountId || undefined,
    paysAccountId: newRecurring.paysAccountId || undefined,
    provider: newRecurring.provider?.trim() || undefined,
  } as RecurringBill;

  return { created, updatedBudget, budgetChanged };
}
