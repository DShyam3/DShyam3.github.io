/**
 * The lists read beside the main load, one function each. Every read drops an
 * answer that is late or for another profile, and reports a failure by name.
 */
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { isMissingRelation, selectAllPages } from '@/integrations/supabase/select-all-pages';
import type {
  Payslip,
  PayslipLine,
  PayslipReimbursementLink,
  PayslipTransactionReconciliation,
  ProfileTransfer,
  StoredTransactionNetting,
} from '@/lib/finance';
import type {
  SingleLegVerdict,
  StoredSingleLegDecision,
  StoredTransferDismissal,
  StoredTransferLink,
} from '@/lib/finance/transfer-detection';
import type { StoredSplitPart } from '@/lib/finance/tx-splits';
import type { StoredStudentLoanRate } from './finance-data-helpers';
import type { createReadOrder } from './unloaded-tables';

type Setter<T> = Dispatch<SetStateAction<T>>;

interface ListReadsContext {
  isAdmin: boolean;
  sideReadOrderRef: MutableRefObject<ReturnType<typeof createReadOrder>>;
  currentProfileRef: MutableRefObject<string | null>;
  studentLoanRatesLoadedRef: MutableRefObject<boolean>;
  sideReadFailed: (list: string, forProfile: string, clear: () => void) => void;
  sideReadLoaded: (list: string, forProfile: string, read: number) => void;
  setTransfers: Setter<ProfileTransfer[]>;
  setPayslips: Setter<Payslip[]>;
  setStudentLoanRates: Setter<StoredStudentLoanRate[]>;
  setPayslipReconciliations: Setter<PayslipTransactionReconciliation[]>;
  setPayslipReimbursementLinks: Setter<PayslipReimbursementLink[]>;
  setPayslipReimbursementsAvailable: Setter<boolean>;
  setTransferLinks: Setter<StoredTransferLink[]>;
  setTransactionNetting: Setter<StoredTransactionNetting[]>;
  setTransactionNettingAvailable: Setter<boolean>;
  setStoredSplits: Setter<StoredSplitPart[]>;
  setSplitsAvailable: Setter<boolean>;
  setDismissedSuggestions: Setter<ReadonlySet<string>>;
  setTransferDismissals: Setter<StoredTransferDismissal[]>;
  setTransferSingleLegs: Setter<StoredSingleLegDecision[]>;
  setNetWorthHistory: Setter<{ capturedOn: string; netWorth: number; assets: number; liabilities: number }[]>;
}

