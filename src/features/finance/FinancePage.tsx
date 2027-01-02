import { financeLoad } from '@/lib/load-metrics';
import { toISODate } from '@/lib/finance/dates';
import { lazy, memo, Suspense, useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Link, Navigate, useLocation, useMatch, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { AppShell } from '@/components/layout/AppShell';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { FinanceDataProvider, useFinanceData } from './FinanceDataContext';
import { isPart, useFinanceTarget } from './FinanceSession';
import { FinancePartFailed, FinancePartLoading } from './FinancePartStates';
import { useCoalescedSave } from './useCoalescedSave';
import {
  AccountsSurface,
  BudgetsPage,
  buildAddedRecurringBill,
  SpendingPage,
  BillsPage,
  SubscriptionsPage,
  CashFlowPage,
  TodaySurface,
  DebtsSurface,
  MerchantsPage,
  ReviewPage,
  PlanPage,
  InvestmentsTab,
  importedTrades,
  pathForTab,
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
import { again } from './section-chunks';
import { useRefreshOnOpen } from './refresh-on-open';
import { useTrueLayer } from './useTrueLayer';
import { announceTrueLayerLink, consumeTrueLayerConnectIntent, consumeTrueLayerOAuthState, TRUE_LAYER_CONNECT_PARAM, trueLayerReconnectId } from './truelayer-oauth';
import { useSpendingLedger } from './useSpendingLedger';
import { useRecurringEvidence } from './useRecurringEvidence';
import {
  assignPaidPeriod, bankNames, billsFromSameShop, billLikeCandidate, candidateMatchesBill, coverageAfterEdit, detectionKeys, draftFromCandidate, detectRecurringPayments, isRecurringPaidForPeriod,
  joinCandidates, joinDetectionKeys, joinSameShop, linkCandidate, payRecurringEarly, refusedKeys, tickRecurring, untickRecurring,
  type BankName, type PaidFields, type RecurringCandidate,
  HOW_OFTEN,
} from '@/lib/finance/recurring-detection';
import { settlePrice } from '@/lib/finance/bill-plan';
import { candidateOfPast, type SubscriptionSpend } from '@/lib/finance/subscription-history';
import type { Subscription } from '@/lib/finance/subscriptions';
import type { BillPlan } from '@/lib/finance/types';
import { useSubscriptions } from './next/spending/useSubscriptions';
import { useFinanceTotals } from './useFinanceTotals';
import { ProfileAvatar } from './components/ProfileAvatar';
import { FinanceBottomNav, FinanceSubNav, FinanceTopNav, type SubTab } from './components/FinanceNav';
import { AddHost } from './next/add/AddHost';
import { ExportCard } from './next/export/ExportCard';
import { FindCard } from './next/find/FindCard';
import type { LinkActions } from './next/links/context';
import { CalendarFeedKeeper } from './next/calendar/useCalendarFeed';
import { LinksProvider } from './next/links/LinksProvider';
import { HeadSlotsContext } from './next/PageHead';
import { LINK } from './next/ui';
import { useReviewLists } from './next/spending/useReviewLists';
import { INCOME_SUBTABS, INCOME_SUBTITLES, incomeSubFromPath, pathForIncome } from './next/income/paths';
import { FinanceSectionBoundary, FinanceSectionLoading } from './components/FinanceSectionBoundary';
import { Button } from '@/components/ui/button';
import { coversAllProfileData, describeTables, isSharedTable } from './unloaded-tables';
import { ChevronLeft, Download, Eye, EyeOff, Loader2, Plus, Search } from '@/components/ui/icons';
import { useHiddenFigures } from './useHiddenFigures';
import type {
  BudgetCategory,
  InvestmentHolding,
  MockTransaction,
  RecurringBill,
} from '@/features/finance/finance-types';
import { BillCard, type BillDraft } from '@/features/finance/dialogs/BillCard';
import { formatGBP } from '@/features/finance/utils/calculations';
import { BankSyncStatus } from '@/features/finance/components/BankSyncStatus';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { applyHoldingChanges } from '@/lib/finance/investment-merge';
import type {
  HoldingChange,
  ImportedInvestmentActivity,
  InvestmentImportProvider,
} from '@/lib/finance';

const TodayMoney = lazy(again(() => import('./next/today/TodayMoney')));
// A fault in this card must not take the session, and the rows it holds, down with it.
const TODAY_CARD = (
  <FinanceSectionBoundary fallback={<FinancePartFailed onRetry={() => window.location.reload()} />}>
    <Suspense fallback={<FinancePartLoading />}><TodayMoney /></Suspense>
  </FinanceSectionBoundary>
);

/** The line under each section's title. Today, Spending and Income word their own. */
const SUBTITLES: Partial<Record<SurfaceKey, string>> = {
  wealth: 'What you own, less what you owe',
  plan: 'What you are saving for, and what comes next',
};

/** A tap leaves a touch screen thinking the finger is still over the button, which kept it lit. */
const CONTROL = 'border-transparent bg-card shadow-card [@media(hover:none)]:hover:bg-card [@media(hover:none)]:hover:text-foreground';

const dayFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

/** One list, so a page that needs none does not work them out again on every draw. */
const NO_BILLS: RecurringBill[] = [];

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
    datedBudget,
    setInvestmentHoldings,
    setInvestmentActivities,
    mockTransactions,
    setMockTransactions,
    setProfileId,
    setRecurrings,
    profiles,
  } = useFinanceData();

  // The visible section comes from the URL, not from state: a surface is a
  // route (docs/finance/HISTORY.md 7.C), so a view is linkable and the back button
  // works.
  const navigate = useNavigate();
  const { pathname, search, state } = useLocation();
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
  // A new object, not a yes or no: the Add card closes itself, and each press has to open it again.
  const [addAsked, setAddAsked] = useState<{ day?: string } | null>(null);
  const askToAdd = () => setAddAsked({});
  // Null is closed. The site's search hands over its words in the history entry, which drops them once read.
  const [finding, setFinding] = useState<string | null>(null);
  const askedToFind = (state as { find?: string } | null)?.find;
  useEffect(() => {
    if (askedToFind === undefined) return;
    setFinding(askedToFind);
    navigate({ search }, { replace: true, state: null });
  }, [askedToFind, navigate, search]);
  const [exporting, setExporting] = useState(false);
  const surface = SURFACES.find(s => s.key === activeSurface)!;
  const incomeSub = incomeSubFromPath(pathname);
  const review = useReviewLists((activeSurface === 'spending' || activeSurface === 'home') && hasLoaded);
  const subTabs: SubTab[] = activeSurface === 'income'
    ? INCOME_SUBTABS.map(t => ({
        key: t.key || 'overview',
        label: t.label,
        to: pathForIncome(t.key),
        active: t.key === (incomeSub === 'breakdown' || incomeSub === 'tax-years' ? '' : incomeSub),
      }))
    // Spending is one page. The rest of it opens from the part it belongs to, and leads back. Plan is one page with an address for each part.
    : activeSurface === 'spending' || activeSurface === 'plan' ? []
    : (surface.tabs as readonly TabKey[]).map(tab => ({
        key: tab,
        label: TAB_LABELS[tab],
        to: pathForTab(tab),
        active: tab === activeTab,
        onPointerEnter: () => { void sectionChunks[tab](); },
      }));
  const insideSpending = activeSurface === 'spending' && activeTab !== 'transactions';

  // The provider outlives this view (FinanceSession), so a return visit finds
  // its rows already loaded. Re-read them behind the ones on screen if they
  // are older than the query cache's staleTime, as the rest of the site does.
  useEffect(() => {
    refreshIfStale(10 * 60_000);
    // Mount only: a return visit, not every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { isAdmin, confirmedAdmin, isAuthLoading } = useAuth();
  const { toast } = useToast();
  const { askDelete, deleteDialog } = useDeleteConfirm();

  // The loads a list was built against are taken when it is scheduled, not
  // when it flushes: a refresh can land inside the coalesce window.
  const saveTransactionsSoon = useCoalescedSave<{ list: MockTransaction[]; builtAt: ReturnType<typeof currentLoadGenerations> }>(
    ({ list, builtAt }) => saveDataToSupabase('transactions', list, builtAt),
    { registerFlush: registerBeforeLoadFlush },
  );

  // A save that waited must build on the payments there now: a bank sync may have added some meanwhile.
  const latestTransactions = useRef(mockTransactions);
  useEffect(() => { latestTransactions.current = mockTransactions; }, [mockTransactions]);
  const updateTransactions: LinkActions['updateTransactions'] = (next, how) => {
    const list = typeof next === 'function' ? next(latestTransactions.current) : next;
    if (list === latestTransactions.current) return Promise.resolve(true);
    latestTransactions.current = list;
    setMockTransactions(list);
    // Coalesced: the review queue runs on held keys, and each press rewrites the whole array.
    return saveTransactionsSoon({ list, builtAt: currentLoadGenerations() }, how?.now ? 0 : undefined);
  };

  // Connect/sync lives in a hook because both Home and Wealth offer it (7.2c-i).
  const {
    trueLayerStatus,
    isSyncingTrueLayer,
    syncFailed,
    syncAvailableAt,
    setIsConnectingTrueLayer,
    checkTrueLayerConnection,
    connectTrueLayer,
    syncTrueLayer,
    syncQuietly,
    bankBusy,
    callTrueLayerEdgeFunction,
  } = useTrueLayer(refreshAfterBankSync);
  // The banks are the owner's own, whichever profile is shown.
  const ownProfile = profiles.some(p => p.id === profileId && p.isSelf);
  useRefreshOnOpen(isAdmin && confirmedAdmin && ownProfile && hasLoaded && !loadingDb && !nothingLoaded, bankBusy, () => { void syncQuietly(); });

  // Dynamic Budget Presets loaded from Supabase or Fallback

  /** The open bill card: what is typed, every bank name it could go by, and the suggestion it came from. */
  // `back` is the card to return to after editing another bill from the same shop.
  type OpenBill = { draft: BillDraft; names: BankName[]; from?: RecurringCandidate; back?: OpenBill };
  const [billCard, setBillCard] = useState<OpenBill | null>(null);


  const [recurringBusy, setRecurringBusy] = useState(false);
  const recurringSaveLock = useRef(false);
  const recurringProfile = useRef(profileId);
  recurringProfile.current = profileId;
  const { ledger, exclusionsUnreliable } = useSpendingLedger();
  const todayISO = toISODate(new Date());
  const findsRepeats = activeTab === 'recurrings' || activeTab === 'subscriptions';
  const detectedRecurrings = useMemo(
    () => (findsRepeats && recurringDataReady && !exclusionsUnreliable)
      ? detectRecurringPayments(ledger, todayISO)
      : [],
    [findsRepeats, ledger, todayISO, recurringDataReady, exclusionsUnreliable],
  );
  const recurringCandidates = useMemo(
    () => joinSameShop(detectedRecurrings.filter(c => !recurrings.some(b => candidateMatchesBill(c, b)))),
    [detectedRecurrings, recurrings],
  );
  const paymentEvidence = useRecurringEvidence(findsRepeats);
  useEffect(() => {
    setBillCard(null);
  }, [profileId]);

  const likeBill = useMemo(
    () => new Map(recurringCandidates.flatMap(candidate => {
      const bill = billLikeCandidate(candidate, recurrings, paymentEvidence);
      return bill ? [[candidate.key, bill] as const] : [];
    })),
    [recurringCandidates, recurrings, paymentEvidence],
  );

  const subscriptions = useSubscriptions(findsRepeats ? recurrings : NO_BILLS, paymentEvidence, recurringCandidates, likeBill);

  const billFrom = (candidate: RecurringCandidate): Omit<RecurringBill, 'id'> => {
    // Payments are filed under a budget line or its group; a bill takes the group.
    const filed = candidate.payments[candidate.payments.length - 1]?.category;
    const group = budgetCategories.find(c => c.name === filed) ?? budgetCategories.find(c => c.items.some(item => item.name === filed));
    return { ...draftFromCandidate(candidate), category: group?.name };
  };

  const reviewRecurringCandidate = (candidate: RecurringCandidate, plan?: BillPlan) => {
    const allStopped = candidate.parts ? candidate.parts.every(part => part.stale) : candidate.stale;
    setBillCard({
      draft: { ...billFrom(candidate), ...(allStopped ? { status: 'inactive' as const } : {}), plan },
      names: bankNames(candidate.key, candidate.payments),
      from: candidate,
    });
  };

  const editBill = (bill: RecurringBill) =>
    setBillCard({ draft: settlePrice(bill, todayISO), names: bankNames(bill.detectionKey, paymentEvidence.get(bill.id) ?? []) });

  const editFromCard = (bill: RecurringBill) =>
    setBillCard(card => card && { draft: settlePrice(bill, todayISO), names: bankNames(bill.detectionKey, paymentEvidence.get(bill.id) ?? []), back: card });
  const closeBillCard = () => setBillCard(card => card?.back ?? null);

  /** Bank names ticked on or off. A new bill takes the price, day and account of those left. */
  const pickBankNames = (keys: string[]) => setBillCard(card => {
    if (!card || keys.length === 0) return card;
    const detectionKey = joinDetectionKeys(keys, card.names.map(known => known.key));
    const parts = card.from?.parts?.filter(part => keys.includes(part.key));
    if (!parts?.length) return { ...card, draft: { ...card.draft, detectionKey } };
    const { name, category, linkedBudgetItemId, paysAccountId, plan, status } = card.draft;
    return { ...card, draft: { ...draftFromCandidate(joinCandidates(parts)), detectionKey, name, category, linkedBudgetItemId, paysAccountId, plan, status } };
  });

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
        const dated = datedBudget(budget);
        if (!(await saveDataToSupabase('budget', dated)) || recurringProfile.current !== owner) return false;
        setBudgetCategories(dated);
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
      ...draftFromCandidate(candidate), id: crypto.randomUUID(), status: 'dismissed', plan: { out: true },
    }]);
  };

  const addStoppedCandidate = async (candidate: RecurringCandidate) => {
    if (recurringSaveLock.current) return;
    if (recurrings.some(b => candidateMatchesBill(candidate, b))) return;
    const draft = { ...billFrom(candidate), status: 'inactive' as const };
    const taken = new Set(recurrings.flatMap(b => detectionKeys(b.detectionKey)));
    if (detectionKeys(draft.detectionKey).some(key => taken.has(key))) return;
    const { created } = buildAddedRecurringBill(draft, budgetCategories, recurringTemplates, todayISO);
    if (!(await persistRecurringReview([...recurrings, created]))) return;
    toast({ title: `${created.name} added under Used to pay` });
  };

  /** Today's yes or no to something that repeats. */
  const answerRepeat = async (candidate: RecurringCandidate, isBill: boolean) => {
    if (!isBill) { await dismissRecurringCandidate(candidate); return; }
    if (recurrings.some(b => candidateMatchesBill(candidate, b))) return;
    await persistRecurringReview([...recurrings, { ...billFrom(candidate), id: crypto.randomUUID() }]);
  };

  const linkRecurringCandidate = async (candidate: RecurringCandidate, bill: RecurringBill) => {
    const linked = linkCandidate(settlePrice(bill, todayISO), candidate, paymentEvidence.get(bill.id) ?? [], todayISO);
    if (!(await persistRecurringReview(recurrings.map(r => r.id === bill.id ? linked : r)))) return;
    toast({
      title: `Linked to ${bill.name}`,
      description: linked.amount === bill.amount && linked.frequency === bill.frequency
        ? `${candidate.payments.length} payments added.`
        : `Now ${formatGBP(linked.amount)} ${HOW_OFTEN[linked.frequency]}, was ${formatGBP(bill.amount)} ${HOW_OFTEN[bill.frequency]}.`,
    });
  };

  /** One the Subscriptions page found: a suggestion, or a bill turned down before that is still being paid. */
  const withFound = (list: RecurringBill[], { name, bill, plan, found }: Subscription, status: 'active' | 'inactive'): RecurringBill[] => {
    const candidate = found?.candidate;
    if (candidate) return list.some(b => candidateMatchesBill(candidate, b)) ? list : [...list, { ...billFrom(candidate), name, status, plan: bill.plan, id: crypto.randomUUID() }];
    return list.map(r => r.id === bill.id ? { ...r, name, status, amount: bill.amount, plan: plan ? { ...r.plan, id: plan.id } : r.plan } : r);
  };
  const saveFound = async (sub: Subscription) => { await persistRecurringReview(withFound(recurrings, sub, 'active')); };
  /** Both halves of a switch are saved together, or neither. */
  const saveReplacement = async (sub: Subscription) => {
    const old = sub.replaces!;
    const ended = old.bill
      ? recurrings.map(r => r.id === old.bill!.id ? { ...r, status: 'inactive' as const, plan: { ...r.plan, out: undefined } } : r)
      : [...recurrings, { ...billFrom(candidateOfPast(old)), name: old.plan.name, status: 'inactive' as const, plan: { id: old.plan.id }, id: crypto.randomUUID() }];
    if (await persistRecurringReview(withFound(ended, sub, 'active'))) toast({ title: `${sub.name} saved, ${old.plan.name} stopped` });
  };
  const stopSubscription = async (sub: Subscription) => {
    const saved = await persistRecurringReview(sub.found ? withFound(recurrings, sub, 'inactive') : recurrings.map(r => r.id === sub.bill.id ? { ...r, status: 'inactive' } : r));
    if (saved) toast({ title: `${sub.name} stopped` });
  };
  /** The old answer takes the newer names and prices too, or it would not cover what was pressed. */
  const widen = (bill: RecurringBill, { key }: RecurringCandidate) => ({ ...bill, detectionKey: joinDetectionKeys([...detectionKeys(bill.detectionKey), ...detectionKeys(key)], refusedKeys(bill.detectionKey)) });
  const namePast = (one: SubscriptionSpend) => {
    const candidate = candidateOfPast(one);
    const own = recurrings.find(b => b.status === 'dismissed' && candidateMatchesBill(candidate, b));
    setBillCard({ draft: { ...(own ? widen(own, candidate) : billFrom(candidate)), status: 'inactive', plan: undefined }, names: bankNames(candidate.key, candidate.payments) });
  };
  const leaveOutPast = async (one: SubscriptionSpend) => {
    const candidate = candidateOfPast(one);
    const own = new Set(recurrings.filter(b => b.status === 'dismissed' && candidateMatchesBill(candidate, b)).map(b => b.id));
    await persistRecurringReview(own.size > 0
      ? recurrings.map(r => own.has(r.id) ? { ...widen(r, candidate), plan: { ...r.plan, out: true } } : r)
      : [...recurrings, { ...draftFromCandidate(candidate), id: crypto.randomUUID(), status: 'dismissed', plan: { out: true } }]);
  };
  const leaveOut = async ({ bill, found }: Subscription) => {
    if (found?.candidate) { await dismissRecurringCandidate(found.candidate); return; }
    await persistRecurringReview(recurrings.map(r => r.id === bill.id ? { ...r, plan: { ...r.plan, out: true } } : r));
  };

  const setRecurringStatus = (id: string, status: 'active' | 'inactive' | 'dismissed') => {
    void persistRecurringReview(recurrings.map(r => {
      if (r.id !== id) return r;
      let nextPlan = r.plan;
      if (status === 'dismissed') {
        nextPlan = { ...r.plan, out: true };
      } else if (r.plan?.out) {
        const rest = { ...r.plan };
        delete rest.out;
        nextPlan = Object.keys(rest).length > 0 ? rest : undefined;
      }
      // A dismissed row was saved without a category; infer its budget group from its bank payments when promoted so living costs stay out of Subscriptions.
      let category = r.category;
      if (r.status === 'dismissed' && status !== 'dismissed' && !category) {
        const evidence = paymentEvidence.get(r.id);
        const filed = evidence?.[evidence.length - 1]?.category;
        const group = budgetCategories.find(c => c.name === filed) ?? budgetCategories.find(c => c.items.some(item => item.name === filed));
        if (group) category = group.name;
      }
      return { ...r, status, category, plan: nextPlan };
    }));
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
    changes: HoldingChange[],
    importedActivities: ImportedInvestmentActivity[],
    accountId: string,
    provider: InvestmentImportProvider,
  ) => {
    const updated = applyHoldingChanges(investmentHoldings, changes);
    const importedHistory = importedTrades(importedActivities, accountId, provider);
    const byId = new Map([...investmentActivities, ...importedHistory].map(trade => [trade.id, trade]));
    const nextActivities = [...byId.values()].sort((left, right) => right.occurredOn.localeCompare(left.occurredOn));
    const count = (of: (change: HoldingChange) => boolean) => changes.filter(of).length;
    const created = count(change => !change.before);
    const removed = count(change => !change.after);
    const refreshed = changes.length - created - removed;

    setInvestmentHoldings(updated);
    if (await saveDataToSupabase('investments', updated)) {
      if (importedHistory.length > 0 && !(await saveDataToSupabase('investment-activities', importedHistory))) {
        void fetchSupabaseData();
        return false;
      }
      if (importedHistory.length > 0) setInvestmentActivities(nextActivities);
      const action = [created ? `${created} added` : '', refreshed ? `${refreshed} updated` : '', removed ? `${removed} sold and removed` : ''].filter(Boolean).join(', ');
      toast({
        title: 'Investment CSV imported',
        description: `${action || 'No positions changed'} from ${provider === 'kraken' ? 'Kraken' : 'Trading 212'}${importedHistory.length ? `; ${importedHistory.length} trade record${importedHistory.length === 1 ? '' : 's'} saved` : ''}. Review any unknown price facts.`,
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

  const handleAddRecurring = async (newRecurring: BillDraft) => {
    if (recurringSaveLock.current || !newRecurring.name.trim() || newRecurring.amount === '' || !Number.isFinite(newRecurring.amount) || newRecurring.amount <= 0) return;
    if (newRecurring.lastPaidDate && newRecurring.lastPaidDate > todayISO) return;
    const taken = new Set(recurrings.flatMap(b => detectionKeys(b.detectionKey)));
    if (detectionKeys(newRecurring.detectionKey).some(key => taken.has(key))) return;

    const { created, updatedBudget, budgetChanged } = buildAddedRecurringBill(
      { ...newRecurring, amount: newRecurring.amount },
      budgetCategories,
      recurringTemplates,
      todayISO,
    );

    const updated = [...recurrings, created];
    if (!(await persistRecurringReview(updated, budgetChanged ? updatedBudget : undefined))) return;
    closeBillCard();
    toast({ title: created.status === 'inactive' ? `${created.name} added under Used to pay` : `${created.name} added` });
  };

  const handleEditRecurring = async (activeRecurring: RecurringBill) => {
    if (!activeRecurring.name.trim() || !Number.isFinite(activeRecurring.amount) || activeRecurring.amount <= 0) return;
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
    closeBillCard();
    toast({ title: `${normalizedRecurring.name} saved` });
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

  const openAddBill = () => {
    setBillCard({
      draft: { name: '', amount: '', frequency: 'monthly', dueDate: new Date().getDate(), dueMonth: new Date().getMonth() + 1, isPaid: false, status: 'active' },
      names: [],
    });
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
      <AppShell title="Finance" subtitle="Personal finance">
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
  // Money Hub moved to Thoughts; an old bookmark follows it. Before the shell, which would remember it as Finance's page.
  if (pathname.startsWith('/finance/income/money-hub')) return <Navigate to="/thoughts/money-hub" replace />;

  // Helper values for calculations

  // Segmented progress bar percentages for Income vs Spend

  // ─── COPILOT STYLE CALCULATIONS ──────────────────────────────────────

  // Spending progress cumulative daily chart data
  // Dashboard spending progress helper based on range

  const syncStatus = (
    <BankSyncStatus
      status={trueLayerStatus}
      isSyncing={isSyncingTrueLayer}
      unfinished={syncFailed}
      syncAvailableAt={syncAvailableAt}
      onSync={syncTrueLayer}
      // Words, not a fourth pill under the three above it.
      className="-mr-2 whitespace-nowrap bg-transparent px-2 font-normal shadow-none [@media(hover:none)]:hover:bg-transparent lg:mr-0"
    />
  );

  const usable = Boolean(profileId) && hasLoaded && !nothingLoaded;
  // Beside the menu on a wide screen, beside the section's title below that.
  const controls = (
    <>
      <Button variant="outline" size="icon" disabled={!usable} onClick={() => setFinding('')} aria-label="Find or ask" title="Find or ask" className={CONTROL}>
        <Search aria-hidden="true" />
      </Button>
      {figures.supported && (
        <Button
          variant="outline"
          size="icon"
          onClick={figures.toggle}
          aria-label={figures.hidden ? 'Show figures' : 'Hide figures'}
          title={figures.hidden ? 'Show figures' : 'Hide figures'}
          className={CONTROL}
        >
          {figures.hidden ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        </Button>
      )}
      {profiles.length > 1 && (
        <Select value={profileId ?? undefined} onValueChange={setProfileId}>
          <SelectTrigger aria-label="Profile" className="h-11 w-auto shrink-0 gap-2 rounded-full border-transparent bg-card px-3 text-sm shadow-card max-sm:[&_[data-profile-name]]:sr-only lg:max-xl:[&_[data-profile-name]]:sr-only">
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
    </>
  );

  const linkActions = {
    updateTransactions,
    toggleRecurringPaid,
    editBill,
    answerRepeat,
    addBill: openAddBill,
    addPayment: (day: string) => setAddAsked({ day }),
    billsBusy: recurringBusy || loadingDb || !recurringDataReady,
  };

  return (
    <LinksProvider actions={linkActions} ready={usable}>
      {usable && <CalendarFeedKeeper />}
      <AppShell
        title="Finance"
        subtitle="Personal finance"
        bottomBar={<FinanceBottomNav active={activeSurface} onAdd={usable ? askToAdd : undefined} />}
        toolbar={(
          <div className="wide-only flex items-center justify-between gap-2 [html[data-display=larger]_&]:flex-wrap xl:gap-4">
            <FinanceTopNav active={activeSurface} />
            <div className="flex items-center gap-2">
              {loadingDb && (
                <span className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                  Syncing
                </span>
              )}
              {controls}
              <Button variant="outline" size="icon" disabled={!usable} onClick={() => setExporting(true)} aria-label="Export" title="Export" className="border-transparent bg-card shadow-card"><Download aria-hidden="true" /></Button>
              <Button className="h-11 shrink-0" disabled={!usable} onClick={askToAdd}><Plus aria-hidden="true" /><span className="max-xl:sr-only">Add</span></Button>
            </div>
          </div>
        )}
      >
        {/* `relative` keeps screen-reader-only text inside the scroll area; loose, it lets the whole document scroll. */}
        <div className="relative flex w-full min-w-0 flex-col pb-24 pt-4 lg:pb-8 lg:pt-2">
            <header className="flex flex-col gap-1">
              {insideSpending && (
                <div className="flex items-center justify-between gap-2 max-lg:mb-1">
                  <Link to={pathForTab('transactions')} className={cn(LINK, '-ml-1 my-0')}><ChevronLeft className="size-4" aria-hidden="true" />Spending</Link>
                  <div className="flex shrink-0 items-center gap-2 lg:hidden">{controls}</div>
                </div>
              )}
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
                <h1 className="flex min-h-11 min-w-0 items-center text-2xl font-medium tracking-tight max-[360px]:text-lg sm:text-3xl">{insideSpending ? TAB_LABELS[activeTab] : surface.label}</h1>
                {!insideSpending && <div className="flex shrink-0 items-center gap-2 lg:hidden">{controls}</div>}
                {/* Below `lg` the page's own buttons go under the controls, never beside them: there they pushed the controls down on some pages and not on others. */}
                <div className={cn(insideSpending ? 'contents' : 'col-span-2 flex flex-wrap items-center gap-x-4 gap-y-2 lg:contents max-lg:has-[:is(a,button)]:mt-1')}>
                  <div className={cn('col-span-2 row-start-2 flex min-w-0 flex-wrap items-center gap-x-3 text-sm text-muted-foreground max-lg:justify-between', activeTab === 'transactions' ? 'max-lg:ml-auto' : 'flex-1 basis-40')}>
                    {/* The page's own words go in a box of their own: React clears this line's text when it changes, and anything beside it. */}
                    {/* Beside buttons on a phone these words had room for one at a time. */}
                    <p className={cn('min-h-5', activeTab === 'transactions' ? 'hidden' : activeSurface === 'plan' ? 'max-lg:hidden' : insideSpending && activeTab !== 'transfers' && 'has-[>span:empty]:hidden')}>
                      <span ref={setHeadSubtitle} />
                      {activeSurface === 'home' ? dayFormat.format(new Date())
                        : activeSurface === 'income' ? INCOME_SUBTITLES[incomeSub]
                        : activeTab === 'transfers' ? 'Money moved between two profiles'
                        : SUBTITLES[activeSurface]}
                    </p>
                    {(activeSurface === 'home' || activeTab === 'transactions') && syncStatus}
                  </div>
                  <div
                    ref={setHeadActions}
                    className={cn(
                      'flex min-w-0 items-center gap-2 empty:hidden lg:col-start-2 lg:row-start-1',
                      activeTab === 'transactions' || activeSurface === 'plan' ? 'max-lg:order-first'
                        // Too long to sit beside the title on a phone.
                        : activeTab === 'cash-flow' || activeTab === 'merchants' ? 'max-lg:col-span-2 max-lg:row-start-3 max-lg:mt-2'
                        : 'col-start-2 row-start-1 ml-auto',
                    )}
                  />
                </div>
              </div>
            </header>
            <div className="pt-4">
              {subTabs.length > 1 && <div className="mb-4"><FinanceSubNav label={surface.label} tabs={subTabs} /></div>}
          {!profileId ? (
            <div role={profileLoadState === 'error' ? 'alert' : 'status'} className="py-16 text-center text-sm space-y-4">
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
              <div className="mb-4 lg:mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm">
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
                  className="shrink-0 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:hover:bg-card aria-disabled:hover:text-foreground"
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
          {!nothingLoaded && <HeadSlotsContext.Provider value={headSlots}><FinanceSectionBoundary key={activeSurface === 'plan' ? 'plan' : activeTab}>
            {!hasLoaded ? <FinanceSectionLoading slowAfterMs={60_000} /> : <Suspense fallback={<FinanceSectionLoading />}>
              {activeTab === 'dashboard' && <TodaySurface key={profileId} review={review} connections={trueLayerStatus?.connections ?? []} />}
              {activeTab === 'tax-income' && <IncomeSurface />}
              {activeTab === 'budget' && <BudgetsPage />}
              {activeTab === 'cash-flow' && <CashFlowPage />}
              {activeTab === 'merchants' && <MerchantsPage />}
              {activeTab === 'review' && <ReviewPage key={profileId} lists={review} />}
              {activeSurface === 'plan' && <PlanPage key={profileId} />}
              {activeTab === 'transfers' && <TransfersSurface />}
              {activeTab === 'accounts' && <AccountsSurface />}
              {activeTab === 'debts' && <DebtsSurface />}
              {activeTab === 'student-loan' && <StudentLoanSurface />}
              {activeTab === 'recurrings' && (
                <BillsPage
                  recurrings={recurrings}
                  candidates={recurringCandidates}
                  onReviewCandidate={candidate => reviewRecurringCandidate(candidate)}
                  onAddStoppedCandidate={addStoppedCandidate}
                  onDismissCandidate={dismissRecurringCandidate}
                  likeBill={likeBill}
                  onLinkCandidate={(candidate, bill) => { void linkRecurringCandidate(candidate, bill); }}
                  onSetStatus={setRecurringStatus}
                  busy={recurringBusy || loadingDb || !recurringDataReady}
                  paymentEvidence={paymentEvidence}
                  detectionUnavailable={!recurringDataReady || exclusionsUnreliable}
                  subscriptions={subscriptions}
                  currentMonth={currentMonth}
                  formatGBP={formatGBP}
                  onOpenAddModal={openAddBill}
                  onTogglePaid={toggleRecurringPaid}
                  onPayEarly={recordEarlyPayment}
                  onEditRecurring={linkActions.editBill}
                  onDeleteRecurring={handleDeleteRecurring}
                  onUndismissRecurring={(id) => { void undismissRecurring(id); }}
                />
              )}
              {activeTab === 'subscriptions' && (
                <SubscriptionsPage
                  key={profileId}
                  subs={subscriptions}
                  bills={recurrings}
                  paidByBill={paymentEvidence}
                  busy={recurringBusy || loadingDb || !recurringDataReady}
                  unavailable={unloaded.includes('recurring_bills') ? 'Bills did not load'
                    : unloaded.includes('transactions') ? 'Payments did not load'
                    : exclusionsUnreliable ? 'Transfers did not load' : null}
                  onAdd={openAddBill}
                  onSaveFound={sub => { void saveFound(sub); }}
                  onReplace={sub => { void saveReplacement(sub); }}
                  onStop={sub => { void stopSubscription(sub); }}
                  onPayAgain={bill => setRecurringStatus(bill.id, 'active')}
                  onNamePast={namePast}
                  onLeaveOutPast={one => { void leaveOutPast(one); }}
                  onName={sub => { if (sub.found?.candidate) reviewRecurringCandidate(sub.found.candidate, { id: 'none' }); }}
                  onLeaveOut={sub => { void leaveOut(sub); }}
                  onEditBill={editBill}
                  onSaveBill={bill => persistRecurringReview(recurrings.map(r => r.id === bill.id ? settlePrice(bill, `${todayISO.slice(0, 7)}-01`) : r))}
                />
              )}
              {activeTab === 'transactions' && (
                <SpendingPage key={profileId} possibleTransfers={review.transfers.ids} toReview={review.total} />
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
          {usable && <AddHost key={`add-${profileId}`} asked={addAsked} onImportHoldings={handleImportHoldings} />}
          {usable && <FindCard open={finding !== null} words={finding ?? ''} onOpenChange={open => setFinding(open ? '' : null)} onExport={() => setExporting(true)} />}
          {usable && <ExportCard open={exporting} onOpenChange={setExporting} />}
          </>}
            </div>
        </div>
      </AppShell>

      {/* ==========================================
          DIALOGS & DIALOG FORMS
          ========================================== */}

      {billCard && (
        <BillCard
          draft={billCard.draft}
          names={billCard.names}
          sameShop={billCard.back ? [] : billsFromSameShop(billCard.draft, recurrings)}
          onEdit={editFromCard}
          templates={recurringTemplates}
          budgetCategories={budgetCategories}
          budgetItems={allBudgetItems}
          bankAccounts={bankAccounts}
          busy={recurringBusy}
          onChange={draft => setBillCard({ ...billCard, draft })}
          onNames={pickBankNames}
          onSave={() => {
            const { draft } = billCard;
            const dueDate = draft.dueDate || 1; // A weekly bill has none, and the column needs one.
            void (draft.id ? handleEditRecurring({ ...draft, dueDate, id: draft.id, amount: Number(draft.amount) }) : handleAddRecurring({ ...draft, dueDate }));
          }}
          onClose={closeBillCard}
        />
      )}

      {deleteDialog}
    </LinksProvider>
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
  const onToday = useMatch('/today') !== null;
  if (!target || !(isPart(target) ? onToday : onFinance)) return null;
  return createPortal(isPart(target) ? TODAY_CARD : <FinanceView />, target);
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
