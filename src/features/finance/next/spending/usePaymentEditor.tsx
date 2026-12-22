import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useDeleteConfirm, type DeleteConfirmRequest } from '@/hooks/useDeleteConfirm';
import { findPayslipReimbursementCandidates, type CategoryRule } from '@/lib/finance';
import { CategoryRulesDialog } from '../../components/CategoryRulesDialog';
import { useFinanceData } from '../../FinanceDataContext';
import type { MockTransaction } from '../../finance-types';
import { useThings } from '../links/context';
import { shopKey } from '../links/things';
import { guessedCategories } from './activity-model';
import { useCategoryOptions, type CategoryOption } from './CategorySelect';
import { PaymentPanel } from './PaymentPanel';
import { SplitSheet } from './SplitSheet';

export interface PaymentEditor {
  categories: CategoryOption[];
  /** Categories the classifier filled in, by payment. */
  guesses: Map<string, string>;
  update: (id: string, next: Partial<MockTransaction>) => void;
  remove: (ids: ReadonlySet<string>) => void;
  askDelete: (request: DeleteConfirmRequest) => void;
  /** One payment's controls. `bare` leaves out what a card around them already says. */
  panel: (payment: MockTransaction, bare?: boolean) => ReactNode;
  /** The dialogs those controls open. Draw them once. */
  dialogs: ReactNode;
}

/** Changing a payment, wherever it is shown: Activity's side panel and a payment's own card. */
export function usePaymentEditor(onRemoved?: (ids: ReadonlySet<string>) => void): PaymentEditor {
  const {
    mockTransactions: transactions, spendingLedger, payslips, payslipReimbursementLinks, storedSplits, savePaymentSplit,
    categoryRules, saveCategoryRule, deleteCategoryRule, deleteFinanceRows, fetchSupabaseData,
  } = useFinanceData();
  const { updateTransactions, openThing } = useThings();
  const categories = useCategoryOptions();
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const [splitting, setSplitting] = useState<{ id: string; open: boolean; key: number }>({ id: '', open: false, key: 0 });
  const [rule, setRule] = useState<CategoryRule | null>(null);

  const guesses = useMemo(() => guessedCategories(transactions, spendingLedger), [transactions, spendingLedger]);
  const reimbursed = useMemo(() => {
    const payslipsById = new Map(payslips.map(p => [p.id, p]));
    const byId = new Map(transactions.map(tx => [tx.id, tx]));
    return new Set(payslipReimbursementLinks.flatMap(link => {
      const payslip = payslipsById.get(link.payslipId);
      const tx = byId.get(link.transactionId);
      const line = payslip?.lines?.[link.lineIndex];
      if (!payslip || !tx || !line || line.label !== link.lineLabel || Math.round(line.amount * 100) !== Math.round(link.lineAmount * 100)) return [];
      return findPayslipReimbursementCandidates(payslip, [tx]).some(c => c.lineIndex === link.lineIndex) ? [tx.id] : [];
    }));
  }, [payslipReimbursementLinks, payslips, transactions]);

  const update = (id: string, next: Partial<MockTransaction>) => updateTransactions(transactions.map(tx => (tx.id === id
    // A category the owner picks is theirs: saved, and never filed again by a rule.
    ? { ...tx, ...next, ...(next.category !== undefined && { userModified: true, isReviewed: true, storedCategory: undefined }) }
    : tx)));
  // The confirm box can stay open while a bank sync lands, so the list is read when it is answered.
  const latest = useRef(transactions);
  useEffect(() => { latest.current = transactions; }, [transactions]);
  const remove = (ids: ReadonlySet<string>) => {
    updateTransactions(latest.current.filter(tx => !ids.has(tx.id)));
    void deleteFinanceRows('finance_transactions', [...ids]).then(ok => { if (!ok) void fetchSupabaseData(); });
    onRemoved?.(ids);
  };

  const splitPayment = transactions.find(tx => tx.id === splitting.id);
  return {
    categories, guesses, update, remove, askDelete,
    panel: (payment, bare) => (
      <PaymentPanel
        key={payment.id}
        bare={bare}
        payment={payment}
        guess={guesses.get(payment.id)}
        reimbursed={reimbursed.has(payment.id)}
        categories={categories}
        onChange={next => update(payment.id, next)}
        onSplit={() => setSplitting(s => ({ id: payment.id, open: true, key: s.key + 1 }))}
        onDelete={() => askDelete({ name: payment.name, onConfirm: () => remove(new Set([payment.id])) })}
        onShop={() => openThing(shopKey(payment.merchant || payment.name))}
        onEditRule={setRule}
      />
    ),
    dialogs: (
      <>
        {splitPayment && (
          <SplitSheet
            key={splitting.key}
            payment={splitPayment}
            saved={storedSplits.filter(part => part.transactionId === splitPayment.id)}
            categories={categories}
            open={splitting.open}
            onOpenChange={open => setSplitting(s => ({ ...s, open }))}
            onSave={parts => savePaymentSplit(splitPayment.id, parts)}
          />
        )}
        <CategoryRulesDialog
          open={rule !== null}
          onOpenChange={next => { if (!next) setRule(null); }}
          rules={categoryRules}
          onSaveRule={saveCategoryRule}
          onDeleteRule={deleteCategoryRule}
          transactions={transactions}
          allCategoryOptions={categories.map(c => ({ id: c.name, ...c }))}
          initialRule={rule}
        />
        {deleteDialog}
      </>
    ),
  };
}
