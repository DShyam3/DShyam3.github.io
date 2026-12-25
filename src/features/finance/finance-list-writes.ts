/**
 * Saves and deletes for the lists in `finance-list-reads.ts`. Each writes its
 * own rows, then shows the change or reads the list again.
 */
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { isRestTimeout } from '@/integrations/supabase/rest-timeout-fetch';
import {
  findPayslipReimbursementCandidates,
  type Payslip,
  type PayslipTransactionLink,
  type ProfileTransfer,
  type StoredTransactionNetting,
  type TransactionNettingKind,
} from '@/lib/finance';
import { resolvePayslipWrite } from '@/lib/finance/payslip-save';
import type {
  SingleLegVerdict,
  StoredSingleLegDecision,
  StoredTransferDismissal,
  StoredTransferLink,
} from '@/lib/finance/transfer-detection';
import type { SplitPart, StoredSplitPart } from '@/lib/finance/tx-splits';
import type { PayslipSaveOutcome, StoredStudentLoanRate } from './finance-data-helpers';
import type { createListReads } from './finance-list-reads';
import { deleteFinanceDocument } from './finance-storage';
import type { MockTransaction } from './finance-types';

type Setter<T> = Dispatch<SetStateAction<T>>;
type Read = (forProfile: string | null) => Promise<void>;

interface ListWritesContext {
  isAdmin: boolean;
  profileId: string | null;
  toast: ReturnType<typeof useToast>['toast'];
  currentProfileRef: MutableRefObject<string | null>;
  /** The last save queued per collection: a split waits for them all. */
  saveChains: ReadonlyMap<string, Promise<unknown>>;
  beforeLoadFlushesRef: MutableRefObject<Set<() => void>>;
  showSavedChange: (list: string, show: () => void, read: Read) => void;
  rereadAfterSave: (list: string, read: Read) => Promise<void>;
  payslips: Payslip[];
  mockTransactions: MockTransaction[];
  transactionNettingAvailable: boolean;
  splitsAvailable: boolean;
  setTransferLinks: Setter<StoredTransferLink[]>;
  setTransactionNetting: Setter<StoredTransactionNetting[]>;
  setStoredSplits: Setter<StoredSplitPart[]>;
  setDismissedSuggestions: Setter<ReadonlySet<string>>;
  setTransferDismissals: Setter<StoredTransferDismissal[]>;
  setTransferSingleLegs: Setter<StoredSingleLegDecision[]>;
  reads: ReturnType<typeof createListReads>;
}

