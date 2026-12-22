import { financeLoad } from '@/lib/load-metrics';
import { toISODate } from '@/lib/finance/dates';
import { memo, Suspense, useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Link, Navigate, useLocation, useMatch, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { AppShell } from '@/components/layout/AppShell';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { FinanceDataProvider, useFinanceData } from './FinanceDataContext';
import { useFinanceTarget } from './FinanceSession';
import { useCoalescedSave } from './useCoalescedSave';
import {
  AccountsSurface,
  BudgetSurface,
  buildAddedRecurringBill,
  ActivityPage,
  BillsPage,
  CashFlowPage,
  TodaySurface,
  DebtsSurface,
  draftFromCandidate,
  ForecastSurface,
  MerchantsPage,
  ReviewPage,
  GoalsSurface,
  INITIAL_NEW_RECURRING,
  InvestmentsTab,
  mergeImportedHoldingsAndActivities,
  pathForTab,
  RetirementSurface,
  ScenariosSurface,
  sectionChunks,
  StudentLoanSurface,
  surfaceForTab,
  TAB_LABELS,
  tabFromPath,
  IncomeSurface,
  TransfersSurface,
  SURFACES,
  type SurfaceKey,
  type TabKey,
} from './finance-lazy-surfaces';
import { useTrueLayer } from './useTrueLayer';
import { announceTrueLayerLink, consumeTrueLayerConnectIntent, consumeTrueLayerOAuthState, TRUE_LAYER_CONNECT_PARAM, trueLayerReconnectId } from './truelayer-oauth';
import { useSpendingLedger } from './useSpendingLedger';
import { useRecurringEvidence } from './useRecurringEvidence';
import { detectRecurringPayments, candidateMatchesBill, isRecurringPaidForPeriod, assignPaidPeriod, tickRecurring, untickRecurring, payRecurringEarly, coverageAfterEdit, type PaidFields, type RecurringCandidate } from '@/lib/finance/recurring-detection';
import { useFinanceTotals } from './useFinanceTotals';
import { ProfileAvatar } from './components/ProfileAvatar';
import { FinanceBottomNav, FinanceSideNav, FinanceSubNav, type SubTab } from './components/FinanceNav';
import { HeadSlotsContext } from './next/PageHead';
import { useReviewLists } from './next/spending/useReviewLists';
import { INCOME_SUBTABS, INCOME_SUBTITLES, incomeSubFromPath, pathForIncome } from './next/income/paths';
import { FinanceSectionBoundary, FinanceSectionLoading } from './components/FinanceSectionBoundary';
import { Button } from '@/components/ui/button';
import { coversAllProfileData, describeTables, isSharedTable } from './unloaded-tables';
import { Eye, EyeOff, Loader2, Plus } from 'lucide-react';
import { useHiddenFigures } from './useHiddenFigures';
import type {
  BudgetCategory,
  InvestmentHolding,
  MockTransaction,
  RecurringBill,
} from '@/features/finance/finance-types';
import { AddRecurringDialog } from '@/features/finance/dialogs/AddRecurringDialog';
import { EditRecurringDialog } from '@/features/finance/dialogs/EditRecurringDialog';
import { TaxIncomeSettingsDialog } from '@/features/finance/dialogs/TaxIncomeSettingsDialog';
import { formatGBP } from '@/features/finance/utils/calculations';
import { BankSyncStatus } from '@/features/finance/components/BankSyncStatus';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import type {
  ImportedInvestmentActivity,
  ImportedInvestmentHolding,
  InvestmentImportProvider,
} from '@/lib/finance';

/** The line under each section's title. Today, Spending and Income & tax word their own. */
const SUBTITLES: Partial<Record<SurfaceKey, string>> = {
  wealth: 'What you own, less what you owe',
  plan: 'What you are saving for, and what comes next',
};

const dayFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

/**
 * The finance shell. Data comes from `FinanceDataProvider` below rather than
 * from local state, so the five surfaces can be split out of this file in 7.2c
 * without threading two dozen props through each of them.
 */
function FinanceView() {
  const {
    bankAccounts,
    budgetCategories,
    fetchSupabaseData,
    refreshAfterBankSync,
    investmentActivities,
    investmentHoldings,
    loadingDb,
    hasLoaded,
    profileId,
    profileLoadState,
    profileLoadError,
    retryProfiles,
    unloaded,
    retryUnloaded,
    recurringTemplates,
    allRecurrings: recurrings,
    recurringDataReady,
    saveDataToSupabase,
    currentLoadGenerations,
    registerBeforeLoadFlush,
    refreshIfStale,
    setBudgetCategories,
    setInvestmentHoldings,
    setInvestmentActivities,
    setMockTransactions,
    setProfileId,
    setRecurrings,
    profiles,
  } = useFinanceData();

  // The visible section comes from the URL, not from state: a surface is a
  // route (REHAUL_PLAN.md 7.C), so a view is linkable and the back button
  // works.
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [, surfaceSeg, sectionSeg] = pathname.split('/').slice(1);
  const activeTab = tabFromPath(surfaceSeg, sectionSeg);
  const activeSurface = surfaceForTab(activeTab);
  // A section is drawn only once the data is in, so its file is fetched beside
  // the data rather than after it. lazy() reports a download that fails.
  useEffect(() => {
    sectionChunks[activeTab]().catch(() => {});
  }, [activeTab]);
  const figures = useHiddenFigures();
  // The not-loaded notice disappears once a retry reads every table, taking
  // its focused button with it. Focus then goes to the notice's slot, which
  // stays mounted, rather than dropping to the page body.
  const unloadedSlotRef = useRef<HTMLDivElement>(null);
  const unloadedRetryFocusedRef = useRef(false);
  const [unloadedCleared, setUnloadedCleared] = useState(false);
  const unloadedCount = unloaded.length;
  useEffect(() => {
    if (unloadedCount > 0) {
      setUnloadedCleared(false);
      return;
    }
    if (!unloadedRetryFocusedRef.current) return;
    unloadedRetryFocusedRef.current = false;
    setUnloadedCleared(true);
    unloadedSlotRef.current?.focus();
  }, [unloadedCount]);
  // Named only with more than one profile, and only when something listed is
  // that profile's own: tax rates and other shared tables belong to none.
  const unloadedProfileName = profiles.length > 1 && unloaded.some(name => !isSharedTable(name))
    ? profiles.find(p => p.id === profileId)?.name ?? 'this profile'
    : null;
  const nothingLoaded = coversAllProfileData(unloaded);
  // The open page writes its own line and buttons into the header (PageHead).
  const [headSubtitle, setHeadSubtitle] = useState<HTMLElement | null>(null);
  const [headActions, setHeadActions] = useState<HTMLElement | null>(null);
  const headSlots = useMemo(() => ({ subtitle: headSubtitle, actions: headActions }), [headSubtitle, headActions]);
  const surface = SURFACES.find(s => s.key === activeSurface)!;
  const incomeSub = incomeSubFromPath(pathname);
  const review = useReviewLists(activeSurface === 'spending' && hasLoaded);
  const subTabs: SubTab[] = activeSurface === 'income'
    ? INCOME_SUBTABS.map(t => ({
        key: t.key || 'overview',
        label: t.label,
        to: pathForIncome(t.key),
        active: t.key === (incomeSub === 'breakdown' ? '' : incomeSub),
      }))
    : (surface.tabs as readonly TabKey[])
        .filter(tab => tab !== 'transfers' || profiles.length > 1 || activeTab === 'transfers')
        .map(tab => ({
          key: tab,
          label: tab === 'review' && review.total > 0 ? `${TAB_LABELS.review} · ${review.total}` : TAB_LABELS[tab],
          to: pathForTab(tab),
          active: tab === activeTab,
          onPointerEnter: () => { void sectionChunks[tab](); },
        }));

  // The provider outlives this view (FinanceSession), so a return visit finds
  // its rows already loaded. Re-read them behind the ones on screen if they
  // are older than the query cache's staleTime, as the rest of the site does.
  useEffect(() => {
    refreshIfStale(10 * 60_000);
    // Mount only: a return visit, not every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { isAdmin, isAuthLoading } = useAuth();
  const { toast } = useToast();
  const { askDelete, deleteDialog } = useDeleteConfirm();

  // The loads a list was built against are taken when it is scheduled, not
  // when it flushes: a refresh can land inside the coalesce window.
  const saveTransactionsSoon = useCoalescedSave<{ list: MockTransaction[]; builtAt: ReturnType<typeof currentLoadGenerations> }>(
    ({ list, builtAt }) => saveDataToSupabase('transactions', list, builtAt),
    { registerFlush: registerBeforeLoadFlush },
  );

  const updateTransactions = (list: MockTransaction[]) => {
    setMockTransactions(list);
    // Coalesced: the review queue runs on held keys, and each press rewrites the whole array.
    saveTransactionsSoon({ list, builtAt: currentLoadGenerations() });
  };

  // Connect/sync lives in a hook because both Home and Wealth offer it (7.2c-i).
  const {
    trueLayerStatus,
    isSyncingTrueLayer,
    syncAvailableAt,
    setIsConnectingTrueLayer,
    checkTrueLayerConnection,
    connectTrueLayer,
    syncTrueLayer,
    callTrueLayerEdgeFunction,
  } = useTrueLayer(refreshAfterBankSync);

  // Dynamic Budget Presets loaded from Supabase or Fallback

  const [isAddRecurringOpen, setIsAddRecurringOpen] = useState(false);
  const [addRecTemplate, setAddRecTemplate] = useState("scratch");
  const [isEditRecurringOpen, setIsEditRecurringOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  const [activeRecurring, setActiveRecurring] = useState<RecurringBill | null>(null);
  const [newRecurring, setNewRecurring] = useState<Omit<RecurringBill, 'id' | 'amount'> & { amount: number | ''; }>(() => ({
    ...INITIAL_NEW_RECURRING,
    dueMonth: new Date().getMonth() + 1,
  }));

  const [recurringBusy, setRecurringBusy] = useState(false);
  const recurringSaveLock = useRef(false);
  const recurringProfile = useRef(profileId);
  recurringProfile.current = profileId;
  const { ledger, exclusionsUnreliable } = useSpendingLedger();
  const todayISO = toISODate(new Date());
  const detectedRecurrings = useMemo(
    () => (activeTab === 'recurrings' && recurringDataReady && !exclusionsUnreliable)
      ? detectRecurringPayments(ledger, todayISO)
      : [],
    [activeTab, ledger, todayISO, recurringDataReady, exclusionsUnreliable],
  );
  const recurringCandidates = detectedRecurrings.filter(c => !recurrings.some(b => candidateMatchesBill(c, b)));
  // Scans the whole ledger once per bill, so it runs only for the tab that
  // shows it, and not again on every keystroke in the recurring dialogs.
  const paymentEvidence = useRecurringEvidence(activeTab === 'recurrings');
  useEffect(() => {
    setIsAddRecurringOpen(false);
    setIsEditRecurringOpen(false);
    setActiveRecurring(null);
  }, [profileId]);

  const reviewRecurringCandidate = (candidate: RecurringCandidate) => {
    setNewRecurring(draftFromCandidate(candidate));
    setAddRecTemplate('scratch');
    setIsAddRecurringOpen(true);
  };

  // A review records an obligation, never another debit against a bank balance.
  const persistRecurringReview = async (updated: RecurringBill[], budget?: BudgetCategory[]): Promise<boolean> => {
    if (recurringSaveLock.current) return false;
    if (loadingDb || !recurringDataReady) {
      toast({ title: 'Not saved', description: 'Recurring bills and transactions must finish loading before saving. Try reloading if the load failed.', variant: 'destructive' });
      return false;
    }
    recurringSaveLock.current = true;
    setRecurringBusy(true);
    const owner = profileId;
    try {
      if (budget) {
        if (!(await saveDataToSupabase('budget', budget)) || recurringProfile.current !== owner) return false;
        setBudgetCategories(budget);
      }
      const saved = await saveDataToSupabase('recurrings', updated);
      if (!saved || recurringProfile.current !== owner) return false;
      setRecurrings(updated);
      return true;
    } finally {
      recurringSaveLock.current = false;
      setRecurringBusy(false);
    }
  };
  const dismissRecurringCandidate = async (candidate: RecurringCandidate) => {
    if (recurrings.some(b => candidateMatchesBill(candidate, b))) return;
    await persistRecurringReview([...recurrings, {
      ...draftFromCandidate(candidate), id: crypto.randomUUID(), status: 'dismissed', lastPaidDate: undefined,
    }]);
  };

  // ==========================================
  // SYNC & FETCH EFFECT
  // ==========================================

  // Fetch all finance keys on mount
  const callbackProcessed = useRef(false);

  const handleTrueLayerCallback = async (code: string, state: string | null) => {
    if (callbackProcessed.current) return;
    callbackProcessed.current = true;
    setIsConnectingTrueLayer(true);
    try {
      if (!consumeTrueLayerOAuthState(window.localStorage, state)) {
        throw new Error('This bank-link request has expired or did not match. Please start again.');
      }

      const redirectUri = `${window.location.origin}/finance`;
      await callTrueLayerEdgeFunction('exchange_code', {
        code: code,
        redirect_uri: redirectUri,
        state,
      });

      // Before the sync, which can be a long history import: a tab closed
      // partway through still leaves the starting tab knowing the bank linked.
      announceTrueLayerLink('linked');
      toast({
        title: "Bank Linked Successfully",
        description: "Your bank has been connected. Initializing transaction sync...",
      });

      window.history.replaceState({}, document.title, window.location.pathname);
      await checkTrueLayerConnection();
      await syncTrueLayer();
      announceTrueLayerLink('synced');
    } catch (err: unknown) {
      console.error('Error in TrueLayer callback:', err);
      toast({
        title: "Verification Failed",
        description: err instanceof Error ? err.message : "Could not verify bank authentication code",
        variant: "destructive"
      });
      window.history.replaceState({}, document.title, window.location.pathname);
    } finally {
      setIsConnectingTrueLayer(false);
    }
  };

  useEffect(() => {
    if (!isAdmin) return;
    const urlParams = new URLSearchParams(window.location.search);
    const code = urlParams.get('code');
    if (code) {
      handleTrueLayerCallback(code, urlParams.get('state'));
    } else if (urlParams.has(TRUE_LAYER_CONNECT_PARAM)) {
      // A tab opened by "Connect Another Bank" or "Reconnect" (useTrueLayer). The parameter
      // goes through the router, so no later navigation brings it back, and
      // the link starts only when a tap in this browser asked for it.
      navigate(window.location.pathname, { replace: true });
      if (consumeTrueLayerConnectIntent(window.localStorage)) {
        void connectTrueLayer({ connectionId: trueLayerReconnectId(urlParams.get(TRUE_LAYER_CONNECT_PARAM)) });
      }
      else void checkTrueLayerConnection();
    } else if (urlParams.has('error') && urlParams.has('state')) {
      // Back from the bank without a code: cancelled there, or the link refused.
      consumeTrueLayerOAuthState(window.localStorage, urlParams.get('state'));
      navigate(window.location.pathname, { replace: true });
      toast({
        title: 'Bank not linked',
        description: 'The bank sign-in was cancelled or refused. Try again, or use Connect Another Bank and pick the bank.',
        variant: 'destructive',
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  // ==========================================
  // GENERAL CLOUD SAVE HELPER
  // ==========================================

  // ==========================================
  // CALCULATIONS / FORMULA LOGIC
  // ==========================================

  // Every shared derived figure, so no surface takes a prop for a number it
  // can derive itself (7.2c-i).
  const {
    allBudgetItems,
    currentMonth,
    totalSpent,
  } = useFinanceTotals();

  // Calculate next payday details
  // ==========================================
  // HANDLERS: GOALS CRUD
  // ==========================================
  // ==========================================
  // HANDLERS: INVESTMENTS CRUD
  // ==========================================

  const handleAddHolding = async (holding: Omit<InvestmentHolding, 'id'>) => {
    const created: InvestmentHolding = {
      ...holding,
      id: 'h_' + Date.now()
    };
    const updated = [...investmentHoldings, created];
    setInvestmentHoldings(updated);
    if (await saveDataToSupabase('investments', updated)) {
      toast({ title: 'Asset Added', description: `Successfully added ${created.name}.` });
    } else {
      void fetchSupabaseData();
    }
  };

  const handleEditHolding = async (holding: InvestmentHolding) => {
    const updated = investmentHoldings.map(h => h.id === holding.id ? holding : h);
    setInvestmentHoldings(updated);
    if (await saveDataToSupabase('investments', updated)) {
      toast({ title: 'Asset Updated', description: `Successfully updated ${holding.name}.` });
    } else {
      void fetchSupabaseData();
    }
  };

  const performDeleteHolding = async (id: string) => {
    const deleted = investmentHoldings.find(h => h.id === id);
    const updated = investmentHoldings.filter(h => h.id !== id);
    setInvestmentHoldings(updated);
    if (deleted && await saveDataToSupabase('investments', updated)) {
      toast({ title: 'Asset Deleted', description: `Removed ${deleted.name} from portfolio.` });
    } else if (deleted) {
      void fetchSupabaseData();
    }
  };

  const handleDeleteHolding = (id: string) =>
    askDelete({
      name: investmentHoldings.find(h => h.id === id)?.name,
      onConfirm: () => { void performDeleteHolding(id); },
    });

  const handleImportHoldings = async (
    imported: ImportedInvestmentHolding[],
    importedActivities: ImportedInvestmentActivity[],
    accountId: string,
    provider: InvestmentImportProvider,
  ) => {
    const { updated, importedHistory, nextActivities, created, refreshed } = mergeImportedHoldingsAndActivities(
      investmentHoldings,
      investmentActivities,
      imported,
      importedActivities,
      accountId,
      provider,
    );

    setInvestmentHoldings(updated);
    if (await saveDataToSupabase('investments', updated)) {
      if (importedHistory.length > 0 && !(await saveDataToSupabase('investment-activities', importedHistory))) {
        void fetchSupabaseData();
        return false;
      }
      if (importedHistory.length > 0) setInvestmentActivities(nextActivities);
      const action = [created ? `${created} added` : '', refreshed ? `${refreshed} updated` : ''].filter(Boolean).join(', ');
      toast({
        title: 'Investment CSV imported',
        description: `${action || `${imported.length} saved`} from ${provider === 'kraken' ? 'Kraken' : 'Trading 212'}${importedHistory.length ? `; ${importedHistory.length} trade record${importedHistory.length === 1 ? '' : 's'} saved` : ''}. Review any unknown price facts.`,
      });
      return true;
    }
    void fetchSupabaseData();
    return false;
  };
  // ==========================================
  // HANDLERS: CREDIT SCORES
  // ==========================================
  // ==========================================
  // HANDLERS: RECURRINGS CRUD
  // ==========================================

  const handleAddRecurring = async (e: React.FormEvent) => {
    e.preventDefault();
    if (recurringSaveLock.current || !newRecurring.name.trim() || newRecurring.amount === '' || !Number.isFinite(newRecurring.amount) || newRecurring.amount <= 0) return;
    if (newRecurring.lastPaidDate && newRecurring.lastPaidDate > todayISO) return;
    if (newRecurring.detectionKey && recurrings.some(b => b.detectionKey === newRecurring.detectionKey)) return;

    const { created, updatedBudget, budgetChanged } = buildAddedRecurringBill(
      { ...newRecurring, amount: newRecurring.amount },
      budgetCategories,
      recurringTemplates,
      todayISO,
    );

    const updated = [...recurrings, created];
    if (!(await persistRecurringReview(updated, budgetChanged ? updatedBudget : undefined))) return;
    setIsAddRecurringOpen(false);
    setNewRecurring({ ...INITIAL_NEW_RECURRING, dueMonth: new Date().getMonth() + 1 });
    toast({ title: 'Recurring Added', description: `Successfully added recurring bill "${created.name}".` });
  };

  const handleEditRecurring = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRecurring || !activeRecurring.name.trim() || !Number.isFinite(activeRecurring.amount) || activeRecurring.amount <= 0) return;
    if (activeRecurring.lastPaidDate && activeRecurring.lastPaidDate > todayISO) return;
    const previous = recurrings.find(bill => bill.id === activeRecurring.id);
    const scheduled: RecurringBill = {
      ...activeRecurring,
      dueMonth: activeRecurring.dueMonth || 1,
      // The dialog shows a link to a closed or missing card as None; saving keeps what it shows.
      paysAccountId: bankAccounts.some(a => a.id === activeRecurring.paysAccountId && a.type === 'credit' && !a.closedOn)
        ? activeRecurring.paysAccountId
        : '',
    };
    // The covered period is a due date under the old schedule, so an edit maps
    // it onto the new one (see coverageAfterEdit). A bill with no stored
    // original works it out from the date alone, without early credit.
    const paidForDueDate = previous
      ? coverageAfterEdit(previous, scheduled)
      : (scheduled.lastPaidDate ? assignPaidPeriod(scheduled, scheduled.lastPaidDate) : undefined);
    const normalizedRecurring: RecurringBill = {
      ...scheduled,
      paidForDueDate,
      // The tick is the owner's: a new payment date re-decides it. A new
      // frequency rebuilds the covered period but never revives an untick
      // (a weekly bill reads Paid from lastPaidDate alone). A due-day change
      // only moves the period, which the display re-checks.
      isPaid: scheduled.lastPaidDate !== previous?.lastPaidDate
        ? isRecurringPaidForPeriod({ ...scheduled, paidForDueDate }, todayISO)
        : scheduled.frequency !== previous?.frequency
          ? activeRecurring.isPaid && isRecurringPaidForPeriod({ ...scheduled, paidForDueDate }, todayISO)
          : activeRecurring.isPaid,
      provider: activeRecurring.provider?.trim() || undefined,
    };
    if (!(await persistRecurringReview(recurrings.map(r => r.id === activeRecurring.id ? normalizedRecurring : r)))) return;
    setIsEditRecurringOpen(false);
    setActiveRecurring(null);
    toast({ title: 'Recurring Bill Updated', description: 'Bill details saved.' });
  };

  const performDeleteRecurring = async (id: string) => {
    if (await persistRecurringReview(recurrings.filter(r => r.id !== id))) {
      toast({ title: 'Recurring Bill Deleted', description: 'Recurring bill removed.' });
    }
  };

  const handleDeleteRecurring = (id: string) =>
    askDelete({
      name: recurrings.find(r => r.id === id)?.name,
      onConfirm: () => { void performDeleteRecurring(id); },
    });

  // The dismissed row is what hides the suggestion, so removing it is an undo,
  // not a delete: no confirm, and "Not recurring" puts it straight back.
  const undismissRecurring = async (id: string) => {
    if (await persistRecurringReview(recurrings.filter(r => r.id !== id))) {
      toast({ title: 'Back in suggestions', description: 'Review it or mark it not recurring again.' });
    }
  };

  // `before` is an undo: the bill goes back exactly as it was, which untickRecurring cannot know.
  const toggleRecurringPaid = (id: string, before?: PaidFields) => {
    // Bank evidence stays separate: clearing a tick does not erase lastPaidDate.
    void persistRecurringReview(recurrings.map(r => r.id === id ? {
      ...r,
      ...(before ?? (r.isPaid ? untickRecurring(r, todayISO) : tickRecurring(r, todayISO))),
    } : r));
  };

  const recordEarlyPayment = (id: string) => {
    const bill = recurrings.find(r => r.id === id);
    if (!bill) return;
    const fields = payRecurringEarly(bill, todayISO);
    if (!fields) return;
    void persistRecurringReview(recurrings.map(r => r.id === id ? { ...r, ...fields } : r));
  };
  // ==========================================
  // HANDLERS: HOLIDAY TRACKER (TAX & INCOME TAB)
  // ==========================================

  // Keep deep links intact while Supabase restores the saved session.
  if (isAuthLoading) {
    return (
      <AppShell title="Finance" subtitle="Income & tax">
        <div role="status" className="flex flex-1 items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
          Loading finance…
        </div>
      </AppShell>
    );
  }

  // Redirect only after authentication has been resolved.
  if (!isAdmin) {
    return <Navigate to="/" replace />;
  }

  // Helper values for calculations

  // Segmented progress bar percentages for Income vs Spend

  // ─── COPILOT STYLE CALCULATIONS ──────────────────────────────────────

  // Spending progress cumulative daily chart data
  // Dashboard spending progress helper based on range

  const syncStatus = (
    <BankSyncStatus
      status={trueLayerStatus}
      isSyncing={isSyncingTrueLayer}
      syncAvailableAt={syncAvailableAt}
      onSync={syncTrueLayer}
    />
  );

  return (
    <>
      <AppShell
        title="Finance"
        subtitle="Personal finance"
        bottomBar={<FinanceBottomNav active={activeSurface} />}
      >
        <div className="finance-workspace grid grid-cols-1 lg:grid-cols-[208px_minmax(0,1fr)] lg:gap-8 w-full min-w-0">
          <aside className="hidden lg:flex lg:flex-col lg:sticky lg:top-6 lg:self-start lg:max-h-[calc(100vh-3rem)] gap-6 py-6">
            <FinanceSideNav active={activeSurface} />

            <div className="border-t border-border/30 pt-4 space-y-2">
              {loadingDb && (
                <div className="flex items-center gap-2 px-3 py-1 text-xs font-sans text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" aria-hidden="true" />
                  <span>Syncing ledger…</span>
                </div>
              )}
              {figures.supported && (
                <button
                  type="button"
                  onClick={figures.toggle}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2 min-h-11 text-sm text-muted-foreground hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {figures.hidden ? <Eye className="h-4 w-4 shrink-0" aria-hidden="true" /> : <EyeOff className="h-4 w-4 shrink-0" aria-hidden="true" />}
                  <span>{figures.hidden ? 'Show figures' : 'Hide figures'}</span>
                </button>
              )}
              {profiles.length > 1 && (
                <Select value={profileId ?? undefined} onValueChange={setProfileId}>
                  <SelectTrigger className="h-10 w-full gap-2 rounded-xl border border-border/40 bg-card/60 px-3 text-xs font-sans">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {profiles.map(p => (
                      <SelectItem key={p.id} value={p.id} className="text-sm font-sans">
                        <span className="flex items-center gap-2">
                          <ProfileAvatar profile={p} size="md" />
                          {p.name}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          </aside>

          {/* Main Finance content column */}
          <div className="flex flex-col py-6 sm:py-8 w-full min-w-0">
            <header className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-3">
                <h1 className="min-w-0 text-2xl font-bold tracking-tight">{surface.label}</h1>
                {/* Cash flow's row of ranges is too long to sit beside the title on a phone. */}
                <div ref={setHeadActions} className={cn('ml-auto flex min-w-0 items-center gap-2 empty:hidden', (activeTab === 'cash-flow' || activeTab === 'merchants') && 'max-lg:order-last max-lg:w-full')} />
                <div className="flex shrink-0 items-center gap-2 empty:hidden">
                  {activeTab === 'dashboard' && (
                    <Button asChild className="h-11 rounded-xl max-sm:w-11 max-sm:px-0">
                      <Link to={pathForTab('transactions')} state={{ open: 'add' }} aria-label="Add payment">
                        <Plus aria-hidden="true" />
                        <span className="max-sm:hidden">Add payment</span>
                      </Link>
                    </Button>
                  )}
                  {figures.supported && (
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={figures.toggle}
                      aria-label={figures.hidden ? 'Show figures' : 'Hide figures'}
                      className="h-11 w-11 rounded-xl lg:hidden"
                    >
                      {figures.hidden ? <Eye className="h-4 w-4" aria-hidden="true" /> : <EyeOff className="h-4 w-4" aria-hidden="true" />}
                    </Button>
                  )}
                  {profiles.length > 1 && (
                    <Select value={profileId ?? undefined} onValueChange={setProfileId}>
                      <SelectTrigger aria-label="Profile" className="h-11 w-auto gap-2 rounded-xl border border-border/40 bg-background/60 px-3 text-xs shrink-0 lg:hidden max-sm:[&_[data-profile-name]]:sr-only">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {profiles.map(p => (
                          <SelectItem key={p.id} value={p.id} className="text-sm">
                            <span className="flex items-center gap-2">
                              <ProfileAvatar profile={p} size="md" />
                              <span data-profile-name>{p.name}</span>
                            </span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
                <p ref={setHeadSubtitle} className="min-h-5">
                  {activeSurface === 'home' ? dayFormat.format(new Date())
                    : activeSurface === 'income' ? INCOME_SUBTITLES[incomeSub]
                    : activeTab === 'budget' ? 'What is planned and what is spent'
                    : activeTab === 'transfers' ? 'Money moved between two profiles'
                    : SUBTITLES[activeSurface]}
                </p>
                {(activeSurface === 'home' || activeTab === 'transactions') && syncStatus}
              </div>
            </header>
            <div className="pt-6">
              {subTabs.length > 1 && <div className="mb-6"><FinanceSubNav label={surface.label} tabs={subTabs} /></div>}
          {!profileId ? (
            <div role={profileLoadState === 'error' ? 'alert' : 'status'} className="py-16 text-center text-sm font-sans space-y-3">
              <p className="font-semibold">{profileLoadState === 'error' ? 'Finance could not load' : 'Loading finance profiles…'}</p>
              {profileLoadError && <p className="text-muted-foreground">{profileLoadError}</p>}
              {profileLoadState === 'error' && <Button variant="outline" onClick={() => { void retryProfiles(); }}>Try again</Button>}
            </div>
          ) : <>
          {/* Tables that failed to load for this profile are shown empty
              rather than as the previous profile's rows, so every figure
              built from them is short until a load reads them. */}
          {/* The slot stays mounted: focus lands here when a retry reads
              everything and the notice (with its focused button) goes. */}
          <div ref={unloadedSlotRef} tabIndex={-1} className="outline-none">
            <p role="status" className="sr-only">{unloadedCleared ? 'Finance data loaded.' : ''}</p>
            {unloaded.length > 0 && (
              <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg border border-destructive/20 bg-destructive/10 px-4 py-3 font-sans text-sm">
                <p role="alert" className="min-w-0 flex-1 text-pretty">
                  <span className="font-semibold">
                    {nothingLoaded
                      ? `Finance data${unloadedProfileName ? ` for ${unloadedProfileName}` : ''} did not load.`
                      : `Not loaded${unloadedProfileName ? ` for ${unloadedProfileName}` : ''}: ${describeTables(unloaded)}.`}
                  </span>{' '}
                  <span className="text-muted-foreground">
                    {nothingLoaded
                      ? 'Figures are hidden until it loads.'
                      : 'Figures that use them are incomplete until they load.'}
                  </span>
                </p>
                {/* aria-disabled, not disabled: a disabled button loses focus,
                    which would drop it to the page body mid-retry. The label
                    stays put so the retry is not announced twice. */}
                <Button
                  variant="outline"
                  aria-disabled={loadingDb}
                  aria-busy={loadingDb}
                  onFocus={() => { unloadedRetryFocusedRef.current = true; }}
                  onBlur={() => { unloadedRetryFocusedRef.current = false; }}
                  onClick={retryUnloaded}
                  className="shrink-0 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:hover:bg-card/80 aria-disabled:hover:text-foreground"
                >
                  {loadingDb && <Loader2 aria-hidden="true" className="animate-spin" />}
                  Try again
                </Button>
              </div>
            )}
          </div>
          {/* After a load that threw on a switch, nothing on screen is this
              profile's: the notice stands alone until a load lands. */}
          {/* Keyed, so a section that failed does not leave its error on every
              other one, and a slow one says so instead of leaving the last
              section on screen (the router's transition would hold it). */}
          {/* Nothing is drawn before the first load: state starts at
              its defaults, which a section would state as fact (£0.00, "No
              transactions yet"). A read may take two 25 s tries before the
              notice above can name it, so a reload is offered only after. */}
          {!nothingLoaded && <HeadSlotsContext.Provider value={headSlots}><FinanceSectionBoundary key={activeTab}>
            {!hasLoaded ? <FinanceSectionLoading slowAfterMs={60_000} /> : <Suspense fallback={<FinanceSectionLoading />}>
              {activeTab === 'dashboard' && <TodaySurface toggleRecurringPaid={toggleRecurringPaid} busy={recurringBusy || loadingDb || !recurringDataReady} />}
              {activeTab === 'tax-income' && <IncomeSurface onMoreSettings={() => setIsSettingsOpen(true)} />}
              {activeTab === 'budget' && <BudgetSurface totalSpent={totalSpent} />}
              {activeTab === 'cash-flow' && <CashFlowPage />}
              {activeTab === 'merchants' && <MerchantsPage />}
              {activeTab === 'review' && <ReviewPage key={profileId} lists={review} />}
              {activeTab === 'forecast' && <ForecastSurface />}
              {activeTab === 'goals' && <GoalsSurface />}
              {activeTab === 'scenarios' && <ScenariosSurface />}
              {activeTab === 'retirement' && <RetirementSurface />}
              {activeTab === 'transfers' && <TransfersSurface />}
              {activeTab === 'accounts' && <AccountsSurface />}
              {activeTab === 'debts' && <DebtsSurface />}
              {activeTab === 'student-loan' && <StudentLoanSurface />}
              {activeTab === 'recurrings' && (
                <BillsPage
                  recurrings={recurrings}
                  candidates={recurringCandidates}
                  onReviewCandidate={reviewRecurringCandidate}
                  onDismissCandidate={dismissRecurringCandidate}
                  busy={recurringBusy || loadingDb || !recurringDataReady}
                  paymentEvidence={paymentEvidence}
                  detectionUnavailable={!recurringDataReady || exclusionsUnreliable}
                  currentMonth={currentMonth}
                  formatGBP={formatGBP}
                  onOpenAddModal={() => {
                    setNewRecurring({ name: '', amount: '', frequency: 'monthly', dueDate: 1, dueMonth: 1, isPaid: false, status: 'active' });
                    setIsAddRecurringOpen(true);
                    setAddRecTemplate("scratch");
                  }}
                  onTogglePaid={toggleRecurringPaid}
                  onPayEarly={recordEarlyPayment}
                  onEditRecurring={(bill) => {
                    setActiveRecurring(bill);
                    setIsEditRecurringOpen(true);
                  }}
                  onDeleteRecurring={handleDeleteRecurring}
                  onUndismissRecurring={(id) => { void undismissRecurring(id); }}
                />
              )}
              {activeTab === 'transactions' && (
                <ActivityPage key={profileId} onUpdateTransactions={updateTransactions} possibleTransfers={review.transfers.ids} />
              )}
              {activeTab === 'investments' && (
                <InvestmentsTab
                  holdings={investmentHoldings}
                  activities={investmentActivities}
                  onAddHolding={handleAddHolding}
                  onEditHolding={handleEditHolding}
                  onDeleteHolding={handleDeleteHolding}
                  onImportHoldings={handleImportHoldings}
                  formatGBP={formatGBP}
                  bankAccounts={bankAccounts}
                />
              )}
            </Suspense>}
          </FinanceSectionBoundary></HeadSlotsContext.Provider>}
          </>}
            </div>
          </div>
        </div>
      </AppShell>

      {/* ==========================================
          DIALOGS & DIALOG FORMS
          ========================================== */}

      {/* DIALOG: Tax & Income Settings */}
      <TaxIncomeSettingsDialog
        isOpen={isSettingsOpen}
        onOpenChange={setIsSettingsOpen}
      />

      {/* DIALOG: Add Recurring Bill */}
      <AddRecurringDialog
        busy={recurringBusy}
        isOpen={isAddRecurringOpen}
        onOpenChange={setIsAddRecurringOpen}
        newRecurring={newRecurring}
        setNewRecurring={setNewRecurring}
        addRecTemplate={addRecTemplate}
        setAddRecTemplate={setAddRecTemplate}
        recurringTemplates={recurringTemplates}
        budgetCategories={budgetCategories}
        allBudgetItems={allBudgetItems}
        bankAccounts={bankAccounts}
        formatGBP={formatGBP}
        onSave={handleAddRecurring}
      />

      {/* DIALOG: Edit Recurring Bill */}
      <EditRecurringDialog
        busy={recurringBusy}
        isOpen={isEditRecurringOpen}
        onOpenChange={setIsEditRecurringOpen}
        activeRecurring={activeRecurring}
        setActiveRecurring={setActiveRecurring}
        budgetCategories={budgetCategories}
        allBudgetItems={allBudgetItems}
        bankAccounts={bankAccounts}
        formatGBP={formatGBP}
        onSave={handleEditRecurring}
      />

      {deleteDialog}
    </>
  );
}

/**
 * Renders FinanceView into the /finance route mount point.
 *
 * Lives *inside* FinanceDataProvider and reads both `target` (via context) and
 * `useMatch('/finance/*')` here so FinanceDataProvider never re-renders when
 * navigating between site routes or switching internal Finance tabs.
 */
function FinancePortal() {
  const { hasLoaded, loadingDb, profileLoadState, unloaded } = useFinanceData();
  useEffect(() => {
    if (profileLoadState === 'error') financeLoad('Failed');
    else if (loadingDb || !hasLoaded) financeLoad('Loading');
    else financeLoad(unloaded.length ? 'Incomplete' : 'Ready');
  }, [profileLoadState, loadingDb, hasLoaded, unloaded.length]);
  const target = useFinanceTarget();
  // The route's mount point is cleared a commit after navigation. Without the
  // match the view would re-render once for the new path in between, falling
  // back to Dashboard and mounting it in a detached node.
  const onFinance = useMatch('/finance/*') !== null;
  if (!target || !onFinance) return null;
  return createPortal(<FinanceView />, target);
}

/**
 * The provider and, while /finance is open, the view rendered into the
 * route's mount point. Memoised with no props so FinanceSession updates
 * (e.g. `target` changing on route entry/exit) never re-render the provider.
 */
const FinanceHost = memo(function FinanceHost() {
  return (
    <FinanceDataProvider>
      <FinancePortal />
    </FinanceDataProvider>
  );
});

export default FinanceHost;