export function createListReads({
  isAdmin, sideReadOrderRef, currentProfileRef, studentLoanRatesLoadedRef, sideReadFailed, sideReadLoaded,
  setTransfers, setPayslips, setStudentLoanRates, setPayslipReconciliations, setPayslipReimbursementLinks,
  setPayslipReimbursementsAvailable, setTransferLinks, setTransactionNetting,
  setTransactionNettingAvailable, setStoredSplits, setSplitsAvailable, setDismissedSuggestions,
  setTransferDismissals, setTransferSingleLegs, setNetWorthHistory,
}: ListReadsContext) {
  const fetchTransfers = async (forProfile: string | null) => {
    if (!isAdmin || !forProfile) return;
    const read = sideReadOrderRef.current.start();
    const { data, error } = await selectAllPages((from, to) => supabase
      .from('finance_profile_transfers')
      .select('id, from_profile_id, to_profile_id, from_transaction_id, to_transaction_id, amount, date, note', { count: 'exact' })
      .or(`from_profile_id.eq.${forProfile},to_profile_id.eq.${forProfile}`)
      .order('date', { ascending: false })
      .order('id', { ascending: true })
      .range(from, to), row => row.id);
    // Dropped if the switcher moved on while this read was in flight.
    if (forProfile !== currentProfileRef.current || sideReadOrderRef.current.isOld('transfers', read)) return;
    if (error) {
      console.warn('transfers unavailable', error.message);
      sideReadFailed('transfers', forProfile, () => setTransfers([]));
      return;
    }
    sideReadLoaded('transfers', forProfile, read);
    setTransfers(
      (data ?? []).map(r => ({
        id: r.id,
        fromProfileId: r.from_profile_id,
        toProfileId: r.to_profile_id,
        fromTransactionId: r.from_transaction_id,
        toTransactionId: r.to_transaction_id,
        amount: Number(r.amount),
        date: r.date,
        note: r.note ?? undefined,
      })),
    );
  };

  /* ---- Payslips (7.7) ---------------------------------------------------
     Their own table rather than part of the big fetch: they are captured a
     handful of times a year. */
  const fetchPayslips = async (forProfile: string | null) => {
    if (!isAdmin || !forProfile) {
      setPayslips([]);
      return;
    }
    const read = sideReadOrderRef.current.start();
    const { data, error } = await selectAllPages((from, to) => supabase
      .from('finance_payslips')
      .select('id, pay_date, employer, gross, income_tax, national_insurance, pension_employee, pension_employer, student_loan, other_deductions, net, storage_path, notes, lines', { count: 'exact' })
      .eq('profile_id', forProfile)
      .order('pay_date', { ascending: false })
      .order('id', { ascending: true })
      .range(from, to), row => row.id);
    // Dropped if the switcher moved on while this read was in flight.
    if (forProfile !== currentProfileRef.current || sideReadOrderRef.current.isOld('payslips', read)) return;
    if (error) {
      console.warn('payslips unavailable', error.message);
      sideReadFailed('payslips', forProfile, () => setPayslips([]));
      return;
    }
    sideReadLoaded('payslips', forProfile, read);
    setPayslips((data ?? []).map(r => ({
      id: r.id,
      payDate: r.pay_date,
      employer: r.employer || undefined,
      gross: Number(r.gross),
      incomeTax: Number(r.income_tax),
      nationalInsurance: Number(r.national_insurance),
      pensionEmployee: Number(r.pension_employee),
      pensionEmployer: Number(r.pension_employer),
      studentLoan: Number(r.student_loan),
      otherDeductions: Number(r.other_deductions),
      net: Number(r.net),
      storagePath: r.storage_path ?? undefined,
      notes: r.notes ?? undefined,
      lines: Array.isArray(r.lines) ? (r.lines as unknown as PayslipLine[]) : [],
    })));
  };
  const fetchStudentLoanRates = async () => {
    if (!isAdmin) return;
    const read = sideReadOrderRef.current.start();
    const { data, error } = await supabase
      .from('finance_student_loan_rates')
      .select('id, is_default, effective_from, rpi_percent, cap_percent, plan2_lower_threshold, plan2_upper_threshold, bank_rate_percent, source')
      .order('effective_from', { ascending: true });
    if (sideReadOrderRef.current.isOld('student_loan_rates', read)) return;
    // Shared rows, so they suit whichever profile is on screen by now.
    const shownFor = currentProfileRef.current;
    if (error) {
      console.warn('student loan rates unavailable', error.message);
      if (shownFor && !studentLoanRatesLoadedRef.current) sideReadFailed('student_loan_rates', shownFor, () => {});
      return;
    }
    const rows = (data ?? []).map(r => ({
      id: r.id,
      isDefault: r.is_default,
      source: r.source ?? undefined,
      effectiveFrom: r.effective_from,
      rpi: Number(r.rpi_percent),
      rateCap: r.cap_percent === null ? null : Number(r.cap_percent),
      plan2LowerThreshold: r.plan2_lower_threshold === null ? null : Number(r.plan2_lower_threshold),
      plan2UpperThreshold: r.plan2_upper_threshold === null ? null : Number(r.plan2_upper_threshold),
      bankRate: r.bank_rate_percent === null ? null : Number(r.bank_rate_percent),
    }));
    // A row you entered for a date replaces the shipped row for the same date.
    const own = new Set(rows.filter(r => !r.isDefault).map(r => r.effectiveFrom));
    studentLoanRatesLoadedRef.current = true;
    if (shownFor) sideReadLoaded('student_loan_rates', shownFor, read);
    setStudentLoanRates(rows.filter(r => !r.isDefault || !own.has(r.effectiveFrom)));
  };

  /* ---- Payslip ↔ bank payment confirmations (7.8) ----------------------
     Suggestions stay local and are computed from rows. This small table is
     intentionally only the explicit confirmation, so a weak bank reference
     can never silently become a financial fact. */
  const fetchPayslipReconciliations = async (forProfile: string | null) => {
    if (!isAdmin || !forProfile) {
      setPayslipReconciliations([]);
      return;
    }
    const read = sideReadOrderRef.current.start();
    const { data, error } = await selectAllPages((from, to) => supabase
      .from('finance_payslip_transaction_reconciliations')
      .select('id, payslip_id, transaction_id, confirmed_at', { count: 'exact' })
      .eq('profile_id', forProfile)
      .order('confirmed_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to), row => row.id);
    // Dropped if the switcher moved on while this read was in flight.
    if (forProfile !== currentProfileRef.current || sideReadOrderRef.current.isOld('payslip_reconciliations', read)) return;
    if (error) {
      console.warn('payslip reconciliations unavailable');
      sideReadFailed('payslip_reconciliations', forProfile, () => setPayslipReconciliations([]));
      return;
    }
    sideReadLoaded('payslip_reconciliations', forProfile, read);
    setPayslipReconciliations((data ?? []).map(row => ({
      id: row.id,
      payslipId: row.payslip_id,
      transactionId: row.transaction_id,
      confirmedAt: row.confirmed_at,
    })));
  };

  const fetchPayslipReimbursementLinks = async (forProfile: string | null) => {
    if (!isAdmin || !forProfile) {
      setPayslipReimbursementLinks([]);
      setPayslipReimbursementsAvailable(false);
      return;
    }
    setPayslipReimbursementsAvailable(false);
    const read = sideReadOrderRef.current.start();
    const { data, error } = await selectAllPages((from, to) => supabase
      .from('finance_payslip_reimbursement_links')
      .select('id, payslip_id, line_index, line_label, line_amount, transaction_id, confirmed_at', { count: 'exact' })
      .eq('profile_id', forProfile)
      .order('confirmed_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to), row => row.id);
    if (forProfile !== currentProfileRef.current || sideReadOrderRef.current.isOld('payslip_reimbursement_links', read)) return;
    if (error) {
      console.warn('payslip reimbursement links unavailable');
      setPayslipReimbursementsAvailable(false);
      sideReadFailed('payslip_reimbursement_links', forProfile, () => setPayslipReimbursementLinks([]));
      return;
    }
    sideReadLoaded('payslip_reimbursement_links', forProfile, read);
    setPayslipReimbursementsAvailable(true);
    setPayslipReimbursementLinks((data ?? []).map(row => ({
      id: row.id,
      payslipId: row.payslip_id,
      lineIndex: row.line_index,
      lineLabel: row.line_label,
      lineAmount: Number(row.line_amount),
      transactionId: row.transaction_id,
      confirmedAt: row.confirmed_at,
    })));
  };

  /* ---- Confirmed internal transfers -----------------------------------
     Money moved between the owner's own accounts is neither income nor
     spending, but in the ledger it looks exactly like both: a positive row
     leaving one account and a negative row arriving in another. Left alone
     it inflates every gross figure, and a round trip out to savings and
     back inflates both sides at once.

     `lib/finance/transfer-detection.ts` proposes the pairs; this table is
     only the confirmations, for the same reason the payslip table above is.
     An amount and a date agreeing is a coincidence often enough that acting
     on it unasked would reclassify real income as internal movement. */
  const fetchTransferLinks = async (forProfile: string | null) => {
    if (!isAdmin || !forProfile) {
      setTransferLinks([]);
      return;
    }
    const read = sideReadOrderRef.current.start();
    const { data, error } = await selectAllPages((from, to) => supabase
      .from('finance_transfer_links')
      .select('id, outflow_transaction_id, inflow_transaction_id, confirmed_at', { count: 'exact' })
      .eq('profile_id', forProfile)
      .order('confirmed_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to), row => row.id);
    // Dropped if the switcher moved on while this read was in flight.
    if (forProfile !== currentProfileRef.current || sideReadOrderRef.current.isOld('transfer_links', read)) return;
    if (error) {
      console.warn('transfer links unavailable');
      sideReadFailed('transfer_links', forProfile, () => setTransferLinks([]));
      return;
    }
    sideReadLoaded('transfer_links', forProfile, read);
    setTransferLinks((data ?? []).map((row: {
      id: string;
      outflow_transaction_id: string;
      inflow_transaction_id: string;
      confirmed_at: string;
    }) => ({
      id: row.id,
      outflowTransactionId: row.outflow_transaction_id,
      inflowTransactionId: row.inflow_transaction_id,
      confirmedAt: row.confirmed_at,
    })));
  };

  const fetchTransactionNetting = async (forProfile: string | null) => {
    if (!isAdmin || !forProfile) {
      setTransactionNetting([]);
      setTransactionNettingAvailable(false);
      return;
    }
    const read = sideReadOrderRef.current.start();
    const { data, error } = await selectAllPages((from, to) => supabase
      .from('finance_transaction_netting')
      .select('id, parent_transaction_id, inflow_transaction_id, kind, created_at', { count: 'exact' })
      .eq('profile_id', forProfile)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to), row => row.id);
    if (forProfile !== currentProfileRef.current || sideReadOrderRef.current.isOld('transaction_netting', read)) return;
    if (error) {
      const clear = () => {
        setTransactionNetting([]);
        setTransactionNettingAvailable(false);
      };
      // With no table yet, no refund was ever matched, so nothing is missing.
      if (isMissingRelation(error)) {
        clear();
        sideReadLoaded('transaction_netting', forProfile, read);
      } else sideReadFailed('transaction_netting', forProfile, clear);
      return;
    }
    sideReadLoaded('transaction_netting', forProfile, read);
    setTransactionNettingAvailable(true);
    setTransactionNetting((data ?? []).map(row => ({
      id: row.id,
      parentTransactionId: row.parent_transaction_id,
      inflowTransactionId: row.inflow_transaction_id,
      kind: row.kind === 'reimbursement' ? 'reimbursement' : 'refund',
      createdAt: row.created_at,
    })));
  };

  const fetchTransactionSplits = async (forProfile: string | null) => {
    if (!isAdmin || !forProfile) {
      setStoredSplits([]);
      setSplitsAvailable(false);
      return;
    }
    const read = sideReadOrderRef.current.start();
    const { data, error } = await selectAllPages((from, to) => supabase
      .from('finance_transaction_splits')
      .select('id, transaction_id, position, category, amount', { count: 'exact' })
      .eq('profile_id', forProfile)
      .order('transaction_id', { ascending: true })
      .order('position', { ascending: true })
      .range(from, to), row => row.id);
    if (forProfile !== currentProfileRef.current || sideReadOrderRef.current.isOld('transaction_splits', read)) return;
    if (error) {
      const clear = () => {
        setStoredSplits([]);
        setSplitsAvailable(false);
      };
      // With no table yet, no payment was ever split, so nothing is missing.
      if (isMissingRelation(error)) {
        clear();
        sideReadLoaded('transaction_splits', forProfile, read);
      } else sideReadFailed('transaction_splits', forProfile, clear);
      return;
    }
    sideReadLoaded('transaction_splits', forProfile, read);
    setSplitsAvailable(true);
    setStoredSplits((data ?? []).map(row => ({
      transactionId: row.transaction_id,
      position: row.position,
      category: row.category,
      amount: Number(row.amount),
    })));
  };

  const fetchDismissedSuggestions = async (forProfile: string | null) => {
    if (!isAdmin || !forProfile) {
      setDismissedSuggestions(new Set());
      return;
    }
    const read = sideReadOrderRef.current.start();
    const { data, error } = await selectAllPages((from, to) => supabase
      .from('finance_dismissed_suggestions')
      .select('id, fingerprint', { count: 'exact' })
      .eq('profile_id', forProfile)
      .order('id', { ascending: true })
      .range(from, to), row => row.id);
    if (forProfile !== currentProfileRef.current || sideReadOrderRef.current.isOld('dismissed_suggestions', read)) return;
    if (error) {
      sideReadFailed('dismissed_suggestions', forProfile, () => setDismissedSuggestions(new Set()));
      return;
    }
    sideReadLoaded('dismissed_suggestions', forProfile, read);
    setDismissedSuggestions(new Set((data ?? []).map(row => row.fingerprint)));
  };

  /* Pairs a person has said are not transfers. Detection leaves a likely pair
     out of totals unless it is named here, so a failed read is flagged. */
  const fetchTransferDismissals = async (forProfile: string | null) => {
    if (!isAdmin || !forProfile) {
      setTransferDismissals([]);
      return;
    }
    const read = sideReadOrderRef.current.start();
    const { data, error } = await selectAllPages((from, to) => supabase
      .from('finance_transfer_dismissals')
      .select('id, outflow_transaction_id, inflow_transaction_id, dismissed_at', { count: 'exact' })
      .eq('profile_id', forProfile)
      .order('dismissed_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to), row => row.id);
    // Dropped if the switcher moved on while this read was in flight.
    if (forProfile !== currentProfileRef.current || sideReadOrderRef.current.isOld('transfer_dismissals', read)) return;
    if (error) {
      console.warn('transfer dismissals unavailable');
      sideReadFailed('transfer_dismissals', forProfile, () => setTransferDismissals([]));
      return;
    }
    sideReadLoaded('transfer_dismissals', forProfile, read);
    setTransferDismissals((data ?? []).map((row: {
      id: string;
      outflow_transaction_id: string;
      inflow_transaction_id: string;
      dismissed_at: string;
    }) => ({
      id: row.id,
      outflowTransactionId: row.outflow_transaction_id,
      inflowTransactionId: row.inflow_transaction_id,
      dismissedAt: row.dismissed_at,
    })));
  };

  const fetchTransferSingleLegs = async (forProfile: string | null) => {
    if (!isAdmin || !forProfile) {
      setTransferSingleLegs([]);
      return;
    }
    const read = sideReadOrderRef.current.start();
    const { data, error } = await selectAllPages((from, to) => supabase
      .from('finance_transfer_single_legs')
      .select('id, transaction_id, verdict, decided_at', { count: 'exact' })
      .eq('profile_id', forProfile)
      .order('decided_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to), row => row.id);
    // Dropped if the switcher moved on while this read was in flight.
    if (forProfile !== currentProfileRef.current || sideReadOrderRef.current.isOld('transfer_single_legs', read)) return;
    if (error) {
      console.warn('single-leg transfer decisions unavailable');
      sideReadFailed('transfer_single_legs', forProfile, () => setTransferSingleLegs([]));
      return;
    }
    sideReadLoaded('transfer_single_legs', forProfile, read);
    setTransferSingleLegs((data ?? []).map((row: {
      id: string;
      transaction_id: string;
      verdict: SingleLegVerdict;
      decided_at: string;
    }) => ({
      id: row.id,
      transactionId: row.transaction_id,
      verdict: row.verdict,
      decidedAt: row.decided_at,
    })));
  };

  const fetchNetWorthHistory = async (forProfile: string | null) => {
    if (!isAdmin || !forProfile) return;
    // Keyed by day: the column list carries no id, and a profile has one
    // snapshot per day (idx_finance_net_worth_snapshots_day).
    const read = sideReadOrderRef.current.start();
    const { data, error } = await selectAllPages((from, to) => supabase
      .from('finance_net_worth_snapshots')
      .select('captured_on, net_worth, assets, liabilities', { count: 'exact' })
      .eq('profile_id', forProfile)
      .order('captured_on', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to), row => row.captured_on);
    // Dropped if the switcher moved on while this read was in flight.
    if (forProfile !== currentProfileRef.current || sideReadOrderRef.current.isOld('net_worth_history', read)) return;
    if (error) {
      // A missing series is not worth a toast: every other figure on the page
      // is current state and still correct without it.
      console.warn('net worth history unavailable', error.message);
      sideReadFailed('net_worth_history', forProfile, () => setNetWorthHistory([]));
      return;
    }
    sideReadLoaded('net_worth_history', forProfile, read);
    setNetWorthHistory(
      (data ?? []).map(r => ({
        capturedOn: r.captured_on,
        netWorth: Number(r.net_worth),
        assets: Number(r.assets),
        liabilities: Number(r.liabilities),
      })),
    );
  };

  return {
    fetchTransfers, fetchPayslips, fetchStudentLoanRates, fetchPayslipReconciliations,
    fetchPayslipReimbursementLinks, fetchTransferLinks, fetchTransactionNetting, fetchTransactionSplits,
    fetchDismissedSuggestions, fetchTransferDismissals, fetchTransferSingleLegs, fetchNetWorthHistory,
  };
}
