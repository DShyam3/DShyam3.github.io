import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useDeleteConfirm, type DeleteConfirmRequest } from '@/hooks/useDeleteConfirm';
import { useToast } from '@/hooks/use-toast';
import { findPayslipReimbursementCandidates, type CategoryRule } from '@/lib/finance';
import { CategoryRulesDialog } from '../../components/CategoryRulesDialog';
import { useFinanceData } from '../../FinanceDataContext';
import { PAYMENT_DELETE_NOTE } from '../../payment-undo';
import type { MockTransaction } from '../../finance-types';
import { useThings } from '../links/context';
import { guessedCategories } from './activity-model';
import type { CategoryOption } from './categories';
import { useCategoryOptions } from './CategorySelect';
import { PaymentPanel } from './PaymentPanel';
import { SplitSheet } from './SplitSheet';

export interface PaymentEditor {
  categories: CategoryOption[];
  /** Categories the classifier filled in, by payment. */
  guesses: Map<string, string>;
  update: (id: string, next: Partial<MockTransaction>) => void;
  remove: (ids: ReadonlySet<string>) => void;
  askDelete: (request: DeleteConfirmRequest) => void;
  /** One payment's controls. */
  panel: (payment: MockTransaction) => ReactNode;
  /** The dialogs those controls open. Draw them once. */
  dialogs: ReactNode;
}

/** Changing payments: one in its own card, or several picked in the list. */
export function usePaymentEditor(onRemoved?: (ids: ReadonlySet<string>) => void): PaymentEditor {
  const {
    mockTransactions: transactions, spendingLedger, payslips, payslipReimbursementLinks, storedSplits, savePaymentSplit,
    categoryRules, saveCategoryRule, deleteCategoryRule, deletePayments, restorePayments, fetchSupabaseData,
  } = useFinanceData();
  const { updateTransactions } = useThings();
  const categories = useCategoryOptions();
  const { toast } = useToast();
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
    const gone = latest.current.filter(tx => ids.has(tx.id));
    const deleted = deletePayments([...ids]);
    updateTransactions(latest.current.filter(tx => !ids.has(tx.id)));
    void deleted.then(({ ok, kept }) => {
      const undo = kept ? { label: 'Undo', onClick: () => void restorePayments(kept) } : undefined;
      if (!ok) {
        void fetchSupabaseData();
        // Many go in parts, so some may be gone although the whole was not.
        if (ids.size > 100 && undo) toast({ title: 'Not every payment was deleted', action: undo });
        return;
      }
      toast({
        title: ids.size === 1 && gone[0] ? `Deleted ${gone[0].name}` : `Deleted ${ids.size.toLocaleString('en-GB')} payments`,
        description: undo ? undefined : 'This can’t be undone.',
        action: undo,
      });
    });
    onRemoved?.(ids);
  };

  const splitPayment = transactions.find(tx => tx.id === splitting.id);
  return {
    categories, guesses, update, remove, askDelete,
    panel: payment => (
      <PaymentPanel
        key={payment.id}
        payment={payment}
        guess={guesses.get(payment.id)}
        reimbursed={reimbursed.has(payment.id)}
        categories={categories}
        onChange={next => update(payment.id, next)}
        onSplit={() => setSplitting(s => ({ id: payment.id, open: true, key: s.key + 1 }))}
        onDelete={() => askDelete({ name: payment.name, description: PAYMENT_DELETE_NOTE, onConfirm: () => remove(new Set([payment.id])) })}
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