export function createListWrites({
  isAdmin, profileId, toast, currentProfileRef, saveChains, beforeLoadFlushesRef, showSavedChange,
  rereadAfterSave, payslips, mockTransactions, transactionNettingAvailable, splitsAvailable,
  setTransferLinks, setTransactionNetting, setStoredSplits, setDismissedSuggestions, setTransferDismissals,
  setTransferSingleLegs, reads,
}: ListWritesContext) {
  const {
    fetchTransfers, fetchPayslips, fetchStudentLoanRates, fetchPayslipReconciliations,
    fetchPayslipReimbursementLinks, fetchTransferLinks, fetchTransactionNetting, fetchTransactionSplits,
    fetchDismissedSuggestions, fetchTransferDismissals, fetchTransferSingleLegs,
  } = reads;

  const saveTransfer = async (t: Omit<ProfileTransfer, 'id'> & { id?: string }) => {
    if (!isAdmin) return;
    const row = {
      ...(t.id ? { id: t.id } : {}),
      from_profile_id: t.fromProfileId,
      to_profile_id: t.toProfileId,
      from_transaction_id: t.fromTransactionId ?? null,
      to_transaction_id: t.toTransactionId ?? null,
      amount: t.amount,
      date: t.date,
      note: t.note ?? null,
    };
    const { error } = await supabase.from('finance_profile_transfers').upsert(row);
    if (error) {
      toast({ title: 'Could not save transfer', description: error.message, variant: 'destructive' });
      return;
    }
    await fetchTransfers(profileId);
  };

  /** Adds or replaces your row for a date. */
  const saveStudentLoanRate = async (row: Omit<StoredStudentLoanRate, 'id' | 'isDefault'>) => {
    if (!isAdmin) return;
    const { error } = await supabase.from('finance_student_loan_rates').upsert({
      is_default: false,
      effective_from: row.effectiveFrom,
      rpi_percent: row.rpi,
      cap_percent: row.rateCap,
      plan2_lower_threshold: row.plan2LowerThreshold ?? null,
      plan2_upper_threshold: row.plan2UpperThreshold,
      bank_rate_percent: row.bankRate,
      source: row.source ?? null,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'is_default,effective_from' });
    if (error) {
      toast({ title: 'Could not save the rates', description: error.message, variant: 'destructive' });
      return;
    }
    await fetchStudentLoanRates();
  };

  const deleteStudentLoanRate = async (id: string) => {
    if (!isAdmin) return;
    const { error } = await supabase.from('finance_student_loan_rates').delete().eq('id', id);
    if (error) {
      toast({ title: 'Could not delete the rates', description: error.message, variant: 'destructive' });
      return;
    }
    await fetchStudentLoanRates();
  };

  /**
   * 'unknown' when the write was abandoned for time: it may still commit, so a
   * caller must not delete a file the row may now point at.
   */
  const savePayslip = async (slip: Payslip, refresh = true): Promise<PayslipSaveOutcome> => {
    if (!isAdmin || !profileId || profileId !== currentProfileRef.current) return 'failed';
    // An import can create a fresh client ID for an existing employer/pay-date
    // row. Resolve its natural key first so correcting that row never changes
    // the primary key a confirmed bank-payment link refers to.
    const { data: existing, error: existingError } = await supabase
      .from('finance_payslips')
      .select('id, storage_path, notes, lines')
      .eq('profile_id', profileId)
      .eq('employer', slip.employer ?? '')
      .eq('pay_date', slip.payDate)
      .maybeSingle();
    if (existingError) {
      toast({
        title: 'Could not look up payslip',
        description: 'Please try again.',
        variant: 'destructive',
      });
      return 'failed';
    }
    const write = resolvePayslipWrite(slip, existing, new Set(payslips.map(p => p.id)));
    if (write.kind === 'conflict') {
      toast({
        title: 'Another payslip has that date and employer',
        description: 'Reload to see it, then edit that one instead.',
        variant: 'destructive',
      });
      return 'failed';
    }

    const { error } = await supabase.from('finance_payslips').upsert({
      id: write.id,
      profile_id: profileId,
      pay_date: slip.payDate,
      employer: slip.employer ?? '',
      gross: slip.gross,
      income_tax: slip.incomeTax,
      national_insurance: slip.nationalInsurance,
      pension_employee: slip.pensionEmployee,
      pension_employer: slip.pensionEmployer,
      student_loan: slip.studentLoan,
      other_deductions: slip.otherDeductions,
      net: slip.net,
      storage_path: write.storagePath,
      notes: write.notes,
      lines: write.lines as unknown as never,
      updated_at: new Date().toISOString(),
    // An ID is immutable once persisted; the natural-key lookup above chooses
    // it and the primary-key upsert updates the row safely.
    }, { onConflict: 'id' });
    if (error) {
      const unknown = isRestTimeout(error);
      toast({
        title: 'Could not save payslip',
        description: unknown ? 'The database did not answer in time. Reload before trying again.' : 'Please try again.',
        variant: 'destructive',
      });
      return unknown ? 'unknown' : 'failed';
    }
    if (refresh) await fetchPayslips(profileId);
    return 'saved';
  };

  // A report can back several scores. An unreadable reference list is not empty.
  const removeUnusedDocument = async (path: string) => {
    if (!isAdmin || !profileId || profileId !== currentProfileRef.current || !path.startsWith(`${profileId}/`)) return;
    try {
      const [scores, slips] = await Promise.all([
        supabase.from('finance_credit_scores').select('id').eq('storage_path', path).limit(1),
        supabase.from('finance_payslips').select('id').eq('storage_path', path).limit(1),
      ]);
      if (!scores.error && !slips.error && scores.data?.length === 0 && slips.data?.length === 0) {
        await deleteFinanceDocument(path);
      }
    } catch {
      // The row has already committed. Leave cleanup to document reconciliation.
      console.warn('Could not verify document cleanup');
    }
  };

  const deletePayslip = async (id: string): Promise<boolean> => {
    if (!isAdmin || !profileId) return false;
    const { data, error } = await supabase.from('finance_payslips').delete()
      .eq('id', id).eq('profile_id', profileId).select('id').single();
    if (error || data?.id !== id) {
      toast({
        title: 'Could not delete payslip',
        description: 'Please try again.',
        variant: 'destructive',
      });
      return false;
    }
    // The foreign key removes its confirmation too. Refresh both local views
    // so its old transaction is immediately eligible for another review.
    await Promise.all([fetchPayslips(profileId), fetchPayslipReconciliations(profileId), fetchPayslipReimbursementLinks(profileId)]);
    return true;
  };

  const savePayslipReconciliations = async (links: readonly PayslipTransactionLink[]): Promise<boolean> => {
    if (!isAdmin || !profileId || links.length === 0) return false;
    const confirmedAt = new Date().toISOString();
    /* A plain insert, not an upsert: every payslip offered here is believed
       unlinked. A conflict means another tab or device linked the payslip or
       the transaction first, so it fails and the refetch below shows that
       link, rather than overwriting one a person confirmed. */
    const { error } = await supabase
      .from('finance_payslip_transaction_reconciliations')
      .insert(links.map(link => ({
        profile_id: profileId,
        payslip_id: link.payslipId,
        transaction_id: link.transactionId,
        confirmed_at: confirmedAt,
      })));
    if (error) {
      await fetchPayslipReconciliations(profileId);
      toast({
        title: links.length === 1 ? 'Could not link bank payment' : 'Could not link bank payments',
        description: 'Please try again.',
        variant: 'destructive',
      });
      return false;
    }
    await fetchPayslipReconciliations(profileId);
    toast({ title: links.length === 1 ? 'Bank payment linked' : `${links.length} bank payments linked` });
    return true;
  };

  const savePayslipReconciliation = (payslipId: string, transactionId: string): Promise<boolean> =>
    savePayslipReconciliations([{ payslipId, transactionId }]);

  const deletePayslipReconciliation = async (payslipId: string): Promise<boolean> => {
    if (!isAdmin || !profileId) return false;
    const { error } = await supabase
      .from('finance_payslip_transaction_reconciliations')
      .delete()
      .eq('profile_id', profileId)
      .eq('payslip_id', payslipId);
    if (error) {
      toast({
        title: 'Could not unlink bank payment',
        description: 'Please try again.',
        variant: 'destructive',
      });
      return false;
    }
    await fetchPayslipReconciliations(profileId);
    toast({ title: 'Bank payment unlinked' });
    return true;
  };

  const savePayslipReimbursementLink = async (payslipId: string, lineIndex: number, transactionId: string): Promise<boolean> => {
    if (!isAdmin || !profileId) return false;
    const payslip = payslips.find(item => item.id === payslipId);
    const line = payslip?.lines?.[lineIndex];
    const transaction = mockTransactions.find(item => item.id === transactionId);
    if (!payslip || !line || !transaction || !findPayslipReimbursementCandidates(payslip, [transaction])
      .some(candidate => candidate.lineIndex === lineIndex && candidate.transactionId === transactionId)) return false;
    const { error } = await supabase.from('finance_payslip_reimbursement_links').insert({
      profile_id: profileId,
      payslip_id: payslipId,
      line_index: lineIndex,
      line_label: line.label,
      line_amount: line.amount,
      transaction_id: transactionId,
    });
    if (error) {
      await fetchPayslipReimbursementLinks(profileId);
      toast({ title: 'Could not confirm reimbursement', description: 'Please try again.', variant: 'destructive' });
      return false;
    }
    await fetchPayslipReimbursementLinks(profileId);
    toast({ title: 'Card expense linked to reimbursement' });
    return true;
  };

  const deletePayslipReimbursementLink = async (id: string): Promise<boolean> => {
    if (!isAdmin || !profileId) return false;
    const { error } = await supabase.from('finance_payslip_reimbursement_links').delete().eq('id', id).eq('profile_id', profileId);
    if (error) {
      toast({ title: 'Could not unlink reimbursement', description: 'Please try again.', variant: 'destructive' });
      return false;
    }
    await fetchPayslipReimbursementLinks(profileId);
    toast({ title: 'Reimbursement unlinked' });
    return true;
  };

  const saveTransferLink = async (
    outflowTransactionId: string,
    inflowTransactionId: string,
  ): Promise<boolean> => {
    if (!isAdmin || !profileId) return false;
    /* onConflict names the composite unique index exactly. The single-column
       form is what broke the payslip confirm above with Postgres 42P10, after
       a later migration made that index profile-scoped. */
    const link: StoredTransferLink = {
      id: `transfer_link_${outflowTransactionId}_${inflowTransactionId}`,
      outflowTransactionId,
      inflowTransactionId,
      confirmedAt: new Date().toISOString(),
    };
    const { error } = await supabase
      .from('finance_transfer_links')
      .upsert({
        id: link.id,
        profile_id: profileId,
        outflow_transaction_id: outflowTransactionId,
        inflow_transaction_id: inflowTransactionId,
        confirmed_at: link.confirmedAt,
      }, { onConflict: 'profile_id,outflow_transaction_id' });
    if (error) {
      toast({
        title: 'Could not mark as a transfer',
        description: 'Please try again.',
        variant: 'destructive',
      });
      return false;
    }
    // Each side has one link, so this one replaces any that either had.
    showSavedChange('transfer_links', () => setTransferLinks(prev => [...prev.filter(l => l.outflowTransactionId !== outflowTransactionId && l.inflowTransactionId !== inflowTransactionId), link]), fetchTransferLinks);
    toast({ title: 'Marked as an internal transfer' });
    return true;
  };

  const deleteTransferLink = async (id: string): Promise<boolean> => {
    if (!isAdmin || !profileId) return false;
    const { error } = await supabase
      .from('finance_transfer_links')
      .delete()
      .eq('profile_id', profileId)
      .eq('id', id);
    if (error) {
      toast({
        title: 'Could not undo the transfer link',
        description: 'Please try again.',
        variant: 'destructive',
      });
      return false;
    }
    showSavedChange('transfer_links', () => setTransferLinks(prev => prev.filter(l => l.id !== id)), fetchTransferLinks);
    toast({ title: 'No longer counted as a transfer' });
    return true;
  };

  const saveTransactionNettings = async (
    matches: readonly { parentTransactionId: string; inflowTransactionId: string }[],
    kind: TransactionNettingKind = 'refund',
  ): Promise<boolean> => {
    if (!isAdmin || !profileId || !transactionNettingAvailable || profileId !== currentProfileRef.current) return false;
    const byInflow = new Map(matches.map(m => [m.inflowTransactionId, m.parentTransactionId]));
    const saved = Array.from(byInflow, ([inflowTransactionId, parentTransactionId]): StoredTransactionNetting => ({
      id: `tx_netting_${parentTransactionId}_${inflowTransactionId}`,
      parentTransactionId,
      inflowTransactionId,
      kind,
      createdAt: new Date().toISOString(),
    }));
    const { error } = await supabase
      .from('finance_transaction_netting')
      .upsert(saved.map(n => ({
        id: n.id,
        profile_id: profileId,
        parent_transaction_id: n.parentTransactionId,
        inflow_transaction_id: n.inflowTransactionId,
        kind,
      })), { onConflict: 'profile_id,inflow_transaction_id' });
    if (profileId !== currentProfileRef.current) return false;
    if (error) {
      // It may still have saved, so the list is read back rather than assumed.
      await rereadAfterSave('transaction_netting', fetchTransactionNetting);
      toast({ title: 'Could not confirm transaction matches', description: 'Check the refreshed matches before retrying.', variant: 'destructive' });
      return false;
    }
    showSavedChange('transaction_netting', () => setTransactionNetting(prev => [...prev.filter(n => !byInflow.has(n.inflowTransactionId)), ...saved]), fetchTransactionNetting);
    toast({ title: byInflow.size > 1 ? `${byInflow.size} ${kind === 'refund' ? 'refunds' : 'reimbursements'} matched` : kind === 'refund' ? 'Matched as a refund' : 'Linked as a reimbursement' });
    return true;
  };

  const saveTransactionNetting = (parentTransactionId: string, inflowTransactionId: string, kind?: TransactionNettingKind) =>
    saveTransactionNettings([{ parentTransactionId, inflowTransactionId }], kind);

  const deleteTransactionNetting = async (id: string): Promise<boolean> => {
    if (!isAdmin || !profileId) return false;
    const { error } = await supabase
      .from('finance_transaction_netting')
      .delete()
      .eq('profile_id', profileId)
      .eq('id', id);
    if (error) {
      toast({
        title: 'Could not undo the refund match',
        description: 'Please try again.',
        variant: 'destructive',
      });
      return false;
    }
    showSavedChange('transaction_netting', () => setTransactionNetting(prev => prev.filter(n => n.id !== id)), fetchTransactionNetting);
    toast({ title: 'Refund match removed' });
    return true;
  };

  /** Replaces a payment's parts in one step; no parts puts it back under its own category. */
  const savePaymentSplit = async (transactionId: string, parts: readonly SplitPart[]): Promise<boolean> => {
    if (!isAdmin || !profileId || !splitsAvailable || profileId !== currentProfileRef.current) return false;
    // The database checks the parts against the payment it holds, so an amount just edited goes first.
    for (const flush of beforeLoadFlushesRef.current) flush();
    await Promise.all(saveChains.values());
    if (profileId !== currentProfileRef.current) return false;
    const { error } = await supabase.rpc('save_finance_transaction_split', {
      p_profile_id: profileId,
      p_transaction_id: transactionId,
      p_parts: parts.map(part => ({ category: part.category.trim(), amount: part.amount })),
    });
    if (profileId !== currentProfileRef.current) return false;
    if (error) {
      // It may still have saved, so the list is read back rather than assumed.
      await rereadAfterSave('transaction_splits', fetchTransactionSplits);
      toast({ title: 'Could not save the split', description: 'Check the payment, then try again.', variant: 'destructive' });
      return false;
    }
    showSavedChange('transaction_splits', () => setStoredSplits(prev => [
      ...prev.filter(part => part.transactionId !== transactionId),
      ...parts.map((part, index) => ({ transactionId, position: index + 1, category: part.category.trim(), amount: part.amount })),
    ]), fetchTransactionSplits);
    toast({ title: parts.length > 0 ? `Split into ${parts.length} parts` : 'Split removed' });
    return true;
  };

  const showDismissedChange = (change: (list: Set<string>) => void) =>
    showSavedChange('dismissed_suggestions', () => setDismissedSuggestions(prev => {
      const next = new Set(prev);
      change(next);
      return next;
    }), fetchDismissedSuggestions);

  const dismissSuggestions = async (fingerprints: readonly string[]): Promise<boolean> => {
    if (!isAdmin || !profileId || fingerprints.length === 0) return false;
    const rows = fingerprints.map(fingerprint => ({
      id: `dismiss_${profileId}_${fingerprint}`,
      profile_id: profileId,
      fingerprint,
    }));
    const { error } = await supabase
      .from('finance_dismissed_suggestions')
      .upsert(rows, { onConflict: 'profile_id,fingerprint' });
    if (error) {
      toast({
        title: 'Could not dismiss suggestion',
        description: 'Please try again.',
        variant: 'destructive',
      });
      return false;
    }
    showDismissedChange(list => fingerprints.forEach(fp => list.add(fp)));
    return true;
  };

  const dismissSuggestion = async (fingerprint: string): Promise<boolean> =>
    dismissSuggestions([fingerprint]);

  const restoreSuggestion = async (fingerprint: string, done = 'Back in suggestions'): Promise<boolean> => {
    if (!isAdmin || !profileId) return false;
    const { error } = await supabase
      .from('finance_dismissed_suggestions')
      .delete()
      .eq('profile_id', profileId)
      .eq('fingerprint', fingerprint);
    if (error) {
      toast({
        title: 'Could not bring it back',
        description: 'Please try again.',
        variant: 'destructive',
      });
      return false;
    }
    showDismissedChange(list => list.delete(fingerprint));
    toast({ title: done });
    return true;
  };

  const dismissTransferPair = async (
    outflowTransactionId: string,
    inflowTransactionId: string,
  ): Promise<boolean> => {
    if (!isAdmin || !profileId) return false;
    // onConflict matches idx_finance_transfer_dismissals_profile_pair exactly.
    const dismissal: StoredTransferDismissal = {
      id: `transfer_dismissal_${outflowTransactionId}_${inflowTransactionId}`,
      outflowTransactionId,
      inflowTransactionId,
      dismissedAt: new Date().toISOString(),
    };
    const { error } = await supabase
      .from('finance_transfer_dismissals')
      .upsert({
        id: dismissal.id,
        profile_id: profileId,
        outflow_transaction_id: outflowTransactionId,
        inflow_transaction_id: inflowTransactionId,
        dismissed_at: dismissal.dismissedAt,
      }, { onConflict: 'profile_id,outflow_transaction_id,inflow_transaction_id' });
    if (error) {
      toast({
        title: 'Could not dismiss the pair',
        description: 'Please try again.',
        variant: 'destructive',
      });
      return false;
    }
    showSavedChange('transfer_dismissals', () => setTransferDismissals(prev => [...prev.filter(d => d.id !== dismissal.id), dismissal]), fetchTransferDismissals);
    toast({ title: 'Pair dismissed' });
    return true;
  };

  const decideTransferSingleLeg = async (
    transactionId: string | readonly string[],
    verdict: SingleLegVerdict,
  ): Promise<boolean> => {
    if (!isAdmin || !profileId) return false;
    const ids = new Set(typeof transactionId === 'string' ? [transactionId] : transactionId);
    // onConflict matches idx_finance_transfer_single_legs_profile_transaction.
    const decidedAt = new Date().toISOString();
    const decisions = [...ids].map((id): StoredSingleLegDecision => ({ id: `transfer_single_${id}`, transactionId: id, verdict, decidedAt }));
    const { error } = await supabase
      .from('finance_transfer_single_legs')
      .upsert(
        decisions.map(({ id, transactionId: transaction_id }) => ({ id, profile_id: profileId, transaction_id, verdict, decided_at: decidedAt })),
        { onConflict: 'profile_id,transaction_id' },
      );
    if (error) {
      toast({
        title: 'Could not save that',
        description: 'Please try again.',
        variant: 'destructive',
      });
      return false;
    }
    showSavedChange('transfer_single_legs', () => setTransferSingleLegs(prev => [...prev.filter(d => !ids.has(d.transactionId)), ...decisions]), fetchTransferSingleLegs);
    toast({
      title: verdict === 'internal'
        ? 'Counted as a move between your own accounts'
        : 'Counted as real spending or income',
    });
    return true;
  };

  const undoTransferSingleLeg = async (id: string): Promise<boolean> => {
    if (!isAdmin || !profileId) return false;
    const { error } = await supabase
      .from('finance_transfer_single_legs')
      .delete()
      .eq('profile_id', profileId)
      .eq('id', id);
    if (error) {
      toast({
        title: 'Could not undo that',
        description: 'Please try again.',
        variant: 'destructive',
      });
      return false;
    }
    showSavedChange('transfer_single_legs', () => setTransferSingleLegs(prev => prev.filter(d => d.id !== id)), fetchTransferSingleLegs);
    toast({ title: 'Back up for review' });
    return true;
  };

  const restoreTransferPair = async (id: string): Promise<boolean> => {
    if (!isAdmin || !profileId) return false;
    const { error } = await supabase
      .from('finance_transfer_dismissals')
      .delete()
      .eq('profile_id', profileId)
      .eq('id', id);
    if (error) {
      toast({
        title: 'Could not restore the pair',
        description: 'Please try again.',
        variant: 'destructive',
      });
      return false;
    }
    showSavedChange('transfer_dismissals', () => setTransferDismissals(prev => prev.filter(d => d.id !== id)), fetchTransferDismissals);
    toast({ title: 'Pair restored for review' });
    return true;
  };

  const deleteTransfer = async (id: string) => {
    if (!isAdmin) return;
    const { error } = await supabase.from('finance_profile_transfers').delete().eq('id', id);
    if (error) {
      toast({ title: 'Could not delete transfer', description: error.message, variant: 'destructive' });
      return;
    }
    await fetchTransfers(profileId);
  };

  return {
    saveTransfer, saveStudentLoanRate, deleteStudentLoanRate, savePayslip, removeUnusedDocument,
    deletePayslip, savePayslipReconciliations, savePayslipReconciliation, deletePayslipReconciliation,
    savePayslipReimbursementLink, deletePayslipReimbursementLink, saveTransferLink, deleteTransferLink,
    saveTransactionNettings, saveTransactionNetting, deleteTransactionNetting, savePaymentSplit,
    dismissSuggestions, dismissSuggestion, restoreSuggestion, dismissTransferPair, decideTransferSingleLeg,
    undoTransferSingleLeg, restoreTransferPair, deleteTransfer,
  };
}
