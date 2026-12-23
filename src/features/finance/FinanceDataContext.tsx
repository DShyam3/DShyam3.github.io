/**
 * The finance data layer: everything loaded from Supabase, and the two
 * functions that load and save it.
 *
 * Split out of FinancePage (REHAUL_PLAN.md 7.2b) so the five surfaces can
 * become separate components without passing two dozen props through each
 * one. Only *data* lives here -- dialog flags, filters and hover state stay
 * with whichever surface owns them.
 *
 * Postgres is the only source of truth. State starts at its defaults and is
 * replaced by the first fetch; nothing is cached in localStorage, which with
 * profiles would mean one profile's ledger surviving a switch to another.
 */

import {
  useCallback,
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { isActiveRecurring, isRecurringPaidForPeriod } from '@/lib/finance/recurring-detection';
import defaultPresets from '@/data/presets.json';
import { SITE } from '@/config/site';
import { supabase } from '@/integrations/supabase/client';
import { readProfilesWithRetry } from './profile-load';
import { readProfileTransactions } from './transaction-snapshot';
import { isRestTimeout } from '@/integrations/supabase/rest-timeout-fetch';
import { deleteFinanceDocument } from './finance-storage';
import { isMissingRelation, selectAllPages } from '@/integrations/supabase/select-all-pages';
import type { Json, TablesInsert } from '@/integrations/supabase/types';
import {
  applyMlCategories,
  applyTransactionNetting,
  buildTransactionFixes,
  findPayslipReimbursementCandidates,
  normalizeLeavePolicy,
  trainTransactionClassifier,
  type Payslip,
  type PayslipLine,
  type PayslipReimbursementLink,
  type PayslipTransactionLink,
  type PayslipTransactionReconciliation,
  type ProfileTransfer,
  type StoredTransactionNetting,
  type StudentLoanRateRow,
  type TransactionFix,
  type TransactionNettingKind,
} from '@/lib/finance';
import { buildBudgets, datedBudgets, readHistory } from '@/lib/finance/budget-carry';
import { applyTransactionSplits, liveSplits, type SplitPart, type StoredSplitPart } from '@/lib/finance/tx-splits';
import {
  findAutoInternalSingleLegs,
  findTransferPairCandidates,
  isHighConfidenceTransferPair,
  TRANSFER_MATCH_WINDOW_DAYS,
  transferExcludedTransactionIds,
  transferPairKey,
  type SingleLegTransferCandidate,
  type SingleLegVerdict,
  type StoredSingleLegDecision,
  type StoredTransferDismissal,
  type StoredTransferLink,
  type TransferCandidateTransaction,
  type TransferPairCandidate,
} from '@/lib/finance/transfer-detection';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import {
  type CategoryRule,
  applyReadTimeCategories,
  filePayAsIncome,
  payReceived,
  payslipsToAsk,
  calculateRuleImpact,
  normalizeHolidays,
  resolveBankHolidaysForRange,
  resolveBankHolidaysForYear,
  ukBasePersonalAllowance,
} from '@/lib/finance';
import {
  asBirthdayLeaveRule,
  asBudgetGroup,
  asBureauKey,
  asInvestmentCategory,
  asFrequency,
  asPackageBenefits,
  asPensionType,
  asStudentLoanPlan,
  asPaydaySchedule,
  asUkRegion,
  fromJsonb,
} from './finance-narrow';
import type {
  BankAccount,
  DatabaseDefaults,
  FinanceProfile,
  BudgetCategory,
  BudgetItem,
  CreditBureauConfig,
  CreditScoreEntry,
  CategoryPreset,
  CreditScores,
  Debt,
  DebtObservation,
  FinanceSettings,
  Goal,
  InvestmentActivity,
  InvestmentHolding,
  Membership,
  MockTransaction,
  RecurringBill,
  RecurringTemplate,
  UserHoliday,
} from '@/features/finance/finance-types';
import {
  ALL_PRESETS_FALLBACK,
  ALL_SAVINGS_IDS,
  createDefaultBudgetCategories,
  createDefaultFinanceSettings,
  currentTaxYear,
  DEFAULT_BIWEEKLY_ANCHOR,
  DEFAULT_BUDGET_CATEGORIES,
  DEFAULT_CATEGORY_TEMPLATES,
  DEFAULT_RECURRING_TEMPLATES,
  mergeMissingDefaultCategories,
  presetsToDefaultCategories,
  makeBudgetMath,
} from './finance-defaults';
import { createLateWrites } from './late-writes';
import {
  ALL_GUARDED_SAVE_KEYS,
  changedColumns,
  inChunks,
  latestOwnRow,
  latestSavedList,
  listGenerationOf,
  materialiseBudgetForProfile,
  materialiseRecurringsForProfile,
  planRowDeletes,
  planRowWrites,
  orderUpdates,
  recordSeen,
  recurringRowsLoaded,
  rowsToWrite,
  saveKeysBlockedBy,
  scopeToProfile,
  type StoredRow,
} from './save-safety';
import { PROFILE_COLLECTIONS, SIDE_LIST_WAIT_MS, createReadOrder, describeTables, planFailedLoad, unansweredAfter } from './unloaded-tables';
import { resolvePayslipWrite } from '@/lib/finance/payslip-save';
import {
  bankAccountFromRow,
  bankAccountRow,
  holdingRow,
  budgetCategoryRow,
  budgetItemsOf,
  budgetItemRow,
  recurringRow,
  contributionFromRow,
  contributionRow,
  contributionsOf,
  creditScoreFromRow,
  creditScoreRow,
  debtFromRow,
  debtRow,
  goalFromRow,
  goalRow,
  holidayFromRow,
  holidayRow,
  membershipFromRow,
  membershipRow,
  scoresOf,
  transactionFromRow,
  transactionRow,
  type ScoreOfBureau,
} from './finance-rows';

import {
  calculateWeekends,
  sanitizeBankAccounts,
  sanitizeBudgetCategories,
} from './utils/calculations';
import {
  FINANCE_PROFILE_COLUMNS,
  PROFILE_SCOPED_SAVE_KEYS,
  readBudgetPresets,
  readCreditBureaus,
  readHolidayDefaults,
  readRecurringTemplates,
  todayInLocalTimezone,
  toFinanceProfile,
  type BreakdownRateMode,
  type PayslipSaveOutcome,
  type ReferenceTablesCache,
  type StoredStudentLoanRate,
} from './finance-data-helpers';

export type { BreakdownRateMode, PayslipSaveOutcome, StoredStudentLoanRate };

// The save queue outlives the provider. Finance's "Try again" mounts a fresh
// provider while the failed one's last saves may still be in flight; with the
// queue per mount, the new load would read before they land and show rows
// that predate them, and a save timed out before the failure would no longer
// hold its key. One provider is mounted at a time (FinanceSession), so sharing
// changes nothing else.
//
// The last save or delete queued per collection key; the next one waits for
// it, so two in flight cannot commit out of order or prune each other's rows.
/** The reading that counts comes last: by the day it is for, then by when it was written down. */
const oldestReadingFirst = (a: DebtObservation, b: DebtObservation): number =>
  (a.statementDate || a.observedOn).localeCompare(b.statementDate || b.observedOn) || (a.createdAt ?? '').localeCompare(b.createdAt ?? '');

const saveChains = new Map<string, Promise<unknown>>();
// Collections whose save timed out: the request may still land, so later
// saves of that key are refused until it does, rather than raced, and a load
// waits for it.
const lateWrites = createLateWrites();
// A database request aborted for time may still commit on the server: it
// runs for up to its pool wait plus the 8 s statement timeout after it
// arrives. A save that failed that way holds its key this long, so the next
// save cannot land first and be overwritten by it.
const ABORTED_WRITE_GRACE_MS = 30_000;

/** All the state and the two Supabase functions. Kept as a hook so the context
 *  value's type is inferred from it rather than hand-maintained. */
function useProvideFinanceData() {
  const { isAdmin, session } = useAuth();
  const authUserId = session?.user.id ?? null;
  const { toast } = useToast();

  const [presets, setPresets] = useState(ALL_PRESETS_FALLBACK);

  const {
    DEFAULT_CATEGORY_PRESETS,
    SAVINGS_PRESETS,
    FOOD_ENTERTAINMENT_PRESETS,
    HOUSING_PRESETS,
    INSURANCE_PRESETS,
    TRANSPORT_PRESETS,
    SUBSCRIPTION_PRESETS,
    LOANS_PRESETS,
    GIFTS_DONATIONS_PRESETS,
    HEALTH_WELLNESS_PRESETS,
    PETS_PRESETS,
    SHOPPING_PRESETS,
    TRAVEL_HOLIDAYS_PRESETS,
    OTHER_PRESETS,
    FAMILY_KIDS_PRESETS,
    EDUCATION_CAREER_PRESETS
  } = presets;

  const ALL_SAVINGS_IDS = useMemo(() => {
    return SAVINGS_PRESETS.map(p => p.name.toLowerCase().replace(/[^a-z0-9]+/g, '_'));
  }, [SAVINGS_PRESETS]);

  const DEFAULT_CATEGORY_TEMPLATES = useMemo(() => {
    return presetsToDefaultCategories(DEFAULT_CATEGORY_PRESETS);
  }, [DEFAULT_CATEGORY_PRESETS]);

  // Store defaults from database
  const [databaseDefaults, setDatabaseDefaults] = useState<DatabaseDefaults>({});

  // Data States
  const [settings, setSettings] = useState<FinanceSettings>(() => createDefaultFinanceSettings(ALL_SAVINGS_IDS));

  const [goals, setGoals] = useState<Goal[]>(() => {
    return [];
  });

  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>(() => {
    return sanitizeBankAccounts([]);
  });

  // Investment positions are real profile-scoped rows, not dashboard demos.
  // A blank portfolio is the honest loading/default state until Supabase
  // returns the selected profile's holdings.
  const [investmentHoldings, setInvestmentHoldings] = useState<InvestmentHolding[]>([]);
  const [investmentActivities, setInvestmentActivities] = useState<InvestmentActivity[]>([]);

  const [memberships, setMemberships] = useState<Membership[]>(() => {
    return [];
  });

  const [debts, setDebts] = useState<Debt[]>(() => {
    // Normalize so cached rows written before draws/repaymentType existed still render
    return [].map(d => ({
      ...d,
      draws: Array.isArray(d.draws) ? d.draws : [],
      repaymentType: d.repaymentType || 'amortising'
    }));
  });

  const [debtObservations, setDebtObservations] = useState<DebtObservation[]>([]);

  const [recurrings, setRecurrings] = useState<RecurringBill[]>(() => {
    return [];
  });

  const [creditScores, setCreditScores] = useState<CreditScores>(() => {
    return { experian: [], transunion: [], equifax: [] };
  });

  const [budgetCategories, setBudgetCategories] = useState<BudgetCategory[]>(() => {
    const list = DEFAULT_BUDGET_CATEGORIES;
    return sanitizeBudgetCategories(mergeMissingDefaultCategories(list, DEFAULT_BUDGET_CATEGORIES));
  });

  /** The rows as loaded, before pay is filed. `mockTransactions` is what every page reads. */
  const [loadedTransactions, setMockTransactions] = useState<MockTransaction[]>([]);

  const [categoryRules, setCategoryRules] = useState<CategoryRule[]>([]);
  // The rules on screen as of the last commit, for a load that finishes after
  // they changed: its own closure may hold a copy from before.
  const categoryRulesRef = useRef(categoryRules);
  useLayoutEffect(() => {
    categoryRulesRef.current = categoryRules;
  }, [categoryRules]);

  const [recurringTemplates, setRecurringTemplates] = useState<RecurringTemplate[]>(() => {
    return DEFAULT_RECURRING_TEMPLATES;
  });
  const [creditBureaus, setCreditBureaus] = useState<CreditBureauConfig[]>(() => {
    return [
      { key: 'experian', label: 'Experian', emoji: '🟣', color: 'hsl(var(--chart-5))', maxScore: 1250, gradient: 'from-chart-5/10 to-chart-5/5' },
      { key: 'transunion', label: 'Credit Karma', emoji: '🔵', color: 'hsl(var(--chart-2))', maxScore: 710, gradient: 'from-chart-3/10 to-chart-3/5' },
      { key: 'equifax', label: 'ClearScore', emoji: '🟡', color: 'hsl(var(--chart-4))', maxScore: 1000, gradient: 'from-chart-4/10 to-chart-4/5' }
    ];
  });
  const [holidayDefaults, setHolidayDefaults] = useState<Record<number, { count: number; dates: string; occasion: string }>>(() => {
    return {} as Record<number, { count: number; dates: string; occasion: string }>;
  });
  const [defaultBudgetCategories, setDefaultBudgetCategories] = useState<BudgetCategory[]>(() => {
    return DEFAULT_CATEGORY_TEMPLATES;
  });


  // Mirrors of loaded settings that the settings form edits, and the goal the
  // goals view opens on. Initialised from data, so they live with the data.
  const [selectedGoalId, setSelectedGoalId] = useState<string | null>(null);
  const [payDayInput, setPayDayInput] = useState(settings.payDayOfMonth?.toString() || '25');
  const [paydaySchedule, setPaydaySchedule] = useState<FinanceSettings['paydaySchedule']>(() => settings.paydaySchedule || 'monthly_date');
  const [paydayWeekday, setPaydayWeekday] = useState<number>(() => settings.paydayWeekday !== undefined ? settings.paydayWeekday : 5);
  const [paydayBiweeklyAnchor, setPaydayBiweeklyAnchor] = useState<string>(() => settings.paydayBiweeklyAnchor || DEFAULT_BIWEEKLY_ANCHOR);

  // UK bank holidays, cached in Supabase from gov.uk. Shared because payday,
  // leave and the tax view all need the same list (7.2c-i). We load every
  // cached year for the active region once so browsing future years or
  // crossing New Year in leave ranges uses official gov.uk dates whenever
  // available. `bankHolidaysMap` is the one for `settings.taxYear`; `bankHolidaysList`
  // is this year's and next's, for paydays still to come.
  const [fetchingHolidays, setFetchingHolidays] = useState(false);
  const [fetchedBankHolidays, setFetchedBankHolidays] = useState<string[]>([]);
  const [fetchedBankHolidaysMap, setFetchedBankHolidaysMap] = useState<Record<string, string>>({});
  const [bankHolidaysMap, setBankHolidaysMap] = useState<Record<string, string>>({});
  const [breakdownRateMode, setBreakdownRateMode] = useState<BreakdownRateMode>('normal');
  const includeWorkLeaveInActual = breakdownRateMode !== 'excluding_leave';
  const setIncludeWorkLeaveInActual = (val: boolean | ((prev: boolean) => boolean)) => {
    const nextVal = typeof val === 'function' ? val(includeWorkLeaveInActual) : val;
    setBreakdownRateMode(nextVal ? 'including_leave' : 'excluding_leave');
  };
  useEffect(() => {
    let cancelled = false;
    const fetchHolidays = async () => {
      setFetchingHolidays(true);
      const region = settings.ukRegion || 'england-and-wales';
      let dates: string[] = [];
      const map: Record<string, string> = {};
      try {
        const { data, error } = await supabase
          .from('uk_bank_holidays')
          .select('date, title')
          .eq('region', region)
          .order('date', { ascending: true });
        if (error) throw error;

        const events = data ?? [];
        dates = events.map((e) => e.date);
        events.forEach((e) => {
          map[e.date] = e.title;
        });
      } catch (err) {
        console.error('Error fetching bank holidays:', err);
      } finally {
        if (!cancelled) {
          setFetchedBankHolidays(dates);
          setFetchedBankHolidaysMap(map);
          setFetchingHolidays(false);
        }
      }
    };

    void fetchHolidays();
    return () => {
      cancelled = true;
    };
  }, [settings.ukRegion]);

  const bankHolidaysList = useMemo(() => {
    const year = new Date().getFullYear();
    return resolveBankHolidaysForRange(`${year}-01-01`, `${year + 1}-12-31`, settings.ukRegion || 'england-and-wales', fetchedBankHolidays);
  }, [settings.ukRegion, fetchedBankHolidays]);

  useEffect(() => {
    const region = settings.ukRegion || 'england-and-wales';
    const resolved = resolveBankHolidaysForYear(
      settings.taxYear,
      region,
      fetchedBankHolidays,
      fetchedBankHolidaysMap,
    );
    setBankHolidaysMap(resolved.map);

    const calculatedWeekends = calculateWeekends(settings.taxYear);
    const calculatedHolidays = resolved.dates.length;

    setSettings(prev => {
      if (prev.bankHolidays === calculatedHolidays && prev.weekends === calculatedWeekends) {
        return prev;
      }
      return {
        ...prev,
        bankHolidays: calculatedHolidays,
        weekends: calculatedWeekends
      };
    });
  }, [settings.taxYear, settings.ukRegion, fetchedBankHolidays, fetchedBankHolidaysMap]);

  const [loadingDb, setLoadingDb] = useState(false);
  // Per profile: collections whose rows on screen are not that profile's
  // stored rows -- all of them until its load lands and while a switch to it
  // is loading, then the ones whose load failed. A save replaces a stored
  // collection with what is shown, so these are refused (save-safety.ts).
  // Keyed by profile so a save captured before a switch, carrying the old
  // profile's own list and id, is not refused because the new one is loading.
  const blockedSaveKeysRef = useRef<Map<string, Set<string>>>(new Map());
  const blockedSaveKeysFor = (id: string | null): ReadonlySet<string> =>
    (id && blockedSaveKeysRef.current.get(id)) || ALL_GUARDED_SAVE_KEYS;
  // Each load's number. A response from a load that is no longer the latest
  // -- the switcher moved on while it was in flight -- is dropped.
  const loadSeqRef = useRef(0);
  // The profile whose rows are on screen. A refresh of the same profile (after
  // a bank sync, an import) leaves its rows saveable; a switch does not.
  const lastLoadedProfileRef = useRef<string | null>(null);
  // When that profile's rows last finished loading, for refreshIfStale.
  const lastLoadedAtRef = useRef(0);
  // Avoids immediately re-reading `finance_profiles` inside fetchSupabaseData
  // right after loadProfiles() already fetched them.
  const profilesLoadedAtRef = useRef(0);
  // Static shared reference tables (recurring templates, credit
  // bureaus, holiday defaults, budget presets) cached for the session so
  // background refreshIfStale calls don't re-fetch them every time.
  const referenceTablesCacheRef = useRef<ReferenceTablesCache | null>(null);
  const studentLoanRatesLoadedRef = useRef(false);
  // For the tables saved row by row: the row objects this page read from, or
  // last wrote to, the database, each with the number of the load it belongs
  // to. An edit replaces the row it changes with a copy, so a save writes
  // only rows missing from here (rowsToWrite).
  const storedRowObjectsRef = useRef(new WeakMap<object, number>());
  // Every object a load put on screen, with its load: also nested rows (a
  // goal's contributions, a bureau's scores) and rows shown from the shared
  // defaults, which are not stored rows. A list still holding one from an
  // earlier load was built before the latest one (listGenerationOf).
  const loadedObjectsRef = useRef(new WeakMap<object, number>());
  // Per table and profile: how many loads have recorded its rows.
  const loadGenerationRef = useRef(new Map<string, number>());
  // The same rows by table and id, as last read or written, with their owner:
  // a write sends only the columns an edit changed (planRowWrites).
  const storedRowsRef = useRef(new Map<string, Map<string, StoredRow>>());
  // Saves a caller holds back before sending (the review queue's coalesced
  // save). Sent before a load reads, so the load shows them instead of a copy
  // that predates them -- and an edit built on that copy cannot send it back.
  const beforeLoadFlushesRef = useRef(new Set<() => void>());
  const registerBeforeLoadFlush = useCallback((flush: () => void) => {
    beforeLoadFlushesRef.current.add(flush);
    return () => { beforeLoadFlushesRef.current.delete(flush); };
  }, []);
  // Collections whose last run failed on a request abandoned for time, set by
  // the run's own catch: its outcome is unknown, so the key is held a while.
  const abortedSaveKeysRef = useRef(new Set<string>());
  // The running save's deadline, per key: restarted after every request, so
  // a long run that keeps answering is not called timed out.
  const saveProgressRef = useRef(new Map<string, () => void>());
  /**
   * The profile whose main load last settled. `hasLoaded`, derived from it and
   * `sideListsProfileId` below, is false until both are the selected profile's, so a
   * switch never shows the previous profile's figures under the new name,
   * while a refresh of the same profile leaves its section open.
   *
   * `loadingDb` cannot answer "is there data yet": it is false before the fetch
   * starts as well as after it finishes. Since 7.3b removed the localStorage
   * cache, state begins at its defaults, so without this every figure renders
   * £0.00 for the ~260 ms of the mount and then snaps to the real value.
   */
  const [loadedProfileId, setLoadedProfileId] = useState<string | null>(null);
  const [savingDb, setSavingDb] = useState(false);
  // The profile every non-template row is written against (Phase 7.1). One
  // operator, several subjects; a profile switcher arrives in 7.2d, once
  // reads are filtered by profile too.
  // Every profile the operator configures, and which one is on screen. The
  // self profile is the default; the switcher in the finance shell changes it,
  // and changing it refetches (7.2d).
  // The snapshot series 7.4 has been recording nightly. Read separately from
  // the mount batch: it is per-profile history rather than current state.
  const [netWorthHistory, setNetWorthHistory] = useState<
    { capturedOn: string; netWorth: number; assets: number; liabilities: number }[]
  >([]);
  const [profiles, setProfiles] = useState<FinanceProfile[]>([]);
  const [profileLoadState, setProfileLoadState] = useState<'idle' | 'loading' | 'error' | 'ready'>('idle');
  const [profileLoadError, setProfileLoadError] = useState<string | null>(null);
  const profileLoadSeqRef = useRef(0);
  const profileLoadControllerRef = useRef<AbortController | null>(null);
  const profileAuthRef = useRef<string | null>(null);
  // Movements between tracked profiles. Fetched for either side, because a
  // transfer belongs to both ledgers and the switcher may be on either.
  const [transfers, setTransfers] = useState<ProfileTransfer[]>([]);
  const [payslips, setPayslips] = useState<Payslip[]>([]);
  const [payslipReconciliations, setPayslipReconciliations] = useState<PayslipTransactionReconciliation[]>([]);
  const [dismissedSuggestions, setDismissedSuggestions] = useState<ReadonlySet<string>>(new Set());
  const payslipPayments = useMemo(() => new Map(payslipReconciliations.map(r => [r.payslipId, r.transactionId])), [payslipReconciliations]);
  const received = useMemo(
    () => payReceived({ payslips, links: payslipPayments, payments: loadedTransactions, dismissed: dismissedSuggestions }),
    [payslips, payslipPayments, loadedTransactions, dismissedSuggestions],
  );
  const mockTransactions = useMemo(() => filePayAsIncome(loadedTransactions, received), [loadedTransactions, received]);
  const [payslipReimbursementLinks, setPayslipReimbursementLinks] = useState<PayslipReimbursementLink[]>([]);
  const [payslipReimbursementsAvailable, setPayslipReimbursementsAvailable] = useState(false);
  const [transferLinks, setTransferLinks] = useState<StoredTransferLink[]>([]);
  const [transferDismissals, setTransferDismissals] = useState<StoredTransferDismissal[]>([]);
  // Verdicts on transfer-looking rows with no second leg in the ledger. An
  // 'internal' verdict excludes the row from totals, so a failed read makes
  // the figures unreliable in the same way failed links do.
  const [transferSingleLegs, setTransferSingleLegs] = useState<StoredSingleLegDecision[]>([]);
  const [transactionNetting, setTransactionNetting] = useState<StoredTransactionNetting[]>([]);
  const [transactionNettingAvailable, setTransactionNettingAvailable] = useState(false);
  const [storedSplits, setStoredSplits] = useState<StoredSplitPart[]>([]);
  const [splitsAvailable, setSplitsAvailable] = useState(false);
  const [profileId, setProfileId] = useState<string | null>(null);
  // The profile whose separately read lists are in (readSideLists). Transfers and
  // refunds decide which rows count as spending, and an empty payslip, history or
  // rates list reads as £0 or a default, so nothing shows before them.
  const [sideListsProfileId, setSideListsProfileId] = useState<string | null>(null);
  const hasLoaded = profileId !== null && loadedProfileId === profileId && sideListsProfileId === profileId;
  // What is shown as not loaded, each with the profile it was recorded for so
  // a switch in flight never shows one profile's list under another's name
  // (unloaded-tables.ts). `tables` comes from the main load: collections
  // emptied or never read, and shared tables never loaded. `lists` from the
  // lists loaded on their own. The finance page names both until they load.
  const [unloadedTables, setUnloadedTables] = useState<{ profileId: string | null; tables: string[] }>({ profileId: null, tables: [] });
  const unloadedTablesRef = useRef(unloadedTables);
  const recordUnloadedTables = (forProfile: string, tables: string[]) => {
    unloadedTablesRef.current = { profileId: forProfile, tables };
    setUnloadedTables(unloadedTablesRef.current);
  };
  const [unloadedLists, setUnloadedLists] = useState<{ profileId: string | null; lists: string[] }>({ profileId: null, lists: [] });
  // Shared tables read successfully at least once since sign-in. Until then
  // the page holds code fallbacks for them, which a failed read leaves.
  const sharedLoadedRef = useRef(new Set<string>());
  // Which profile each separately loaded list on screen belongs to. A failed
  // read keeps the list only when it is that profile's own; after a switch it
  // would be the previous profile's rows under the new profile's name, so it
  // is emptied and reported instead.
  const sideRowsForRef = useRef(new Map<string, string>());
  // A slow first read can land after a save or a newer read, with older rows.
  const sideReadOrderRef = useRef(createReadOrder());
  const sideReadFailed = (list: string, forProfile: string, clear: () => void) => {
    if (sideRowsForRef.current.get(list) === forProfile) return;
    sideRowsForRef.current.delete(list);
    clear();
    setUnloadedLists(prev => ({
      profileId: forProfile,
      lists: prev.profileId === forProfile ? [...new Set([...prev.lists, list])] : [list],
    }));
  };
  const sideReadLoaded = (list: string, forProfile: string, read: number) => {
    sideReadOrderRef.current.landed(list, read);
    sideRowsForRef.current.set(list, forProfile);
    setUnloadedLists(prev => (prev.profileId === forProfile && prev.lists.includes(list)
      ? { profileId: forProfile, lists: prev.lists.filter(name => name !== list) }
      : prev));
  };
  // The rows on screen predate the save, so a failed read must not keep them:
  // the list is emptied and reported instead of showing the old answer.
  const rereadAfterSave = async (list: string, read: (forProfile: string | null) => Promise<void>) => {
    // The save was for a profile since left. Going on would drop the read the
    // new profile already has out, and leave its list empty and unnamed.
    if (profileId !== currentProfileRef.current) return;
    sideReadOrderRef.current.saved(list);
    if (sideRowsForRef.current.get(list) === profileId) sideRowsForRef.current.delete(list);
    return read(profileId);
  };
  /**
   * Shows a saved change straight away, then reads the list again. That read
   * may fail: the rows on screen already hold the save, so they are kept.
   */
  const showSavedChange = (list: string, show: () => void, read: (forProfile: string | null) => Promise<void>) => {
    if (profileId !== currentProfileRef.current) return;
    // A read already out predates the save and would undo the change.
    sideReadOrderRef.current.saved(list);
    show();
    void read(profileId);
  };
  // The selected profile, current as of the last render. A load started from
  // an older closure -- a bank sync's refresh bound to the profile it began
  // on -- is dropped once another profile is selected.
  const currentProfileRef = useRef(profileId);
  // Before passive effects, so the load the switch triggers already sees it.
  useLayoutEffect(() => {
    currentProfileRef.current = profileId;
    // These load on their own and may land after the main load: emptied, so
    // they never show the previous profile's rows meanwhile. A quick switch
    // back empties the first profile's too, so it counts as not loaded.
    setLoadedProfileId(null);
    setSideListsProfileId(null);
    sideRowsForRef.current = new Map();
    // Every list is read again for this profile. A name kept from an earlier
    // visit would stick once the shared rates had loaded under another profile.
    setUnloadedLists({ profileId: null, lists: [] });
    setTransfers([]);
    setPayslips([]);
    setPayslipReconciliations([]);
    setPayslipReimbursementLinks([]);
    setTransferLinks([]);
    setTransferDismissals([]);
    setTransferSingleLegs([]);
    setTransactionNetting([]);
    setTransactionNettingAvailable(false);
    setStoredSplits([]);
    setSplitsAvailable(false);
    setDismissedSuggestions(new Set());
    setNetWorthHistory([]);
  }, [profileId]);

  /**
   * Both scoping helpers throw rather than fall back to an unfiltered query.
   *
   * They used to `return q` when `profileId` was null, which read as a
   * harmless guard and was not: an unfiltered query returns *every* profile's
   * rows, so the page rendered one profile's name above another profile's
   * totals. Measured on a local stack — the self profile had no transactions
   * and the Demo profile had twenty, and a cold load showed Demo's £2,838.00
   * as the self profile's spending before the scoped refetch replaced it.
   *
   * A figure that is wrong for a few hundred milliseconds is still a figure
   * someone can read, and a wrong number looks exactly like a right one
   * (REHAUL_PLAN.md Part 0.5). Nothing should query these tables before the
   * profile is known, so this is an invariant rather than a condition: the
   * effect below waits for `profileId`, and a future caller that forgets gets
   * a loud failure instead of quietly mixing two ledgers.
   */
  const requireProfile = (helper: string): string => {
    if (!profileId) {
      throw new Error(
        `${helper} was called before a profile was resolved. Querying a finance table without a profile returns every profile's rows; wait for profileId instead.`,
      );
    }
    return profileId;
  };

  /**
   * A scoped table holds this profile's rows plus the shared templates, which
   * carry a null profile_id (7.1). Both are wanted: the page separates them by
   * `is_default` once they arrive.
   */
  const scoped = <T,>(q: T): T => {
    const id = requireProfile('scoped');
    return (q as { or: (f: string) => T }).or(`profile_id.eq.${id},is_default.eq.true`);
  };

  /**
   * Scopes queries for tables whose rows are never templates, so there are no
   * default rows to merge (e.g. debt observations, the transaction ledger).
   */
  const scopedByProfile = <T,>(q: T): T => {
    const id = requireProfile('scopedByProfile');
    return (q as { eq: (col: string, val: string) => T }).eq('profile_id', id);
  };

  /**
   * Resolves which profile the page is looking at, before anything reads a
   * profile-scoped table.
   *
   * This is its own step because the bulk load cannot scope itself until the
   * answer exists. It used to be one of the twenty-odd queries inside that
   * load, which meant the other twenty ran unscoped and the whole set was then
   * fetched a second time once the profile landed — two full loads, the first
   * of them wrong.
   *
   * `finance_profiles` is the one finance table that is legitimately read
   * unscoped: the switcher lists all of them, and RLS already restricts it to
   * an administrator.
   */
  const loadProfiles = useCallback(async (): Promise<string | null> => {
    if (!isAdmin || !authUserId || profileAuthRef.current !== authUserId) return null;
    const sequence = ++profileLoadSeqRef.current;
    profileLoadControllerRef.current?.abort();
    const controller = new AbortController();
    profileLoadControllerRef.current = controller;
    setProfileLoadState('loading');
    setProfileLoadError(null);
    try {
      const { data, error } = await readProfilesWithRetry(
        signal => supabase.from('finance_profiles').select(FINANCE_PROFILE_COLUMNS)
          .order('is_self', { ascending: false }).abortSignal(signal),
        controller.signal,
      );
      if (sequence !== profileLoadSeqRef.current || controller.signal.aborted) return null;
      if (error) throw error;
      const loaded = (data ?? []).map(toFinanceProfile);
      if (loaded.length === 0) {
        setProfileLoadState('error');
        setProfileLoadError('No finance profile was found. Try again or check profile setup.');
        return null;
      }
      const selected = loaded.find(profile => profile.id === currentProfileRef.current);
      const resolved = selected?.id ?? loaded.find(profile => profile.isSelf)?.id ?? loaded[0].id;
      profilesLoadedAtRef.current = Date.now();
      setProfiles(loaded);
      setProfileId(resolved);
      setProfileLoadState('ready');
      return resolved;
    } catch (error) {
      if (sequence !== profileLoadSeqRef.current || controller.signal.aborted) return null;
      console.error('Could not load finance profiles:', error);
      setProfileLoadState('error');
      setProfileLoadError('Finance profiles did not load. Check your connection and try again.');
      return null;
    } finally {
      if (sequence === profileLoadSeqRef.current) profileLoadControllerRef.current = null;
    }
  }, [isAdmin, authUserId]);

  // Invalidate before passive ledger effects can run with another user's ID.
  useLayoutEffect(() => {
    profileAuthRef.current = isAdmin ? authUserId : null;
    currentProfileRef.current = null;
    profilesLoadedAtRef.current = 0;
    referenceTablesCacheRef.current = null;
    studentLoanRatesLoadedRef.current = false;
    setProfileId(null);
    setProfiles([]);
    setProfileLoadState('idle');
    setProfileLoadError(null);
    unloadedTablesRef.current = { profileId: null, tables: [] };
    setUnloadedTables(unloadedTablesRef.current);
    setUnloadedLists({ profileId: null, lists: [] });
    sharedLoadedRef.current = new Set();
    sideRowsForRef.current = new Map();
    setLoadedProfileId(null);
    setLoadingDb(false);
    return () => {
      profileAuthRef.current = null;
      profileLoadSeqRef.current += 1;
      profileLoadControllerRef.current?.abort();
      profileLoadControllerRef.current = null;
      loadSeqRef.current += 1;
      currentProfileRef.current = null;
    };
  }, [isAdmin, authUserId]);

  /**
   * Writes one profile's own fields. Separate from saveDataToSupabase, which
   * replaces whole collections of ledger rows; a profile is a single row and
   * its edits are patches, not replacements.
   */
  const updateProfile = async (
    id: string,
    patch: Partial<Pick<FinanceProfile, 'birthYear' | 'retirementAge' | 'pensionGrowthPercent' | 'name' | 'emoji'>>,
  ) => {
    if (!isAdmin) return;
    const row: Record<string, unknown> = {};
    if (patch.birthYear !== undefined) row.birth_year = patch.birthYear;
    if (patch.retirementAge !== undefined) row.retirement_age = patch.retirementAge;
    if (patch.pensionGrowthPercent !== undefined) row.pension_growth_percent = patch.pensionGrowthPercent;
    if (patch.name !== undefined) row.name = patch.name;
    if (patch.emoji !== undefined) row.emoji = patch.emoji;
    if (Object.keys(row).length === 0) return;

    setProfiles(prev => prev.map(p => (p.id === id ? { ...p, ...patch } : p)));
    const { error } = await supabase.from('finance_profiles').update(row).eq('id', id);
    if (error) {
      toast({
        title: 'Could not save profile',
        description: error.message,
        variant: 'destructive',
      });
      // The optimistic patch above is now wrong, so pull the truth back.
      void fetchSupabaseData();
    }
  };

  const fetchTransfers = useCallback(async (forProfile: string | null) => {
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
  }, [isAdmin]);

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

  /* ---- Payslips (7.7) ---------------------------------------------------
     Their own table rather than part of the big fetch: they are captured a
     handful of times a year. */
  const fetchPayslips = useCallback(async (forProfile: string | null) => {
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
  }, [isAdmin]);

  /* ---- Published student loan interest parameters ----------------------
     RPI, cap, Plan 2's full-rate income and Bank Rate, by the date SLC
     applies them. Reference data rather than anyone's own: every profile
     reads the same rows. Missing table or no rows leaves the list empty and
     the section falls back to its stated assumptions. */
  const [studentLoanRates, setStudentLoanRates] = useState<StoredStudentLoanRate[]>([]);
  const fetchStudentLoanRates = useCallback(async () => {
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
  }, [isAdmin]);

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

  /* ---- Payslip ↔ bank payment confirmations (7.8) ----------------------
     Suggestions stay local and are computed from rows. This small table is
     intentionally only the explicit confirmation, so a weak bank reference
     can never silently become a financial fact. */
  const fetchPayslipReconciliations = useCallback(async (forProfile: string | null) => {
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
  }, [isAdmin]);

  const fetchPayslipReimbursementLinks = useCallback(async (forProfile: string | null) => {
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
  }, [isAdmin]);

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
  const fetchTransferLinks = useCallback(async (forProfile: string | null) => {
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
  }, [isAdmin]);

  const fetchTransactionNetting = useCallback(async (forProfile: string | null) => {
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
  }, [isAdmin]);

  const fetchTransactionSplits = useCallback(async (forProfile: string | null) => {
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
  }, [isAdmin]);

  const fetchDismissedSuggestions = useCallback(async (forProfile: string | null) => {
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
  }, [isAdmin]);

  /* Pairs a person has said are not transfers. Detection leaves a likely pair
     out of totals unless it is named here, so a failed read is flagged. */
  const fetchTransferDismissals = useCallback(async (forProfile: string | null) => {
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
  }, [isAdmin]);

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
    toast({ title: byInflow.size > 1 ? `${byInflow.size} refunds matched` : kind === 'refund' ? 'Matched as a refund' : 'Linked as a reimbursement' });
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

  const fetchTransferSingleLegs = useCallback(async (forProfile: string | null) => {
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
  }, [isAdmin]);

  const decideTransferSingleLeg = async (
    transactionId: string,
    verdict: SingleLegVerdict,
  ): Promise<boolean> => {
    if (!isAdmin || !profileId) return false;
    // onConflict matches idx_finance_transfer_single_legs_profile_transaction.
    const decision: StoredSingleLegDecision = {
      id: `transfer_single_${transactionId}`,
      transactionId,
      verdict,
      decidedAt: new Date().toISOString(),
    };
    const { error } = await supabase
      .from('finance_transfer_single_legs')
      .upsert({
        id: decision.id,
        profile_id: profileId,
        transaction_id: transactionId,
        verdict,
        decided_at: decision.decidedAt,
      }, { onConflict: 'profile_id,transaction_id' });
    if (error) {
      toast({
        title: 'Could not save that',
        description: 'Please try again.',
        variant: 'destructive',
      });
      return false;
    }
    showSavedChange('transfer_single_legs', () => setTransferSingleLegs(prev => [...prev.filter(d => d.transactionId !== transactionId), decision]), fetchTransferSingleLegs);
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

  /* ---- Debt Observations (7.N) ------------------------------------------- */
  const addDebtObservation = async (observation: Omit<DebtObservation, 'id' | 'createdAt'>) => {
    if (!isAdmin || !profileId) return;
    // A debt shown from the shared defaults is not yet a row of this
    // profile's, and an observation's debt_id must name one: save the debts
    // first, which inserts this profile's copies.
    if (!storedRowsRef.current.get('finance_debts')?.has(observation.debtId)) {
      if (!(await saveDataToSupabase('accounts', { debts }))) return;
    }
    const id = 'dobs_' + Date.now();
    const created: DebtObservation = {
      ...observation,
      id,
      createdAt: new Date().toISOString(),
    };

    const { error } = await supabase.from('finance_debt_observations').insert({
      id,
      profile_id: profileId,
      debt_id: observation.debtId,
      observed_on: observation.observedOn,
      balance: observation.balance,
      source: observation.source,
      statement_date: observation.statementDate || null,
      note: observation.note || null,
    });

    if (error) {
      toast({ title: 'Could not record balance', description: error.message, variant: 'destructive' });
      return;
    }

    const nextObs = [created, ...debtObservations];
    setDebtObservations(nextObs);

    const updatedDebts = debts.map(d => {
      if (d.id === observation.debtId) {
        const obs = [created, ...(d.observations || [])].sort(oldestReadingFirst);
        return {
          ...d,
          balance: obs[obs.length - 1].balance,
          observations: obs,
        };
      }
      return d;
    });
    setDebts(updatedDebts);

    const saved = await saveDataToSupabase('accounts', {
      bankAccounts,
      memberships,
      creditScores,
      debts: updatedDebts,
    });
    if (!saved) {
      toast({ title: 'Balance not updated', description: 'The reading was saved, but the debt\'s stored balance was not updated. Reload to check.', variant: 'destructive' });
      return;
    }

    toast({ title: 'Balance Recorded', description: `Recorded balance of £${observation.balance}.` });
  };

  const deleteDebtObservation = async (id: string, debtId: string) => {
    if (!isAdmin || !profileId) return;

    const { error } = await supabase.from('finance_debt_observations').delete().eq('id', id);
    if (error) {
      toast({ title: 'Could not delete observation', description: error.message, variant: 'destructive' });
      return;
    }

    const nextObs = debtObservations.filter(o => o.id !== id);
    setDebtObservations(nextObs);

    const remainingForDebt = nextObs
      .filter(o => o.debtId === debtId)
      .sort(oldestReadingFirst);
    const latestObs = remainingForDebt[remainingForDebt.length - 1];

    const updatedDebts = debts.map(d => {
      if (d.id === debtId) {
        return {
          ...d,
          balance: latestObs ? latestObs.balance : d.balance,
          observations: remainingForDebt,
        };
      }
      return d;
    });
    setDebts(updatedDebts);

    if (latestObs) {
      const saved = await saveDataToSupabase('accounts', {
        bankAccounts,
        memberships,
        creditScores,
        debts: updatedDebts,
      });
      if (!saved) {
        toast({ title: 'Balance not updated', description: 'The reading was deleted, but the debt\'s stored balance was not updated. Reload to check.', variant: 'destructive' });
        return;
      }
    }
    toast({ title: 'Observation Removed', description: 'Debt observation deleted.' });
  };

  /* ---- Category Rules (8.H) ----------------------------------------------- */
  // Built from the list on screen, so edits, additions and deletions since the
  // load all stay. Rows shown with a read-time category go back to their
  // stored one first, so a deleted rule stops showing.
  const reapplyRules = useCallback((rules: CategoryRule[], currentTxs: MockTransaction[]) => {
    const asStored = currentTxs.map(tx =>
      tx.storedCategory !== undefined && !tx.userModified
        ? { ...tx, category: tx.storedCategory, storedCategory: undefined }
        : tx);
    return applyReadTimeCategories(asStored, rules).map((tx, i) => {
      const before = currentTxs[i]!;
      // Unchanged rows keep their object: saves recognise stored rows by identity.
      return tx.category === before.category && tx.name === before.name && tx.storedCategory === before.storedCategory
        ? before
        : tx;
    });
  }, []);

  const saveCategoryRule = useCallback(async (
    rule: Omit<CategoryRule, 'id'> & { id?: string }
  ): Promise<{ error: Error | null; countAffected: number }> => {
    if (!profileId) {
      return { error: new Error('No active profile'), countAffected: 0 };
    }
    const ruleId = rule.id || crypto.randomUUID();
    const payload = {
      id: ruleId,
      profile_id: profileId,
      merchant_pattern: rule.merchant_pattern.trim(),
      category: rule.category.trim(),
      rename_to: rule.rename_to?.trim() || null,
      account_id: rule.account_id || null,
      min_amount: typeof rule.min_amount === 'number' && Number.isFinite(rule.min_amount) ? rule.min_amount : null,
      max_amount: typeof rule.max_amount === 'number' && Number.isFinite(rule.max_amount) ? rule.max_amount : null,
      direction: rule.direction === 'spend' || rule.direction === 'income' ? rule.direction : null,
      updated_at: new Date().toISOString(),
    };

    const { error } = await supabase.from('finance_category_rules').upsert(payload);
    if (error) {
      toast({ title: 'Could not save category rule', description: error.message, variant: 'destructive' });
      return { error: new Error(error.message), countAffected: 0 };
    }

    if (profileId !== currentProfileRef.current) return { error: null, countAffected: 0 };

    // The first rule that matches wins, so an edited one keeps its place.
    const existing = categoryRules.find(r => r.id === ruleId);
    const saved = { ...payload, created_at: existing?.created_at || payload.updated_at };
    const nextRules = existing ? categoryRules.map(r => (r.id === ruleId ? saved : r)) : [...categoryRules, saved];
    setCategoryRules(nextRules);

    const impact = calculateRuleImpact(mockTransactions, payload);
    const updatedTxs = reapplyRules(nextRules, mockTransactions);
    setMockTransactions(updatedTxs);

    toast({
      title: 'Rule Saved',
      description: `Rule for "${payload.merchant_pattern}" applied (${impact.unmodifiedCount} transactions updated).`,
    });
    return { error: null, countAffected: impact.unmodifiedCount };
  }, [profileId, categoryRules, mockTransactions, reapplyRules, toast]);

  const deleteCategoryRule = useCallback(async (id: string): Promise<{ error: Error | null }> => {
    if (!profileId) {
      return { error: new Error('No active profile') };
    }

    const { error } = await supabase.from('finance_category_rules').delete().eq('id', id).eq('profile_id', profileId);
    if (error) {
      toast({ title: 'Could not delete rule', description: error.message, variant: 'destructive' });
      return { error: new Error(error.message) };
    }

    if (profileId !== currentProfileRef.current) return { error: null };

    const nextRules = categoryRules.filter(r => r.id !== id);
    setCategoryRules(nextRules);

    const updatedTxs = reapplyRules(nextRules, mockTransactions);
    setMockTransactions(updatedTxs);

    toast({ title: 'Rule Deleted', description: 'Category rule removed.' });
    return { error: null };
  }, [profileId, categoryRules, mockTransactions, reapplyRules, toast]);

  const fetchNetWorthHistory = useCallback(async (forProfile: string | null) => {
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
  }, [isAdmin]);

  /**
   * Every list read beside the main load, under the name the not-loaded notice
   * uses. Answers with the ones still out when the wait ends.
   */
  const readSideLists = useCallback((forProfile: string) => unansweredAfter({
    transfers: fetchTransfers(forProfile),
    payslips: fetchPayslips(forProfile),
    payslip_reconciliations: fetchPayslipReconciliations(forProfile),
    payslip_reimbursement_links: fetchPayslipReimbursementLinks(forProfile),
    transfer_links: fetchTransferLinks(forProfile),
    transfer_dismissals: fetchTransferDismissals(forProfile),
    transfer_single_legs: fetchTransferSingleLegs(forProfile),
    transaction_netting: fetchTransactionNetting(forProfile),
    transaction_splits: fetchTransactionSplits(forProfile),
    dismissed_suggestions: fetchDismissedSuggestions(forProfile),
    net_worth_history: fetchNetWorthHistory(forProfile),
    // Shared by every profile, so once is enough.
    student_loan_rates: studentLoanRatesLoadedRef.current ? Promise.resolve() : fetchStudentLoanRates(),
  }, SIDE_LIST_WAIT_MS), [
    fetchTransfers, fetchPayslips, fetchPayslipReconciliations, fetchPayslipReimbursementLinks, fetchTransferLinks,
    fetchTransferDismissals, fetchTransferSingleLegs, fetchTransactionNetting, fetchTransactionSplits, fetchDismissedSuggestions,
    fetchNetWorthHistory, fetchStudentLoanRates,
  ]);

  useEffect(() => {
    if (!profileId) return;
    let current = true;
    void readSideLists(profileId).then(late => {
      if (!current) return;
      // One slow list must not hold back every section: it is named as not
      // loaded, and its own read takes the name off again when it lands.
      for (const list of late) sideReadFailed(list, profileId, () => {});
      setSideListsProfileId(profileId);
    });
    return () => { current = false; };
  }, [readSideLists, profileId]);

  const readBankAccounts = () => selectAllPages((from, to) => scoped(supabase.from('finance_bank_accounts').select('id, is_default, name, type, issuer, balance, annual_fee, credit_limit, opened_on, closed_on, sort_code, account_number_last4, interest_rate, use_case, emoji, color', { count: 'exact' }))
    .order('id').range(from, to), row => row.id);

  const readTransactions = () => readProfileTransactions(requireProfile('readTransactions'));

  const applyBankAccounts = (bankAccountsRes: Awaited<ReturnType<typeof readBankAccounts>>, profileId: string) => {
    const userAccounts = bankAccountsRes.data?.filter(d => !d.is_default) || [];
    const defaultAccounts = bankAccountsRes.data?.filter(d => d.is_default) || [];
    const activeAccounts = userAccounts.length > 0 ? userAccounts : defaultAccounts;

    // Shared bank accounts keep their ids: transactions, contributions,
    // budget items and bills link to them, so a copy would orphan those
    // links. They are stored as shared, and edits to them are refused.
    const mappedBankAccounts: BankAccount[] = activeAccounts.map(a => bankAccountFromRow(a));
    setBankAccounts(mappedBankAccounts);
    rememberStoredRows('finance_bank_accounts', mappedBankAccounts, a => bankAccountRow(a, profileId), userAccounts.length > 0 ? profileId : null, true);
    markLoaded('finance_bank_accounts', mappedBankAccounts);
  };

  const goalIdsRef = useRef(new Map<string, string>());
  const applyTransactions = (transactionsRes: Awaited<ReturnType<typeof readTransactions>>, profileId: string, rulesShown: CategoryRule[]) => {
    const goalIdFor = goalIdsRef.current;
    const mappedTransactions: MockTransaction[] = (transactionsRes.data ?? []).map(t => {
      const tx = transactionFromRow(t);
      const goalId = tx.goalId && goalIdFor.get(tx.goalId);
      return goalId && goalId !== tx.goalId ? { ...tx, goalId } : tx;
    });
    const appliedTransactions = applyReadTimeCategories(mappedTransactions, rulesShown);
    setMockTransactions(appliedTransactions);
    rememberStoredRows('finance_transactions', mappedTransactions, t => transactionRow(t, profileId), profileId, true);
    markLoaded('finance_transactions', appliedTransactions);
  };

  const bankSyncSeq = useRef(0);
  const refreshShownProfile = async () => {
    if (!isAdmin || !profileId || profileId !== currentProfileRef.current) return;
    const syncSeq = ++bankSyncSeq.current;
    if (loadingDb || lastLoadedProfileRef.current !== profileId || blockedSaveKeysFor(profileId).size) {
      await Promise.all([fetchSupabaseData({ skipStaticReference: true }), fetchNetWorthHistory(profileId)]);
      return;
    }
    const loadSeq = loadSeqRef.current;
    const current = () => syncSeq === bankSyncSeq.current && loadSeq === loadSeqRef.current && profileId === currentProfileRef.current;
    while (current()) {
      await lateWrites.settled(profileId, ABORTED_WRITE_GRACE_MS);
      if (!current()) return;
      for (const flush of beforeLoadFlushesRef.current) flush();
      const pending = new Map(saveChains);
      await Promise.all(pending.values());
      if (!current()) return;
      const [accounts, transactions] = await Promise.all([readBankAccounts(), readTransactions(), fetchNetWorthHistory(profileId)]);
      if (!current()) return;
      // A coalesced edit or save can land during the paged read.
      for (const flush of beforeLoadFlushesRef.current) flush();
      if (['accounts', 'transactions'].some(key => pending.get(key) !== saveChains.get(key))) continue;
      if (accounts.error || transactions.error) return fetchSupabaseData({ skipStaticReference: true });
      applyBankAccounts(accounts, profileId);
      applyTransactions(transactions, profileId, categoryRulesRef.current);
      return;
    }
  };
  // Stable, because a profile switch unmounts the section a sync began in: its
  // last copy of the function above would be bound to the profile before.
  const refreshShownProfileRef = useRef(refreshShownProfile);
  useLayoutEffect(() => { refreshShownProfileRef.current = refreshShownProfile; });
  const refreshAfterBankSync = useCallback(() => refreshShownProfileRef.current(), []);

  const fetchSupabaseData = async (options?: { skipStaticReference?: boolean }) => {
    if (!isAdmin) return;
    // Every query below is scoped, and `scoped` throws without a profile. The
    // effect already waits for one, but this function is also exposed on the
    // context and called after a failed profile patch, so the precondition is
    // stated here rather than assumed of every caller.
    if (!profileId) return;
    if (profileId !== currentProfileRef.current) return;
    const skipProfilesRead = Date.now() - profilesLoadedAtRef.current < 30_000;
    // Claimed before anything is awaited: from here a switch's saves are
    // blocked and any older load is stale.
    const loadSeq = ++loadSeqRef.current;
    if (lastLoadedProfileRef.current !== profileId) {
      blockedSaveKeysRef.current.set(profileId, new Set(ALL_GUARDED_SAVE_KEYS));
    }
      setLoadingDb(true);
      try {
        // A write given up on for time may still land: read before it and a
        // deleted row comes back. A refresh waits, its rows still on screen.
        // After a switch there are none to keep, so this load reads now and
        // another follows once the write can no longer land.
        let lateWriteLanded: Promise<void> | null = null;
        if (lateWrites.pending(profileId)) {
          const landed = lateWrites.settled(profileId, ABORTED_WRITE_GRACE_MS);
          if (lastLoadedProfileRef.current === profileId) {
            await landed;
            if (loadSeq !== loadSeqRef.current) return;
          } else {
            lateWriteLanded = landed;
          }
        }
        // Saves held back are sent now, and saves already sent land first, so
        // the read below includes them.
        for (const flush of beforeLoadFlushesRef.current) flush();
        await Promise.all(saveChains.values());
        // Read after the waits: a save among them drops the cache.
        const cachedRef = options?.skipStaticReference ? referenceTablesCacheRef.current : null;
        const transactions = readTransactions();
        const [
          settingsRes,
          userHolidaysRes,
          goalsRes,
          contributionsRes,
          bankAccountsRes,
          investmentHoldingsRes,
          investmentActivitiesRes,
          membershipsRes,
          debtsRes,
          debtObservationsRes,
          creditScoresRes,
          budgetCategoriesRes,
          budgetItemsRes,
          recurringBillsRes,
          transactionsRes,
          recurringTemplatesRes,
          creditBureausRes,
          holidayDefaultsRes,
          budgetPresetsRes,
          selfProfileRes,
          categoryRulesRes
        ] = await Promise.all([
          scoped(supabase.from('finance_settings').select('id, is_default, gross_salary, pension_type, pension_type_before, pension_type_since, personal_pension_percent, employer_pension_percent, student_loan_plan, tax_code, personal_allowance, weekends, bank_holidays, work_holidays, working_hours_per_day, tax_year, uk_region, pay_day_of_month, payday_schedule, payday_weekday, payday_biweekly_anchor, active_savings_types, birthday_leave_enabled, birthday_leave_rule, birthday_month, birthday_day, package_benefits, leave_policy, updated_at')),
          selectAllPages((from, to) => scoped(supabase.from('finance_user_holidays').select('id, is_default, start_date, end_date, occasion, count, type, half_day', { count: 'exact' }))
            .order('id').range(from, to), row => row.id),
          selectAllPages((from, to) => scoped(supabase.from('finance_goals').select('id, is_default, name, target_amount, current_amount, target_date, is_emergency_fund, monthly_contribution, start_date, status, emoji', { count: 'exact' }))
            .order('id').range(from, to), row => row.id),
          selectAllPages((from, to) => scoped(supabase.from('finance_goal_contributions').select('id, is_default, goal_id, amount, date, note, bank_account_id', { count: 'exact' }))
            .order('date', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to), row => row.id),
          readBankAccounts(),
          selectAllPages((from, to) => scopedByProfile(supabase.from('finance_investment_holdings').select('id, account_id, name, ticker, shares, avg_price, cost_basis_known, current_price, current_price_known, category', { count: 'exact' }))
            .order('id').range(from, to), row => row.id),
          selectAllPages((from, to) => scopedByProfile(supabase.from('finance_investment_activities').select('id, account_id, provider, activity_type, occurred_on, name, ticker, quantity, unit_price_gbp, source_reference', { count: 'exact' }))
            .order('occurred_on', { ascending: false })
            .order('id', { ascending: true })
            .range(from, to), row => row.id),
          selectAllPages((from, to) => scoped(supabase.from('finance_memberships').select('id, is_default, name, type, status, annual_fee, use_case, renews_on', { count: 'exact' }))
            .order('id').range(from, to), row => row.id),
          selectAllPages((from, to) => scoped(supabase.from('finance_debts').select('id, is_default, name, type, lender, original_amount, balance, interest_rate, min_payment, start_date, course_end_date, payoff_date, repayment_type, student_loan_plan, write_off_years, draws, rate_periods, final_payment, notes, emoji, color', { count: 'exact' }))
            .order('id').range(from, to), row => row.id),
          selectAllPages((from, to) => scopedByProfile(supabase.from('finance_debt_observations').select('id, debt_id, observed_on, balance, source, statement_date, note, created_at', { count: 'exact' }))
            .order('observed_on', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to), row => row.id),
          selectAllPages((from, to) => scoped(supabase.from('finance_credit_scores').select('id, is_default, bureau, date, score, storage_path', { count: 'exact' }))
            .order('date').order('id').range(from, to), row => row.id),
          selectAllPages((from, to) => scoped(supabase.from('finance_budget_categories').select('id, is_default, is_template, name, budgeted, group_type, emoji, budget_history', { count: 'exact' }))
            .order('id').range(from, to), row => row.id),
          selectAllPages((from, to) => scoped(supabase.from('finance_budget_items').select('id, is_default, is_template, category_id, name, budgeted, spent, linked_account_id, emoji, provider', { count: 'exact' }))
            .order('id').range(from, to), row => row.id),
          selectAllPages((from, to) => scoped(supabase.from('finance_recurring_bills').select('id, is_default, name, amount, due_date, is_paid, frequency, due_month, emoji, category, tag, linked_budget_item_id, linked_account_id, pays_account_id, provider, status, detection_key, last_paid_date, paid_for_due_date', { count: 'exact' }))
            .order('id').range(from, to), row => row.id),
          transactions,
          cachedRef ? Promise.resolve(cachedRef.recurringTemplatesRes) : readRecurringTemplates(),
          cachedRef ? Promise.resolve(cachedRef.creditBureausRes) : readCreditBureaus(),
          cachedRef ? Promise.resolve(cachedRef.holidayDefaultsRes) : readHolidayDefaults(),
          cachedRef ? Promise.resolve(cachedRef.budgetPresetsRes) : readBudgetPresets(),
          skipProfilesRead
            ? Promise.resolve(null)
            : supabase
              .from('finance_profiles')
              .select(FINANCE_PROFILE_COLUMNS)
              .order('is_self', { ascending: false }),
          // The first rule that matches wins, so the order must hold between loads.
          scopedByProfile(supabase.from('finance_category_rules').select('id, profile_id, merchant_pattern, category, rename_to, account_id, min_amount, max_amount, direction, created_at, updated_at')).order('created_at').order('id')
        ]);
        if (loadSeq !== loadSeqRef.current || profileId !== currentProfileRef.current) return;

        // Refreshes the switcher. The active profile was already resolved by
        // `loadProfiles` before this load ran -- it has to have been, or the
        // scoped queries above could not have been built -- so this only picks
        // up renames and newly added profiles. A failed refresh keeps the list
        // `loadProfiles` already put there rather than emptying the switcher.
        if (selfProfileRes && !selfProfileRes.error) {
          profilesLoadedAtRef.current = Date.now();
          setProfiles((selfProfileRes.data ?? []).map(toFinanceProfile));
        }

        if (
          !cachedRef
          && !recurringTemplatesRes.error
          && !creditBureausRes.error
          && !holidayDefaultsRes.error
          && !budgetPresetsRes.error
        ) {
          referenceTablesCacheRef.current = {
            recurringTemplatesRes,
            creditBureausRes,
            holidayDefaultsRes,
            budgetPresetsRes,
          };
        }

        // A single failing table used to `throw` here, aborting the whole load
        // and silently dropping the page back to localStorage — which is how a
        // table whose migration hadn't been applied yet could take out every
        // other tab. Instead, record what failed, skip only those state
        // updates (leaving the cached values in place rather than wiping them
        // to empty), and tell the user.
        const failedTables = ([
          ['settings', settingsRes],
          ['user_holidays', userHolidaysRes],
          ['goals', goalsRes],
          ['goal_contributions', contributionsRes],
          ['bank_accounts', bankAccountsRes],
          ['investment_holdings', investmentHoldingsRes],
          ['investment_activities', investmentActivitiesRes],
          ['memberships', membershipsRes],
          ['debts', debtsRes],
          ['debt_observations', debtObservationsRes],
          ['credit_scores', creditScoresRes],
          ['budget_categories', budgetCategoriesRes],
          ['budget_items', budgetItemsRes],
          ['recurring_bills', recurringBillsRes],
          ['transactions', transactionsRes],
          ['recurring_templates', recurringTemplatesRes],
          ['credit_bureaus', creditBureausRes],
          ['holiday_defaults', holidayDefaultsRes],
          ['budget_presets', budgetPresetsRes],
          ['category_rules', categoryRulesRes]
        ] as const).filter(([, res]) => res.error);
        // Applied once every collection is set, at the end of the load: if
        // mapping throws first, nothing is unblocked over unset state.
        const failedNames: string[] = failedTables.map(([name]) => name);
        const blockedAfterLoad = saveKeysBlockedBy(failedNames);
        let seedPresets = false;
        // The profile whose rows are on screen. When it is not this one, a
        // failed table's rows are emptied, not kept: they belong to another
        // profile, or to no load at all.
        const previousUnloaded = unloadedTablesRef.current.profileId === profileId
          ? unloadedTablesRef.current.tables
          : [];
        const { clear, unloaded, kept } = planFailedLoad({
          failed: failedNames,
          rowsOnScreenFor: lastLoadedProfileRef.current,
          loadingFor: profileId,
          previous: previousUnloaded,
          sharedLoaded: sharedLoadedRef.current,
        });
        const clearing = new Set(clear);

        if (failedTables.length > 0) {
          console.error(
            'Failed to load finance tables from Supabase:',
            failedTables.map(([name, res]) => `${name}: ${res.error?.message}`)
          );
          toast({
            title: 'Some finance data failed to load',
            description: [
              unloaded.length > 0 ? `Not shown: ${describeTables(unloaded)}.` : '',
              kept.length > 0 ? `Showing the last loaded ${describeTables(kept)}.` : '',
              'Check that all migrations have been applied.',
            ].filter(Boolean).join(' '),
            variant: 'destructive'
          });
        }

        const userSettings = latestOwnRow(settingsRes.data ?? []);
        const defaultSettings = settingsRes.data?.find(d => d.is_default);
        const activeSettings = userSettings || defaultSettings;

        const userHolidaysList = userHolidaysRes.data?.filter(d => !d.is_default) || [];
        const defaultHolidaysList = userHolidaysRes.data?.filter(d => d.is_default) || [];
        const holidaysOwned = userHolidaysList.length > 0;
        const holidays = holidaysOwned ? userHolidaysList : defaultHolidaysList;

        // Rows shown from the shared defaults get ids of this profile's own,
        // so its first save copies them (scopeToProfile); the same for goals,
        // memberships, debts and credit scores below.
        const mappedHolidays: UserHoliday[] = scopeToProfile(holidays.map(h => holidayFromRow(h)), holidaysOwned, profileId);
        if (!userHolidaysRes.error) {
          rememberStoredRows('finance_user_holidays', holidaysOwned ? mappedHolidays : [], h => holidayRow(h, profileId), profileId, true);
          markLoaded('finance_user_holidays', mappedHolidays);
          // Set whether or not a settings row loaded: leave saved against a
          // list this load did not put on screen would read as deleting every
          // holiday it lacks.
          setSettings(prev => ({ ...prev, holidaysByUser: mappedHolidays }));
        } else if (clearing.has('user_holidays')) {
          setSettings(prev => ({ ...prev, holidaysByUser: [] }));
        }

        if (activeSettings) {
          const loadedSettings: FinanceSettings = {
            grossSalary: Number(activeSettings.gross_salary) || 0,
            pensionType: asPensionType(activeSettings.pension_type),
            pensionTypeBefore: activeSettings.pension_type_before ? asPensionType(activeSettings.pension_type_before) : null,
            pensionTypeSince: activeSettings.pension_type_since,
            personalPensionPercent: Number(activeSettings.personal_pension_percent) || 0,
            employerPensionPercent: Number(activeSettings.employer_pension_percent) || 0,
            studentLoanPlan: asStudentLoanPlan(activeSettings.student_loan_plan),
            taxCode: activeSettings.tax_code || '1257L',
            personalAllowance: ukBasePersonalAllowance(activeSettings.personal_allowance == null ? undefined : Number(activeSettings.personal_allowance)),
            weekends: Number(activeSettings.weekends) || 104,
            bankHolidays: Number(activeSettings.bank_holidays) || 8,
            workHolidays: Number(activeSettings.work_holidays) || 25,
            workingHoursPerDay: Number(activeSettings.working_hours_per_day) || 7.5,
            taxYear: Number(activeSettings.tax_year) || currentTaxYear(),
            ukRegion: asUkRegion(activeSettings.uk_region),
            payDayOfMonth: activeSettings.pay_day_of_month || 25,
            paydaySchedule: asPaydaySchedule(activeSettings.payday_schedule),
            paydayWeekday: activeSettings.payday_weekday !== null ? activeSettings.payday_weekday : 5,
            paydayBiweeklyAnchor: activeSettings.payday_biweekly_anchor || DEFAULT_BIWEEKLY_ANCHOR,
            activeSavingsTypes: activeSettings.active_savings_types ?? [],
            birthdayLeaveEnabled: Boolean(activeSettings.birthday_leave_enabled),
            birthdayLeaveRule: asBirthdayLeaveRule(activeSettings.birthday_leave_rule),
            birthdayMonth: activeSettings.birthday_month ?? null,
            birthdayDay: activeSettings.birthday_day ?? null,
            packageBenefits: asPackageBenefits(activeSettings.package_benefits),
            leavePolicy: normalizeLeavePolicy(activeSettings.leave_policy as Record<string, unknown> | null),
          };
          setSettings(prev => ({
            ...prev,
            ...loadedSettings
          }));
          setPayDayInput((loadedSettings.payDayOfMonth || 25).toString());
          setPaydaySchedule(loadedSettings.paydaySchedule || 'monthly_date');
          setPaydayWeekday(loadedSettings.paydayWeekday !== undefined ? loadedSettings.paydayWeekday : 5);
          setPaydayBiweeklyAnchor(loadedSettings.paydayBiweeklyAnchor || DEFAULT_BIWEEKLY_ANCHOR);
        } else if (clearing.has('settings')) {
          // Back to the code defaults the page starts from, keeping the
          // holidays set just above.
          const blank = createDefaultFinanceSettings(ALL_SAVINGS_IDS);
          setSettings(prev => ({ ...blank, holidaysByUser: prev.holidaysByUser }));
          setPayDayInput((blank.payDayOfMonth || 25).toString());
          setPaydaySchedule(blank.paydaySchedule || 'monthly_date');
          setPaydayWeekday(blank.paydayWeekday !== undefined ? blank.paydayWeekday : 5);
          setPaydayBiweeklyAnchor(blank.paydayBiweeklyAnchor || DEFAULT_BIWEEKLY_ANCHOR);
        }

        const userGoals = goalsRes.data?.filter(d => !d.is_default) || [];
        const defaultGoals = goalsRes.data?.filter(d => d.is_default) || [];
        const goalsOwned = userGoals.length > 0;
        const activeGoals = goalsOwned ? userGoals : defaultGoals;
        const activeContributions = contributionsRes.data || [];

        const mappedGoals: Goal[] = scopeToProfile(activeGoals.map(g => goalFromRow(g, scopeToProfile(
          activeContributions
            .filter(c => c.goal_id === g.id && c.is_default === g.is_default)
            .map(c => contributionFromRow(c)),
          goalsOwned,
          profileId,
        ))), goalsOwned, profileId);
        // A transaction linked to a shared goal follows it to this profile's copy.
        goalIdsRef.current = new Map(activeGoals.map((g, at) => [g.id, mappedGoals[at].id]));
        if (!goalsRes.error && !contributionsRes.error) {
          setGoals(mappedGoals);
          if (mappedGoals.length > 0) setSelectedGoalId(mappedGoals[0].id);
          rememberStoredRows('finance_goals', goalsOwned ? mappedGoals : [], g => goalRow(g, profileId), profileId, true);
          rememberStoredRows('finance_goal_contributions', goalsOwned ? contributionsOf(mappedGoals) : [], c => contributionRow(c, profileId), profileId, true);
          markLoaded('finance_goals', mappedGoals);
          markLoaded('finance_goal_contributions', mappedGoals.flatMap(g => g.contributions));
        } else if (clearing.has('goals') || clearing.has('goal_contributions')) {
          setGoals([]);
          setSelectedGoalId(null);
        }

        if (!bankAccountsRes.error) {
          applyBankAccounts(bankAccountsRes, profileId);
        } else if (clearing.has('bank_accounts')) {
          setBankAccounts([]);
        }

        const mappedInvestmentHoldings: InvestmentHolding[] = (investmentHoldingsRes.data ?? []).map(holding => ({
          id: holding.id,
          accountId: holding.account_id ?? undefined,
          name: holding.name,
          ticker: holding.ticker ?? undefined,
          shares: Number(holding.shares),
          avgPrice: Number(holding.avg_price),
          costBasisKnown: holding.cost_basis_known ?? true,
          currentPrice: Number(holding.current_price),
          currentPriceKnown: holding.current_price_known ?? true,
          category: asInvestmentCategory(holding.category),
        }));
        if (!investmentHoldingsRes.error) {
          rememberStoredRows('finance_investment_holdings', mappedInvestmentHoldings, h => holdingRow(h, profileId), profileId, true);
          markLoaded('finance_investment_holdings', mappedInvestmentHoldings);
          setInvestmentHoldings(mappedInvestmentHoldings);
        }
        else if (clearing.has('investment_holdings')) setInvestmentHoldings([]);

        const mappedInvestmentActivities: InvestmentActivity[] = (investmentActivitiesRes.data ?? []).map(activity => ({
          id: activity.id,
          accountId: activity.account_id,
          provider: activity.provider === 'kraken' ? 'kraken' : 'trading212',
          activityType: activity.activity_type === 'sell' ? 'sell' : 'buy',
          occurredOn: activity.occurred_on,
          name: activity.name,
          ticker: activity.ticker ?? undefined,
          quantity: Number(activity.quantity),
          unitPriceGbp: activity.unit_price_gbp === null ? undefined : Number(activity.unit_price_gbp),
          sourceReference: activity.source_reference,
        }));
        if (!investmentActivitiesRes.error) setInvestmentActivities(mappedInvestmentActivities);
        else if (clearing.has('investment_activities')) setInvestmentActivities([]);

        const userMemberships = membershipsRes.data?.filter(d => !d.is_default) || [];
        const defaultMemberships = membershipsRes.data?.filter(d => d.is_default) || [];
        const membershipsOwned = userMemberships.length > 0;
        const activeMemberships = membershipsOwned ? userMemberships : defaultMemberships;

        const mappedMemberships: Membership[] = scopeToProfile(activeMemberships.map(m => membershipFromRow(m)), membershipsOwned, profileId);
        if (!membershipsRes.error) {
          setMemberships(mappedMemberships);
          rememberStoredRows('finance_memberships', membershipsOwned ? mappedMemberships : [], m => membershipRow(m, profileId), profileId, true);
          markLoaded('finance_memberships', mappedMemberships);
        } else if (clearing.has('memberships')) {
          setMemberships([]);
        }

        const mappedObservations: DebtObservation[] = (debtObservationsRes.data || []).map(o => ({
          id: o.id,
          debtId: o.debt_id,
          observedOn: o.observed_on,
          balance: Number(o.balance) || 0,
          source: (o.source as 'manual' | 'statement' | 'provider') || 'manual',
          statementDate: o.statement_date || undefined,
          note: o.note || undefined,
          createdAt: o.created_at || undefined,
        }));
        if (!debtObservationsRes.error) setDebtObservations(mappedObservations);
        else if (clearing.has('debt_observations')) setDebtObservations([]);

        const userDebts = debtsRes.data?.filter(d => !d.is_default) || [];
        const defaultDebts = debtsRes.data?.filter(d => d.is_default) || [];
        const debtsOwned = userDebts.length > 0;
        const activeDebts = debtsOwned ? userDebts : defaultDebts;

        const mappedDebts: Debt[] = scopeToProfile(activeDebts.map(d => {
          const debtObs = mappedObservations.filter(o => o.debtId === d.id);
          const latestObs = debtObs.length > 0
            ? [...debtObs].sort(oldestReadingFirst).pop()
            : undefined;
          const debt = debtFromRow(d);
          return { ...debt, balance: latestObs ? latestObs.balance : debt.balance, observations: debtObs };
        }), debtsOwned, profileId);
        if (!debtsRes.error) {
          setDebts(mappedDebts);
          rememberStoredRows('finance_debts', debtsOwned ? mappedDebts : [], d => debtRow(d, profileId), profileId, true);
          markLoaded('finance_debts', mappedDebts);
        } else if (clearing.has('debts')) {
          setDebts([]);
        }

        const userCreditScores = creditScoresRes.data?.filter(d => !d.is_default) || [];
        const defaultCreditScores = creditScoresRes.data?.filter(d => d.is_default) || [];
        const scoresOwned = userCreditScores.length > 0;
        const activeCreditScores = scoresOwned ? userCreditScores : defaultCreditScores;

        const scoresFor = (bureau: string) =>
          scopeToProfile(activeCreditScores.filter(s => s.bureau === bureau).map(s => creditScoreFromRow(s)), scoresOwned, profileId);
        const scoresObj: CreditScores = {
          experian: scoresFor('experian'),
          transunion: scoresFor('transunion'),
          equifax: scoresFor('equifax'),
        };
        if (!creditScoresRes.error) {
          setCreditScores(scoresObj);
          rememberStoredRows('finance_credit_scores', scoresOwned ? scoresOf(scoresObj) : [], sc => creditScoreRow(sc, profileId), profileId, true);
          markLoaded('finance_credit_scores', scoresOf(scoresObj).map(sc => sc.score));
        } else if (clearing.has('credit_scores')) {
          setCreditScores({ experian: [], transunion: [], equifax: [] });
        }

        const userBudgetCats = budgetCategoriesRes.data?.filter(d => !d.is_default && !d.is_template) || [];
        const defaultBudgetCats = budgetCategoriesRes.data?.filter(d => d.is_default && !d.is_template) || [];
        const activeBudgetCats = userBudgetCats.length > 0 ? userBudgetCats : defaultBudgetCats;
        const budgetItems = budgetItemsRes.data || [];

        const mappedBudgetCategories: BudgetCategory[] = activeBudgetCats.map(cat => {
          const catItems = budgetItems
            .filter(item => item.category_id === cat.id && item.is_default === cat.is_default && item.is_template === cat.is_template)
            .map(item => ({
              id: item.id,
              name: item.name,
              budgeted: Number(item.budgeted) || 0,
              spent: Number(item.spent) || 0,
              linkedAccountId: item.linked_account_id || undefined,
              emoji: item.emoji || undefined,
              provider: item.provider || undefined
            }));
          return {
            id: cat.id,
            name: cat.name,
            budgeted: Number(cat.budgeted) || 0,
            group: asBudgetGroup(cat.group_type),
            items: catItems,
            emoji: cat.emoji || undefined,
            history: readHistory(cat.budget_history),
          };
        });

        // Anything this profile does not own as a row -- the shared defaults,
        // the code defaults merged in -- gets an id of its own before a save
        // can reach it (save-safety.ts). Either table failing leaves the
        // budget as it was: categories without their items would save as
        // "delete every item".
        const ownBudgetCatIds = new Set(userBudgetCats.length > 0 ? userBudgetCats.map(c => c.id) : []);
        const loadedBudget = materialiseBudgetForProfile(
          sanitizeBudgetCategories(mergeMissingDefaultCategories(mappedBudgetCategories, DEFAULT_BUDGET_CATEGORIES)),
          ownBudgetCatIds,
          profileId,
        );
        const budgetLoaded = !budgetCategoriesRes.error && !budgetItemsRes.error;
        if (budgetLoaded) {
          const owned = loadedBudget.filter(c => ownBudgetCatIds.has(c.id));
          rememberStoredRows('finance_budget_categories', owned, c => budgetCategoryRow(c, profileId), profileId, true);
          rememberStoredRows('finance_budget_items', budgetItemsOf(owned), i => budgetItemRow(i, profileId), profileId, true);
          markLoaded('finance_budget_categories', loadedBudget);
          markLoaded('finance_budget_items', budgetItemsOf(loadedBudget).map(i => i.item));
          setBudgetCategories(loadedBudget);
        }
        else if (clearing.has('budget_categories') || clearing.has('budget_items')) setBudgetCategories([]);

        const userRecurrings = recurringBillsRes.data?.filter(d => !d.is_default) || [];
        const defaultRecurrings = recurringBillsRes.data?.filter(d => d.is_default) || [];
        const activeRecurrings = userRecurrings.length > 0 ? userRecurrings : defaultRecurrings;

        const mappedRecurrings: RecurringBill[] = activeRecurrings.map(r => ({
          id: r.id,
          name: r.name,
          amount: Number(r.amount) || 0,
          dueDate: r.due_date,
          isPaid: r.is_paid,
          frequency: asFrequency(r.frequency),
          dueMonth: r.due_month || undefined,
          emoji: r.emoji || undefined,
          category: r.category || undefined,
          tag: r.tag || undefined,
          linkedBudgetItemId: r.linked_budget_item_id || undefined,
          linkedAccountId: r.linked_account_id || undefined,
          paysAccountId: r.pays_account_id || undefined,
          provider: r.provider || undefined,
          status: r.status === 'inactive' || r.status === 'dismissed' ? r.status : 'active',
          detectionKey: r.detection_key || undefined,
          lastPaidDate: r.last_paid_date || undefined,
          paidForDueDate: r.paid_for_due_date || undefined
        }));
        if (!recurringBillsRes.error) {
          const loadedBills = materialiseRecurringsForProfile(
            mappedRecurrings,
            new Set(userRecurrings.map(r => r.id)),
            profileId,
            budgetLoaded ? loadedBudget : null,
          );
          rememberStoredRows('finance_recurring_bills', userRecurrings.length ? loadedBills : [], r => recurringRow(r, profileId), profileId, true);
          markLoaded('finance_recurring_bills', loadedBills);
          setRecurrings(loadedBills);
        } else if (clearing.has('recurring_bills')) {
          setRecurrings([]);
        }

        const loadedRules: CategoryRule[] = (categoryRulesRes?.data ?? []).map(r => ({
          id: r.id,
          profile_id: r.profile_id,
          merchant_pattern: r.merchant_pattern,
          category: r.category,
          rename_to: r.rename_to,
          // Read back, or a spend-only rule would file money in after a reload.
          account_id: r.account_id,
          min_amount: r.min_amount,
          max_amount: r.max_amount,
          direction: r.direction === 'spend' || r.direction === 'income' ? r.direction : null,
          created_at: r.created_at,
          updated_at: r.updated_at,
        }));
        if (!categoryRulesRes?.error) {
          setCategoryRules(loadedRules);
        } else if (clearing.has('category_rules')) {
          setCategoryRules([]);
        }
        // The rules transactions are shown with: those read now, or, when the
        // read failed, those on screen -- unless they were emptied above.
        // Applying none would show every transaction's raw category as if no
        // rule existed.
        const rulesShown = !categoryRulesRes?.error
          ? loadedRules
          : clearing.has('category_rules') ? [] : categoryRulesRef.current;

        if (!transactionsRes.error) {
          applyTransactions(transactionsRes, profileId, rulesShown);
        } else if (clearing.has('transactions')) {
          setMockTransactions([]);
        }
        // Kept transactions stay exactly as shown, rules and edits included:
        // rebuilding them from the last load would undo every review, delete
        // and addition since.

        const userTemplates = latestSavedList(recurringTemplatesRes.data);
        const defaultTemplates = recurringTemplatesRes.data?.filter(d => d.is_default) || [];
        const activeTemplates = userTemplates.length > 0 ? userTemplates : defaultTemplates;

        const mappedTemplates: RecurringTemplate[] = activeTemplates.map(t => ({
          name: t.name,
          category: t.category,
          emoji: t.emoji || '',
          tag: t.tag || '',
          defaultAmount: Number(t.default_amount) || 0,
          frequency: asFrequency(t.frequency),
          linkedBudgetItemId: t.linked_budget_item_id || '',
          budgetCategoryName: t.budget_category_name || undefined
        }));
        if (mappedTemplates.length > 0) {
          setRecurringTemplates(mappedTemplates);
        } else {
          setRecurringTemplates(prev => prev.length > 0 ? prev : DEFAULT_RECURRING_TEMPLATES);
        }

        const userBureaus = latestSavedList(creditBureausRes.data);
        const defaultBureaus = creditBureausRes.data?.filter(d => d.is_default) || [];
        const activeBureaus = userBureaus.length > 0 ? userBureaus : defaultBureaus;

        const mappedBureaus: CreditBureauConfig[] = activeBureaus.map(b => ({
          key: asBureauKey(b.key),
          label: b.label,
          emoji: b.emoji || '',
          color: b.color || '',
          maxScore: b.max_score,
          gradient: b.gradient || ''
        }));
        if (!creditBureausRes.error) setCreditBureaus(mappedBureaus);

        const userHolidayDefaults = latestSavedList(holidayDefaultsRes.data);
        const defaultHolidayDefaults = holidayDefaultsRes.data?.filter(d => d.is_default) || [];
        const activeHolidayDefaults = userHolidayDefaults.length > 0 ? userHolidayDefaults : defaultHolidayDefaults;

        const mappedHolidayDefaults: Record<number, { count: number; dates: string; occasion: string }> = {};
        activeHolidayDefaults.forEach(hd => {
          mappedHolidayDefaults[hd.month_index] = {
            count: Number(hd.count) || 0,
            dates: hd.dates || '',
            occasion: hd.occasion || ''
          };
        });
        if (!holidayDefaultsRes.error) setHolidayDefaults(mappedHolidayDefaults);

        const userDefaultBudgetCats = budgetCategoriesRes.data?.filter(d => !d.is_default && d.is_template) || [];
        const defaultDefaultBudgetCats = budgetCategoriesRes.data?.filter(d => d.is_default && d.is_template) || [];
        const activeDefaultBudgetCats = userDefaultBudgetCats.length > 0 ? userDefaultBudgetCats : defaultDefaultBudgetCats;

        const mappedDefaultBudgetCategories: BudgetCategory[] = activeDefaultBudgetCats.map(cat => {
          const catItems = budgetItems
            .filter(item => item.category_id === cat.id && item.is_default === cat.is_default && item.is_template === cat.is_template)
            .map(item => ({
              id: item.id,
              name: item.name,
              budgeted: Number(item.budgeted) || 0,
              spent: Number(item.spent) || 0,
              linkedAccountId: item.linked_account_id || undefined,
              emoji: item.emoji || undefined
            }));
          return {
            id: cat.id,
            name: cat.name,
            budgeted: Number(cat.budgeted) || 0,
            group: asBudgetGroup(cat.group_type),
            items: catItems,
            emoji: cat.emoji || undefined
          };
        });
        if (mappedDefaultBudgetCategories.length > 0) {
          setDefaultBudgetCategories(mappedDefaultBudgetCategories);
        } else {
          setDefaultBudgetCategories(prev => prev.length > 0 ? prev : DEFAULT_CATEGORY_TEMPLATES);
        }

        const userPresets = latestSavedList(budgetPresetsRes.data);
        const defaultPresets = budgetPresetsRes.data?.filter(d => d.is_default) || [];
        const activePresets = userPresets.length > 0 ? userPresets : defaultPresets;

        const presetsObj: Record<string, CategoryPreset[]> = {};
        activePresets.forEach(p => {
          if (!presetsObj[p.preset_type]) {
            presetsObj[p.preset_type] = [];
          }
          presetsObj[p.preset_type].push({
            name: p.name,
            emoji: p.emoji || '',
            group: asBudgetGroup(p.group_type)
          });
        });

        if (activePresets.length > 0) {
          setPresets(prev => {
            const merged = {
              ...prev,
              ...presetsObj
            };
            return merged;
          });
        } else if (!budgetPresetsRes.error) {
          seedPresets = true;
        }

        // Reconstruct databaseDefaults map
        const defaultsMap: DatabaseDefaults = {};
        if (defaultSettings) {
          defaultsMap['settings'] = {
            grossSalary: Number(defaultSettings.gross_salary) || 0,
            pensionType: asPensionType(defaultSettings.pension_type),
            pensionTypeBefore: defaultSettings.pension_type_before ? asPensionType(defaultSettings.pension_type_before) : null,
            pensionTypeSince: defaultSettings.pension_type_since,
            personalPensionPercent: Number(defaultSettings.personal_pension_percent) || 0,
            employerPensionPercent: Number(defaultSettings.employer_pension_percent) || 0,
            studentLoanPlan: asStudentLoanPlan(defaultSettings.student_loan_plan),
            taxCode: defaultSettings.tax_code || '1257L',
            personalAllowance: ukBasePersonalAllowance(defaultSettings.personal_allowance == null ? undefined : Number(defaultSettings.personal_allowance)),
            weekends: Number(defaultSettings.weekends) || 104,
            bankHolidays: Number(defaultSettings.bank_holidays) || 8,
            workHolidays: Number(defaultSettings.work_holidays) || 25,
            workingHoursPerDay: Number(defaultSettings.working_hours_per_day) || 7.5,
            // This is the shared template every new profile and "reset to defaults"
            // starts from, not a profile's own settings, so the stored value is
            // never trusted here: it would otherwise pin every future profile to
            // whichever tax year the row was last written with.
            taxYear: currentTaxYear(),
            ukRegion: asUkRegion(defaultSettings.uk_region),
            payDayOfMonth: defaultSettings.pay_day_of_month || 25,
            paydaySchedule: asPaydaySchedule(defaultSettings.payday_schedule),
            paydayWeekday: defaultSettings.payday_weekday !== null ? defaultSettings.payday_weekday : 5,
            paydayBiweeklyAnchor: defaultSettings.payday_biweekly_anchor || DEFAULT_BIWEEKLY_ANCHOR,
            activeSavingsTypes: defaultSettings.active_savings_types || [],
            birthdayLeaveEnabled: Boolean(defaultSettings.birthday_leave_enabled),
            birthdayLeaveRule: asBirthdayLeaveRule(defaultSettings.birthday_leave_rule),
            birthdayMonth: defaultSettings.birthday_month ?? null,
            birthdayDay: defaultSettings.birthday_day ?? null,
            packageBenefits: asPackageBenefits(defaultSettings.package_benefits),
            leavePolicy: normalizeLeavePolicy(defaultSettings.leave_policy as Record<string, unknown> | null),
            // Ids of this profile's own, so a reset saves copies rather than
            // writing (or deleting) against the shared rows.
            holidaysByUser: scopeToProfile(defaultHolidaysList.map(h => holidayFromRow(h)), false, profileId),
          };
        }
        defaultsMap['recurring_templates'] = defaultTemplates.map(t => ({
          name: t.name,
          category: t.category,
          emoji: t.emoji || '',
          tag: t.tag || '',
          defaultAmount: Number(t.default_amount) || 0,
          frequency: asFrequency(t.frequency),
          linkedBudgetItemId: t.linked_budget_item_id || '',
          budgetCategoryName: t.budget_category_name || undefined
        }));
        defaultsMap['credit_bureaus'] = defaultBureaus.map(b => ({
          key: asBureauKey(b.key),
          label: b.label,
          emoji: b.emoji || '',
          color: b.color || '',
          maxScore: b.max_score,
          gradient: b.gradient || ''
        }));
        defaultsMap['holiday_defaults'] = mappedHolidayDefaults;
        defaultsMap['default_budget_categories'] = defaultDefaultBudgetCats.map(cat => ({
          id: cat.id,
          name: cat.name,
          budgeted: Number(cat.budgeted) || 0,
          group: asBudgetGroup(cat.group_type),
          emoji: cat.emoji || undefined,
          items: budgetItems
            .filter(item => item.category_id === cat.id && item.is_default && item.is_template)
            .map(item => ({
              id: item.id,
              name: item.name,
              budgeted: Number(item.budgeted) || 0,
              spent: Number(item.spent) || 0,
              linkedAccountId: item.linked_account_id || undefined,
              emoji: item.emoji || undefined
            }))
        }));
        defaultsMap['budget_presets'] = presetsObj;
        setDatabaseDefaults(defaultsMap);

        recordUnloadedTables(profileId, unloaded);
        for (const [name, res] of [
          ['recurring_templates', recurringTemplatesRes],
          ['credit_bureaus', creditBureausRes],
          ['holiday_defaults', holidayDefaultsRes],
          ['budget_presets', budgetPresetsRes],
        ] as const) {
          if (!res.error) sharedLoadedRef.current.add(name);
        }
        blockedSaveKeysRef.current.set(profileId, blockedAfterLoad);
        lastLoadedProfileRef.current = profileId;
        // A partial load does not count as fresh, so the next visit retries it.
        lastLoadedAtRef.current = failedTables.length === 0 ? Date.now() : 0;
        if (seedPresets) saveDataToSupabase('budget_presets', ALL_PRESETS_FALLBACK);
        // Scheduled here, not where the wait began, so it cannot cut this load short.
        void lateWriteLanded?.then(() => {
          if (loadSeq === loadSeqRef.current) void fetchSupabaseData();
        });
      } catch (err) {
        console.error('Error fetching settings from Supabase:', err);
        // Some collections may be half set: none is safe to save.
        if (loadSeq === loadSeqRef.current) {
          const rowsWereOwn = lastLoadedProfileRef.current === profileId;
          blockedSaveKeysRef.current.set(profileId, new Set(ALL_GUARDED_SAVE_KEYS));
          lastLoadedProfileRef.current = null;
          // After a switch, what is on screen is the previous profile's rows
          // or a mix: the page shows only the notice until a load lands. On
          // a refresh the rows were this profile's own, so they stay. Either
          // way the next load empties whatever still fails.
          if (!rowsWereOwn) recordUnloadedTables(profileId, [...PROFILE_COLLECTIONS]);
        }
      } finally {
        if (loadSeq === loadSeqRef.current) {
          setLoadingDb(false);
          setLoadedProfileId(profileId);
        }
      }
  };

  // Step one: resolve the profile. Nothing profile-scoped may be read until
  // this lands, so it is a separate effect rather than part of the load.
  useEffect(() => {
    if (!isAdmin || !authUserId) return;
    void loadProfiles();
  }, [isAdmin, authUserId, loadProfiles]);

  // Step two: the ledger, always scoped.
  //
  // Gated on `profileId` rather than merely reacting to it. Previously this ran
  // as soon as `isAdmin` turned true, with profileId still null, so the first
  // pass fetched every profile's rows unfiltered and a second pass re-fetched
  // them scoped -- two full loads of twenty-odd tables, the first of them
  // showing one profile's totals under another profile's name.
  useEffect(() => {
    if (!isAdmin || !profileId) return;
    fetchSupabaseData();
    // Refetches when the switcher changes profile: `scoped` filters on
    // profileId, so the whole ledger is a different set of rows (7.2d).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, profileId]);

  /**
   * Re-reads the ledger and every per-profile read when this profile's rows
   * are older than `maxAgeMs`, or never finished loading.
   *
   * The provider outlives the finance page -- FinanceSession keeps it mounted
   * for the admin's session -- so returning to /finance no longer remounts it
   * and re-runs the effects above. This stands in for that: the page calls it
   * on mount, the rows already on screen stay while it runs, and a load in
   * flight is left to finish rather than superseded.
   */
  const refreshIfStale = (maxAgeMs: number) => {
    if (!isAdmin) return;
    // The profiles themselves failed -- possibly on an idle warm-up, from
    // another page -- so retry them rather than show the error a fresh mount
    // would have retried past.
    if (profileLoadState === 'error') {
      void loadProfiles();
      return;
    }
    if (!profileId || loadingDb) return;
    const loaded = lastLoadedProfileRef.current === profileId;
    if (loaded && Date.now() - lastLoadedAtRef.current < maxAgeMs) return;
    void fetchSupabaseData({ skipStaticReference: true });
    void readSideLists(profileId);
  };

  // Everything shown as not loaded for the profile on screen.
  const unloaded = useMemo(() => [
    ...(unloadedTables.profileId === profileId ? unloadedTables.tables : []),
    ...(unloadedLists.profileId === profileId ? unloadedLists.lists : []),
  ], [unloadedTables, unloadedLists, profileId]);

  /** Reads again everything the not-loaded notice can name. */
  const retryUnloaded = () => {
    if (!isAdmin || !profileId || loadingDb) return;
    void fetchSupabaseData();
    void readSideLists(profileId);
  };

  /** Tables saved row by row, never whole (save-safety.ts). */
  type RowTable =
    | 'finance_transactions' | 'finance_bank_accounts'
    | 'finance_goals' | 'finance_goal_contributions'
    | 'finance_memberships' | 'finance_debts' | 'finance_credit_scores'
    | 'finance_investment_holdings'
    | 'finance_budget_categories'
    | 'finance_budget_items'
    | 'finance_recurring_bills'
    | 'finance_user_holidays';
  const ROW_TABLES: readonly RowTable[] = [
    'finance_transactions', 'finance_bank_accounts',
    'finance_goals', 'finance_goal_contributions',
    'finance_memberships', 'finance_debts', 'finance_credit_scores',
    'finance_investment_holdings',
    'finance_budget_categories',
    'finance_budget_items',
    'finance_recurring_bills',
    'finance_user_holidays',
  ];

  /**
   * Records rows as read or written, owned by `owner` (null: shared). A load
   * starts a new generation, and every row keeps its copy per recent
   * generation, so a list built before a load -- however many loads before --
   * does not write back what a later load brought in (planRowWrites). A load
   * also forgets the owner's rows it no longer returns.
   */
  const rememberStoredRows = <T extends object>(
    table: RowTable,
    rows: readonly T[],
    toRow: (row: T) => Record<string, unknown>,
    owner: string | null,
    fromLoad = false,
  ) => {
    const generationKey = `${table}:${profileId}`;
    const generation = (loadGenerationRef.current.get(generationKey) ?? 0) + (fromLoad ? 1 : 0);
    loadGenerationRef.current.set(generationKey, generation);
    const stored = storedRowsRef.current.get(table) ?? new Map<string, StoredRow>();
    const returned = new Set<string>();
    for (const row of rows) {
      const asStored = toRow(row);
      const id = asStored.id as string;
      const known = stored.get(id);
      returned.add(id);
      storedRowObjectsRef.current.set(row, generation);
      stored.set(id, {
        profileId: owner,
        row: asStored,
        firstSeen: known?.firstSeen ?? generation,
        seen: recordSeen(known?.seen ?? [], generation, asStored),
      });
    }
    if (fromLoad) {
      for (const [id, known] of stored) {
        if (known.profileId === profileId && !returned.has(id)) stored.delete(id);
      }
    }
    storedRowsRef.current.set(table, stored);
  };

  /** Restarts the deadline of the save running for `table`'s key. */
  const markSaveProgress = (table: RowTable) => saveProgressRef.current.get(SAVE_KEY_OF[table])?.();

  const loadGenerationOf = (table: RowTable) => loadGenerationRef.current.get(`${table}:${profileId}`) ?? 0;

  /** Records what a load of `table` put on screen, for listGenerationOf. */
  const markLoaded = (table: RowTable, objects: readonly object[]) => {
    const generation = loadGenerationOf(table);
    for (const object of objects) loadedObjectsRef.current.set(object, generation);
  };

  /**
   * Writes a table saved row by row. Never "make the table equal this list":
   * the list may predate rows a sync or another device added or changed
   * since. Known rows get only their changed columns, by id and profile; new
   * rows are inserted. `deleteMissing` deletes the rows the list was built
   * from and no longer holds (planRowDeletes); otherwise deletes go through
   * deleteFinanceRows, by id. `asLoaded` runs a stored row through the
   * load's mapping, so a row found already saved is compared as the page
   * would show it. `loadedAs` names the object a load produced for a row the
   * list wraps (a contribution inside its goal). `releases` marks a patch
   * that frees a unique slot, sent before patches that may take it.
   */
  const writeEditedRows = async <T extends object>(
    table: RowTable,
    rows: readonly T[],
    toRow: (row: T) => Record<string, unknown>,
    requestedAtGeneration: number,
    { deleteMissing = false, deferDeletes, asLoaded, loadedAs, releases }: {
      deleteMissing?: boolean;
      deferDeletes?: Array<() => Promise<void>>;
      asLoaded?: (saved: Record<string, unknown>) => Record<string, unknown>;
      loadedAs?: (row: T) => object;
      releases?: (patch: Record<string, unknown>) => boolean;
    } = {},
  ) => {
    if (!profileId) return;
    const owner = profileId;
    const stored = storedRowsRef.current.get(table) ?? new Map<string, StoredRow>();
    storedRowsRef.current.set(table, stored);
    const generation = loadGenerationOf(table);
    // The load the list was built in: the oldest load any of its unedited
    // rows came from, or when the save was asked for (a list of edited copies
    // alone carries no load of its own).
    const listGeneration = listGenerationOf(
      rows,
      row => loadedObjectsRef.current.get(loadedAs ? loadedAs(row) : row) ?? storedRowObjectsRef.current.get(row),
      requestedAtGeneration,
    );
    const edited = rowsToWrite(rows, row => storedRowObjectsRef.current.has(row));
    const deletes = deleteMissing
      ? planRowDeletes(new Set(rows.map(row => toRow(row).id as string)), stored, owner, listGeneration)
      : [];
    if (edited.length === 0 && deletes.length === 0) return;
    const byId = new Map(edited.map(row => [toRow(row).id as string, row]));
    const { inserts, updates, notOwned } = planRowWrites(
      [...byId].map(([id, row]) => ({ id, row: toRow(row) })),
      stored,
      owner,
      listGeneration,
      generation,
    );
    const rejected = [...notOwned];

    // A load that landed while this save ran has recorded newer rows than the
    // ones sent here; what it recorded stands, and the next load settles it.
    const stillCurrent = () => loadGenerationOf(table) === generation;
    const record = (id: string, row: T | undefined, asStored: Record<string, unknown>) => {
      const known = stored.get(id);
      if (row) storedRowObjectsRef.current.set(row, generation);
      stored.set(id, {
        profileId: owner,
        row: asStored,
        firstSeen: known?.firstSeen ?? generation,
        seen: recordSeen(known?.seen ?? [], generation, asStored),
      });
    };
    // Inserted rows are stored whole.
    const rememberWhole = (ids: Iterable<string>) => {
      if (!stillCurrent()) return;
      for (const id of ids) {
        const row = byId.get(id);
        if (row) record(id, row, toRow(row));
      }
    };
    // An updated row is stored as it was plus what was sent: a column left out
    // as stale still holds the database's value, so a later edit back to the
    // old value differs from it and is sent.
    const rememberPatched = (ids: Iterable<string>, patch: Record<string, unknown>) => {
      if (!stillCurrent()) return;
      for (const id of ids) {
        const known = stored.get(id);
        if (known) record(id, byId.get(id), { ...known.row, ...patch });
      }
    };

    // ON CONFLICT DO NOTHING: an insert never overwrites. Rows are remembered
    // per request, so a failure part-way does not re-send what already landed.
    const insertRows = async (payloads: Record<string, unknown>[]) => {
      const taken: string[] = [];
      for (const chunk of inChunks(payloads, 100)) {
        const { data, error } = await supabase
          .from<RowTable, never>(table)
          .upsert(chunk as never, { onConflict: 'id', ignoreDuplicates: true })
          .select('id');
        if (error) throw error;
        markSaveProgress(table);
        const written = new Set(((data ?? []) as { id: string }[]).map(row => row.id));
        rememberWhole(written);
        for (const payload of chunk) {
          if (!written.has(payload.id as string)) taken.push(payload.id as string);
        }
      }
      return taken;
    };

    // An id that is already taken, found under this profile: a row this page
    // never read (a statement imported in another tab) or its own insert
    // whose answer was lost. NOT written: overwriting would undo whatever was
    // decided on it elsewhere. The saved row becomes the baseline, compared as
    // the load would show it; where it differs from the page's copy, the page
    // reloads to show what is saved. Only ids not found under this profile
    // belong to someone else.
    let alreadyExisted = 0;
    const recordExisting = async (ids: string[]) => {
      const sample = byId.get(ids[0]);
      const columns = sample ? Object.keys(toRow(sample)).join(', ') : 'id';
      for (const chunk of inChunks(ids, 100)) {
        const { data, error } = await supabase
          .from<RowTable, never>(table)
          .select(columns)
          .eq('profile_id', owner)
          .in('id', chunk);
        if (error) throw error;
        markSaveProgress(table);
        const found = new Map(((data ?? []) as Record<string, unknown>[]).map(row => [row.id as string, row]));
        for (const id of chunk) {
          const saved = found.get(id);
          const row = byId.get(id);
          if (!saved || !row || saved.is_template || saved.is_default) {
            rejected.push(id);
            continue;
          }
          const baseline = asLoaded ? asLoaded(saved) : saved;
          if (Object.keys(changedColumns(baseline, toRow(row))).length > 0) alreadyExisted += 1;
          if (stillCurrent()) record(id, row, baseline);
        }
      }
    };

    const budget = table === 'finance_budget_categories' || table === 'finance_budget_items';
    const remove = async () => {
      for (const chunk of inChunks(deletes, 100)) {
        if (table === 'finance_budget_categories') {
          // A new child from another tab must not be lost to the cascading FK.
          const { data, error } = await supabase.from('finance_budget_items')
            .select('id').in('category_id', chunk).limit(1);
          if (error) throw error;
          if (!data || data.length) throw new Error('Budget items changed while saving');
        }
        const query = supabase.from<RowTable, never>(table).delete()
          .eq('profile_id', owner).in('id', chunk);
        if (table !== 'finance_investment_holdings') query.eq('is_default', false);
        if (budget) query.eq('is_template', false);
        const { data, error } = await query.select('id');
        if (error) throw error;
        if (data?.length !== chunk.length) throw new Error('Removal unconfirmed');
        markSaveProgress(table);
        for (const id of chunk) stored.delete(id);
      }
    };
    // Goals release unique slots first. Portfolio, bill and budget removals
    // wait until every replacement has been written.
    if (deferDeletes) deferDeletes.push(remove);
    else await remove();
    for (const { patch, ids } of releases ? orderUpdates(updates, releases) : updates) {
      for (const chunk of inChunks(ids, 100)) {
        const changes = table === 'finance_investment_holdings' ? { ...patch, updated_at: new Date().toISOString() } : patch;
        const query = supabase.from<RowTable, never>(table).update(changes as never)
          .eq('profile_id', owner).in('id', chunk);
        if (budget) query.eq('is_template', false).eq('is_default', false);
        if (table === 'finance_recurring_bills') query.eq('is_default', false);
        const { data, error } = await query.select('id');
        if (error) throw error;
        markSaveProgress(table);
        const updated = new Set(((data ?? []) as { id: string }[]).map(row => row.id));
        rememberPatched(updated, patch);
        // A stale edit must never restore a deleted row or an obsolete document path.
        if (chunk.some(id => !updated.has(id))) {
          if (!deferDeletes && table !== 'finance_credit_scores') {
            window.setTimeout(() => { void fetchSupabaseData({ skipStaticReference: true }); }, 0);
          }
          throw new Error('A row changed while saving');
        }
      }
    }
    await recordExisting(await insertRows(inserts));

    if (alreadyExisted > 0) {
      toast({
        title: 'Already saved',
        description: `${alreadyExisted} row${alreadyExisted === 1 ? ' was' : 's were'} already saved, possibly changed on another device, and ${alreadyExisted === 1 ? 'was' : 'were'} kept as saved. Reloading to show ${alreadyExisted === 1 ? 'it' : 'them'}.`,
      });
      // After this save settles: the load waits for the save queue.
      window.setTimeout(() => { void fetchSupabaseData(); }, 0);
    }
    if (rejected.length > 0) {
      toast({
        title: 'Some changes not saved',
        description: `${rejected.length} row${rejected.length === 1 ? '' : 's'} belong to another profile or the shared defaults.`,
        variant: 'destructive',
      });
      // Not retried on every later save.
      for (const id of rejected) {
        const row = byId.get(id);
        if (row) storedRowObjectsRef.current.set(row, generation);
      }
    }
    if (alreadyExisted || rejected.length) throw new Error('Conflicting finance rows');
  };

  // A request that never settles would otherwise hold every later save of
  // that collection behind it, silently.
  const SAVE_TIMEOUT_MS = 30_000;

  const enqueueSave = (key: string, run: () => Promise<boolean>): Promise<boolean> => {
    const lateWriteOwner = PROFILE_SCOPED_SAVE_KEYS.has(key) ? profileId : null;
    const withDeadline = () => new Promise<boolean>(resolve => {
      // After a timeout the late request may still land; racing it with a
      // newer save could commit them out of order. Refused until it settles.
      if (lateWrites.has(key)) {
        toast({ title: 'Not saved', description: 'An earlier save of this data may still be landing. Try again in a minute, or reload.', variant: 'destructive' });
        resolve(false);
        return;
      }
      let timedOut = false;
      let timer = 0;
      const arm = () => {
        // Once timed out, a late request's progress must not restart it.
        if (timedOut) return;
        window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          timedOut = true;
          lateWrites.hold(key, lateWriteOwner);
          toast({ title: 'Save timed out', description: 'The connection did not answer. Later edits to this data wait until it does.', variant: 'destructive' });
          resolve(false);
        }, SAVE_TIMEOUT_MS);
      };
      arm();
      saveProgressRef.current.set(key, arm);
      abortedSaveKeysRef.current.delete(key);
      const settle = (ok: boolean) => {
        window.clearTimeout(timer);
        if (saveProgressRef.current.get(key) === arm) saveProgressRef.current.delete(key);
        if (abortedSaveKeysRef.current.delete(key) && !ok) {
          // Failed on its own request abandoned for time: the outcome is
          // unknown until the server's own limits have passed.
          lateWrites.hold(key, lateWriteOwner);
          window.setTimeout(() => lateWrites.release(key), ABORTED_WRITE_GRACE_MS);
        } else if (timedOut) {
          // The late request has landed (or failed): nothing is left to race.
          lateWrites.release(key);
        }
        resolve(ok);
      };
      run().then(settle, () => settle(false));
    });
    const previous = saveChains.get(key) ?? Promise.resolve(true);
    const next = previous.then(withDeadline, withDeadline);
    saveChains.set(key, next);
    return next;
  };

  const SAVE_KEY_OF: Record<RowTable, string> = {
    finance_transactions: 'transactions',
    finance_bank_accounts: 'accounts',
    finance_goals: 'goals',
    finance_goal_contributions: 'goals',
    finance_memberships: 'accounts',
    finance_debts: 'accounts',
    finance_credit_scores: 'accounts',
    finance_investment_holdings: 'investments',
    finance_budget_categories: 'budget',
    finance_budget_items: 'budget',
    finance_recurring_bills: 'recurrings',
    finance_user_holidays: 'settings',
  };

  /**
   * Deletes rows the user removed, by id, for this profile only. Queued behind
   * the collection's saves so an earlier upsert of the same row cannot land
   * after it and bring it back. Chunked: 3,700 ids in one filter made a URL
   * of ~190 KB.
   */
  const deleteFinanceRows = (table: 'finance_transactions' | 'finance_bank_accounts' | 'finance_credit_scores', ids: readonly string[]) =>
    enqueueSave(SAVE_KEY_OF[table], async () => {
      if (!isAdmin || !profileId || ids.length === 0) return false;
      try {
        for (const chunk of inChunks(ids, 100)) {
          const query = supabase.from<RowTable, never>(table).delete()
            .eq('profile_id', profileId).eq('is_default', false).in('id', chunk);
          const { data, error } = await (table === 'finance_credit_scores' ? query.select('id') : query);
          if (error) throw error;
          if (table === 'finance_credit_scores' && data?.length !== chunk.length) throw new Error('Credit score deletion unconfirmed');
          markSaveProgress(table);
          // Forgotten, so the same id added again (a statement re-imported)
          // is inserted rather than sent as an update that matches nothing.
          for (const id of chunk) storedRowsRef.current.get(table)?.delete(id);
        }
        return true;
      } catch (err) {
        console.error(`Error deleting from ${table}:`, err);
        if (isRestTimeout(err)) {
          abortedSaveKeysRef.current.add(SAVE_KEY_OF[table]);
          toast({ title: 'Could not confirm the delete', description: 'The database did not answer in time. The list refreshes in about 30 seconds to show whether it went through.', variant: 'destructive' });
        } else {
          toast({ title: 'Could not delete', description: 'Please try again.', variant: 'destructive' });
        }
        return false;
      }
    });

  // Saves of one collection run one after another (saveChains). Refused
  // when asked for, not when their turn comes: a save requested while this
  // profile's rows are not yet on screen carries the previous profile's list,
  // and must not run once the load lands.
  /** The load each row-saved table's rows on screen come from, for a list built now. */
  const currentLoadGenerations = (): Record<RowTable, number> =>
    Object.fromEntries(ROW_TABLES.map(table => [table, loadGenerationOf(table)])) as Record<RowTable, number>;

  // `builtAt`: when a caller holds a list back before saving it (the review
  // queue's coalesced save), the loads it was built against, captured then.
  const saveDataToSupabase = (
    key: string,
    contentData: unknown,
    builtAt?: Record<RowTable, number>,
  ): Promise<boolean> => {
    if (!isAdmin) return Promise.resolve(false);
    if (blockedSaveKeysFor(profileId).has(key)) {
      toast({
        title: 'Not saved',
        description: 'This profile\'s data has not finished loading, so what is on screen may not be its own. Try again once it loads, or reload.',
        variant: 'destructive',
      });
      return Promise.resolve(false);
    }
    // Which loads the list was built against, for writeEditedRows.
    const requestedAt = builtAt ?? currentLoadGenerations();
    return enqueueSave(key, () => runSave(key, contentData, requestedAt));
  };

  // Each branch narrows `contentData` to the shape its key implies; the caller
  // passes whichever collection it just changed.
  const runSave = async (
    key: string,
    contentData: unknown,
    requestedAt: Record<RowTable, number>,
  ) => {
    if (!isAdmin) return false;
    // Every *ledger* row carries a profile_id, and the database enforces it
    // with a CHECK. Writing without one would fail per-statement and leave the
    // delete-then-insert save half applied, so refuse up front.
    //
    // The reference tables are the exception and must not be caught by this.
    // `recurring_templates`, `credit_bureaus`, `holiday_defaults`
    // and `budget_presets` are shared rate sets and pick-lists with no
    // profile_id column at all (7.E-pre2), so requiring a profile to write one
    // refused a write that was never going to need it. That is not theoretical:
    // the load self-heals an empty `finance_budget_presets` by calling this
    // with `budget_presets`, which on a database seeded from migrations alone
    // produced a "No profile loaded" error on every first visit.
    if (PROFILE_SCOPED_SAVE_KEYS.has(key) && !profileId) {
      toast({
        title: 'No profile loaded',
        description: 'Finance data could not be saved because no profile was found.',
        variant: 'destructive',
      });
      return false;
    }
    // Set for every key that writes profile rows, by the check above.
    const owner = profileId ?? '';
    try {
      if (key === 'settings') {
        const settingsObj = contentData as FinanceSettings;

        const settingsRow = {
          is_default: false,
          profile_id: profileId,
          gross_salary: settingsObj.grossSalary,
          pension_type: settingsObj.pensionType,
          pension_type_before: settingsObj.pensionTypeBefore ?? null,
          pension_type_since: settingsObj.pensionTypeSince ?? null,
          personal_pension_percent: settingsObj.personalPensionPercent,
          employer_pension_percent: settingsObj.employerPensionPercent,
          student_loan_plan: settingsObj.studentLoanPlan,
          tax_code: settingsObj.taxCode,
          personal_allowance: settingsObj.personalAllowance,
          weekends: settingsObj.weekends,
          bank_holidays: settingsObj.bankHolidays,
          work_holidays: settingsObj.workHolidays,
          working_hours_per_day: settingsObj.workingHoursPerDay,
          tax_year: settingsObj.taxYear,
          uk_region: settingsObj.ukRegion,
          pay_day_of_month: settingsObj.payDayOfMonth || null,
          payday_schedule: settingsObj.paydaySchedule || null,
          payday_weekday: settingsObj.paydayWeekday !== undefined ? settingsObj.paydayWeekday : null,
          payday_biweekly_anchor: settingsObj.paydayBiweeklyAnchor || null,
          active_savings_types: settingsObj.activeSavingsTypes || [],
          birthday_leave_enabled: Boolean(settingsObj.birthdayLeaveEnabled),
          birthday_leave_rule: settingsObj.birthdayLeaveRule || 'within_week',
          birthday_month: settingsObj.birthdayMonth ?? null,
          birthday_day: settingsObj.birthdayDay ?? null,
          package_benefits: (settingsObj.packageBenefits || []) as unknown as Json,
          leave_policy: normalizeLeavePolicy(settingsObj.leavePolicy) as unknown as Json,
          updated_at: new Date().toISOString()
        };

        // This profile's row, by the same rule the load reads it with. The
        // lookup was once unscoped and `.maybeSingle()`: with two profiles it
        // errored, came back empty, and every save inserted another row.
        const writeSettingsRow = async () => {
          const { data: ownSettingsRows, error: lookupError } = await supabase
            .from('finance_settings')
            .select('id, is_default, updated_at')
            .eq('profile_id', profileId)
            .eq('is_default', false);
          if (lookupError) return lookupError;
          const existingSettings = latestOwnRow(ownSettingsRows ?? []);
          const write = existingSettings
            ? supabase.from('finance_settings').update(settingsRow)
              .eq('id', existingSettings.id).eq('profile_id', owner).eq('is_default', false)
            : supabase.from('finance_settings').insert(settingsRow);
          const { error } = await write.select('id').single();
          return error;
        };
        // Two saves racing on a profile with no row yet both insert; the
        // one-per-profile index rejects the second (23505), which is retried
        // and then finds the row to update.
        let settingsError = await writeSettingsRow();
        if (settingsError?.code === '23505') settingsError = await writeSettingsRow();
        if (settingsError) throw settingsError;

        // Leave is saved only when passed as rows: settings saved without it,
        // or in the legacy record form (no row ids), must not read as
        // "delete every holiday".
        if (Array.isArray(settingsObj.holidaysByUser)) {
          await writeEditedRows('finance_user_holidays', settingsObj.holidaysByUser, h => holidayRow(h, owner), requestedAt.finance_user_holidays, {
            deleteMissing: true,
            asLoaded: saved => holidayRow(holidayFromRow(saved as never), owner),
          });
        }
      } else if (key === 'goals') {
        const goalsList = contentData as Goal[];
        // Goals first, so a new contribution's goal exists; a deleted goal
        // takes its contributions with it (ON DELETE CASCADE).
        await writeEditedRows('finance_goals', goalsList, g => goalRow(g, owner), requestedAt.finance_goals, {
          deleteMissing: true,
          asLoaded: saved => goalRow(goalFromRow(saved as never, []), owner),
          // One emergency-fund goal per profile (a unique index): the goal
          // giving it up is written before the goal taking it on.
          releases: patch => patch.is_emergency_fund === false,
        });
        await writeEditedRows('finance_goal_contributions', contributionsOf(goalsList), c => contributionRow(c, owner), requestedAt.finance_goal_contributions, {
          deleteMissing: true,
          asLoaded: saved => contributionRow({ contribution: contributionFromRow(saved as never), goalId: saved.goal_id as string }, owner),
          loadedAs: c => c.contribution,
        });
      } else if (key === 'accounts') {
        const accsObj = contentData as { bankAccounts?: BankAccount[]; memberships?: Membership[]; creditScores?: CreditScores; debts?: Debt[] };
        // Each table row by row: the sync writes bank accounts too (balances,
        // newly connected accounts), and another device can write any of
        // them. A collection the caller did not pass is left alone rather
        // than read as "delete every row".
        await writeEditedRows('finance_bank_accounts', accsObj.bankAccounts || [], a => bankAccountRow(a, owner), requestedAt.finance_bank_accounts, {
          asLoaded: saved => bankAccountRow(bankAccountFromRow(saved as never), owner),
        });
        if (accsObj.memberships) {
          await writeEditedRows('finance_memberships', accsObj.memberships, m => membershipRow(m, owner), requestedAt.finance_memberships, {
            deleteMissing: true,
            asLoaded: saved => membershipRow(membershipFromRow(saved as never), owner),
          });
        }
        if (accsObj.debts) await writeEditedRows('finance_debts', accsObj.debts, d => debtRow(d, owner), requestedAt.finance_debts, {
          deleteMissing: true,
          asLoaded: saved => debtRow(debtFromRow(saved as never), owner),
        });
        if (accsObj.creditScores) {
          await writeEditedRows('finance_credit_scores', scoresOf(accsObj.creditScores), sc => creditScoreRow(sc, owner), requestedAt.finance_credit_scores, {
            deleteMissing: true,
            asLoaded: saved => creditScoreRow({ score: creditScoreFromRow(saved as never), bureau: saved.bureau as ScoreOfBureau['bureau'] }, owner),
            loadedAs: sc => sc.score,
          });
        }
      } else if (key === 'investments') {
        const deferDeletes: Array<() => Promise<void>> = [];
        await writeEditedRows('finance_investment_holdings', contentData as InvestmentHolding[], h => holdingRow(h, owner), requestedAt.finance_investment_holdings, { deleteMissing: true, deferDeletes });
        for (const remove of deferDeletes) await remove();
      } else if (key === 'investment-activities') {
        // History is append/upsert only. A narrower subsequent export must
        // never erase a valid older execution that was already confirmed.
        const activities = contentData as InvestmentActivity[];
        if (activities.length > 0) {
          const { error } = await supabase.from('finance_investment_activities').upsert(activities.map(activity => ({
            id: activity.id,
            profile_id: profileId,
            account_id: activity.accountId,
            provider: activity.provider,
            activity_type: activity.activityType,
            occurred_on: activity.occurredOn,
            name: activity.name,
            ticker: activity.ticker?.trim().toUpperCase() || null,
            quantity: activity.quantity,
            unit_price_gbp: activity.unitPriceGbp ?? null,
            source_reference: activity.sourceReference,
            updated_at: new Date().toISOString(),
          })), { onConflict: 'id' });
          if (error) throw error;
        }
      } else if (key === 'budget') {
        const categories = contentData as BudgetCategory[];
        const deferDeletes: Array<() => Promise<void>> = [];
        await writeEditedRows('finance_budget_categories', categories, c => budgetCategoryRow(c, owner), requestedAt.finance_budget_categories, { deleteMissing: true, deferDeletes });
        await writeEditedRows('finance_budget_items', budgetItemsOf(categories), i => budgetItemRow(i, owner), requestedAt.finance_budget_items, {
          deleteMissing: true, deferDeletes, loadedAs: i => i.item,
        });
        // Remove children first, after moves to other categories have landed.
        for (const remove of deferDeletes.reverse()) await remove();
      } else if (key === 'recurrings') {
        const deferDeletes: Array<() => Promise<void>> = [];
        await writeEditedRows('finance_recurring_bills', contentData as RecurringBill[], r => recurringRow(r, owner), requestedAt.finance_recurring_bills, { deleteMissing: true, deferDeletes });
        for (const remove of deferDeletes) await remove();
      } else if (key === 'transactions') {
        await writeEditedRows('finance_transactions', contentData as MockTransaction[], t => transactionRow(t, owner), requestedAt.finance_transactions, {
          asLoaded: saved => transactionRow(transactionFromRow(saved as never), owner),
        });
      } else if (key === 'recurring_templates') {
        const templatesList = contentData as RecurringTemplate[];
        const { data: existingRows, error: fetchError } = await supabase
          .from('finance_recurring_templates')
          .select('id')
          .eq('is_default', false);
        if (fetchError) throw fetchError;
        const oldIds = (existingRows ?? []).map(r => r.id);
        if (templatesList.length > 0) {
          const { error: insertError } = await supabase.from('finance_recurring_templates').insert(templatesList.map(t => ({
            is_default: false,
            name: t.name,
            category: t.category,
            emoji: t.emoji || null,
            tag: t.tag || null,
            default_amount: t.defaultAmount,
            frequency: t.frequency,
            linked_budget_item_id: t.linkedBudgetItemId || null,
            budget_category_name: t.budgetCategoryName || null
          })));
          if (insertError) throw insertError;
        }
        if (oldIds.length > 0) {
          const { error: clearError } = await supabase.from('finance_recurring_templates').delete().in('id', oldIds);
          if (clearError) throw clearError;
        }
      } else if (key === 'credit_bureaus') {
        const bureausList = contentData as CreditBureauConfig[];
        const { data: existingRows, error: fetchError } = await supabase
          .from('finance_credit_bureaus')
          .select('id')
          .eq('is_default', false);
        if (fetchError) throw fetchError;
        const oldIds = (existingRows ?? []).map(r => r.id);
        if (bureausList.length > 0) {
          const { error: insertError } = await supabase.from('finance_credit_bureaus').insert(bureausList.map(b => ({
            is_default: false,
            key: b.key,
            label: b.label,
            emoji: b.emoji || null,
            color: b.color || null,
            max_score: b.maxScore,
            gradient: b.gradient || null
          })));
          if (insertError) throw insertError;
        }
        if (oldIds.length > 0) {
          const { error: clearError } = await supabase.from('finance_credit_bureaus').delete().in('id', oldIds);
          if (clearError) throw clearError;
        }
      } else if (key === 'holiday_defaults') {
        const hdObj = contentData as Record<number, { count: number; dates: string; occasion: string }>;
        const { data: existingRows, error: fetchError } = await supabase
          .from('finance_holiday_defaults')
          .select('id')
          .eq('is_default', false);
        if (fetchError) throw fetchError;
        const oldIds = (existingRows ?? []).map(r => r.id);
        const hdRows = Object.entries(hdObj).map(([month, details]) => ({
          is_default: false,
          month_index: parseInt(month, 10),
          count: details.count,
          dates: details.dates || null,
          occasion: details.occasion || null
        }));
        if (hdRows.length > 0) {
          const { error: insertError } = await supabase.from('finance_holiday_defaults').insert(hdRows);
          if (insertError) throw insertError;
        }
        if (oldIds.length > 0) {
          const { error: clearError } = await supabase.from('finance_holiday_defaults').delete().in('id', oldIds);
          if (clearError) throw clearError;
        }
      } else if (key === 'budget_presets') {
        const presetsObj = contentData as Record<string, CategoryPreset[]>;
        const { data: existingRows, error: fetchError } = await supabase
          .from('finance_budget_presets')
          .select('id')
          .eq('is_default', false);
        if (fetchError) throw fetchError;
        const oldIds = (existingRows ?? []).map(r => r.id);
        const presetRows = Object.entries(presetsObj).flatMap(([type, list]) =>
          (list || []).map(p => ({
            is_default: false,
            preset_type: type,
            name: p.name,
            emoji: p.emoji || null,
            group_type: p.group || null
          }))
        );
        if (presetRows.length > 0) {
          const { error: insertError } = await supabase.from('finance_budget_presets').insert(presetRows);
          if (insertError) throw insertError;
        }
        if (oldIds.length > 0) {
          const { error: clearError } = await supabase.from('finance_budget_presets').delete().in('id', oldIds);
          if (clearError) throw clearError;
        }
      }
      return true;
    } catch (err) {
      console.error(`Error saving ${key} to Supabase:`, err);
      if (key === 'budget' || key === 'recurrings' || key === 'investments') {
        window.setTimeout(() => { void fetchSupabaseData({ skipStaticReference: true }); }, 0);
      }
      const aborted = isRestTimeout(err);
      if (aborted) abortedSaveKeysRef.current.add(key);
      toast({
        title: 'Could not save finance data',
        description: aborted ? 'The database did not answer in time. Try again in a minute.' : 'Please try again.',
        variant: 'destructive',
      });
      return false;
    } finally {
      // A shared list was written, or may have been: a cached copy would put
      // the old one back on screen, and the next save would store it.
      if (!PROFILE_SCOPED_SAVE_KEYS.has(key)) referenceTablesCacheRef.current = null;
    }
  };

  const recurringToday = todayInLocalTimezone();
  const visibleRecurrings = useMemo(
    () =>
      recurrings.map(bill => ({
        ...bill,
        isPaid: bill.isPaid && isRecurringPaidForPeriod(bill, recurringToday),
      })),
    [recurrings, recurringToday],
  );
  const activeRecurrings = useMemo(
    () => visibleRecurrings.filter(isActiveRecurring),
    [visibleRecurrings],
  );
  // The site owner's name says "own money" only on the owner's own profile.
  const paymentSplits = useMemo(() => liveSplits(mockTransactions, storedSplits), [mockTransactions, storedSplits]);
  const isSelfProfile = profiles.some(p => p.id === profileId && p.isSelf);
  const { autoTransferLinks, autoInternalSingleLegs, mlCategorised, classifier, excludedIds } = useMemo(() => {
    const accountsById = new Map(bankAccounts.map(a => [a.id, a]));
    const linkedIds = new Set<string>();
    for (const link of transferLinks) {
      linkedIds.add(link.outflowTransactionId);
      linkedIds.add(link.inflowTransactionId);
    }
    const dismissedKeys = new Set(
      transferDismissals.map(d => transferPairKey(d.outflowTransactionId, d.inflowTransactionId)),
    );
    const candidateTxs: TransferCandidateTransaction[] = mockTransactions.map(tx => {
      const accountId = tx.bankAccountId || tx.accountId || null;
      const account = accountId ? accountsById.get(accountId) : undefined;
      return {
        id: tx.id,
        date: tx.date,
        name: tx.name,
        amount: tx.amount,
        accountId,
        accountType: account?.type,
        accountName: account?.name,
        accountIssuer: account?.issuer,
        category: tx.category,
        providerCategory: tx.providerCategory,
      };
    });
    const allPendingPairs = findTransferPairCandidates(
      // A payment the owner split was spent on something, so it is never guessed to be a transfer.
      candidateTxs.filter(tx => !linkedIds.has(tx.id) && !paymentSplits.has(tx.id)),
      TRANSFER_MATCH_WINDOW_DAYS,
      dismissedKeys,
    );
    const highConfidencePairs = allPendingPairs.filter(isHighConfidenceTransferPair);
    const answeredIds = new Set([...linkedIds, ...paymentSplits.keys()]);
    for (const pair of highConfidencePairs) {
      answeredIds.add(pair.outflowId);
      answeredIds.add(pair.inflowId);
    }
    for (const decision of transferSingleLegs) answeredIds.add(decision.transactionId);
    const autoInternals = findAutoInternalSingleLegs(candidateTxs, answeredIds, {
      fullName: isSelfProfile ? SITE.name : undefined,
      accountNames: bankAccounts.map(a => a.name),
      accountIssuers: bankAccounts.map(a => a.issuer ?? ''),
    });

    const excludedIds = transferExcludedTransactionIds(
      transferLinks,
      transferSingleLegs,
      highConfidencePairs,
      autoInternals.map(l => l.transactionId),
    );
    const withoutTransfers = excludedIds.size === 0
      ? mockTransactions
      : mockTransactions.filter(tx => !excludedIds.has(tx.id));

    // Train local in-browser ML classifier on categorised non-transfer rows
    const classifier = trainTransactionClassifier(withoutTransfers);
    const mlCategorised = applyMlCategories(withoutTransfers, classifier, 0.85);
    return { autoTransferLinks: highConfidencePairs, autoInternalSingleLegs: autoInternals, mlCategorised, classifier, excludedIds };
  }, [mockTransactions, bankAccounts, transferLinks, transferDismissals, transferSingleLegs, isSelfProfile, paymentSplits]);

  const spendingLedger = useMemo(() => applyTransactionNetting(mlCategorised, transactionNetting), [mlCategorised, transactionNetting]);
  /** The same money by category: a split payment as its parts, every other row as it is. */
  const categoryLedger = useMemo(() => applyTransactionSplits(spendingLedger, paymentSplits), [spendingLedger, paymentSplits]);
  // With no payments every earlier month would look unspent.
  const paymentsFailed = unloaded.includes('transactions');
  /** Every category's budget by month, with what the months before left or overspent. */
  const budgets = useMemo(
    () => buildBudgets(
      paymentsFailed ? budgetCategories.map(c => ({ ...c, history: undefined })) : budgetCategories,
      makeBudgetMath(settings.activeSavingsTypes, [], []).getCategoryBudget, categoryLedger, recurringToday,
    ),
    [budgetCategories, paymentsFailed, settings.activeSavingsTypes, categoryLedger, recurringToday],
  );
  /** Changed budgets, ready to show and save: every change to a budget goes through this. Dated when saved: a page left open past midnight must not rewrite last month's. */
  const datedBudget = (next: BudgetCategory[]) => datedBudgets(budgetCategories, next, paymentsFailed ? null : categoryLedger, todayInLocalTimezone());
  // Without this list a dismissed suggestion would be offered again, and "Apply
  // all" would make it, so no suggestion is offered until the list loads.
  const hiddenSuggestionsFailed = unloaded.includes('dismissed_suggestions');
  // With the saved matches or answers missing, this would ask again about what is already settled.
  const payQuestions = useMemo(
    () => (hiddenSuggestionsFailed || unloaded.includes('payslip_reconciliations') ? []
      : payslipsToAsk({ payslips, links: payslipPayments, payments: mockTransactions.filter(tx => !excludedIds.has(tx.id)), employers: received.employers, dismissed: dismissedSuggestions })),
    [hiddenSuggestionsFailed, unloaded, payslips, payslipPayments, mockTransactions, excludedIds, received, dismissedSuggestions],
  );
  const transactionFixes = useMemo(() => {
    if (hiddenSuggestionsFailed) return [];
    return buildTransactionFixes({
      transactions: mockTransactions,
      classifier,
      excludedTransferIds: excludedIds,
      netting: transactionNetting,
      dismissedFingerprints: dismissedSuggestions,
    }).filter(fix => fix.kind === 'refund_match' ? transactionNettingAvailable : !paymentSplits.has(fix.transactionId));
  }, [mockTransactions, classifier, excludedIds, transactionNetting, transactionNettingAvailable, dismissedSuggestions, hiddenSuggestionsFailed, paymentSplits]);

  const applyAllTransactionFixes = async (fixes: readonly TransactionFix[]): Promise<boolean> => {
    if (!isAdmin || !profileId || fixes.length === 0) return false;
    const builtAt = currentLoadGenerations();
    const categoryUpdates = new Map<string, string>();
    const refunds = fixes.filter(fix => fix.kind === 'refund_match');
    for (const fix of fixes) {
      if (fix.kind !== 'refund_match') categoryUpdates.set(fix.transactionId, fix.toCategory);
    }
    if (refunds.length && !(await saveTransactionNettings(refunds))) return false;
    if (currentProfileRef.current !== profileId) return false;
    if (categoryUpdates.size > 0) {
      const applyCategory = (tx: MockTransaction) => {
        const nextCategory = categoryUpdates.get(tx.id);
        return nextCategory ? { ...tx, category: nextCategory, userModified: true, isReviewed: true } : tx;
      };
      const nextTxs = mockTransactions.map(applyCategory);
      if (!(await saveDataToSupabase('transactions', nextTxs, builtAt))) {
        if (refunds.length) toast({ title: 'Refunds saved. Check categories before retrying.', variant: 'destructive' });
        await fetchSupabaseData({ skipStaticReference: true });
        return false;
      }
      if (currentProfileRef.current !== profileId) return false;
      setMockTransactions(current => current === loadedTransactions ? nextTxs : current.map(applyCategory));
      toast({
        title: categoryUpdates.size === 1 ? 'Category updated' : `${categoryUpdates.size} categories updated`,
      });
    }
    return true;
  };

  const applyTransactionFix = async (fix: TransactionFix): Promise<boolean> =>
    applyAllTransactionFixes([fix]);

  const value = {
    transfers,
    saveTransfer,
    deleteTransfer,
    payslips,
    studentLoanRates,
    saveStudentLoanRate,
    deleteStudentLoanRate,
    savePayslip,
    removeUnusedDocument,
    fetchPayslips,
    deletePayslip,
    payslipReconciliations,
    payslipPayments,
    received,
    payQuestions,
    payslipReimbursementLinks,
    payslipReimbursementsAvailable,
    savePayslipReconciliation,
    savePayslipReconciliations,
    deletePayslipReconciliation,
    savePayslipReimbursementLink,
    deletePayslipReimbursementLink,
    transferLinks,
    // A confirmed transfer may still be in the ledger, where it reads as
    // spending or a bill payment. Lost dismissals and refunds cannot do that,
    // so only the not-loaded notice names those.
    transferExclusionsFailed: unloaded.includes('transfer_links') || unloaded.includes('transfer_single_legs'),
    /** Every row answered as a transfer, linked or auto-linked: not a row to categorise. */
    transferExcludedIds: excludedIds,
    saveTransferLink,
    deleteTransferLink,
    transferDismissals,
    dismissTransferPair,
    restoreTransferPair,
    transferSingleLegs,
    decideTransferSingleLeg,
    undoTransferSingleLeg,
    autoTransferLinks,
    autoInternalSingleLegs,
    transactionNetting,
    transactionNettingAvailable,
    storedSplits,
    paymentSplits,
    splitsAvailable,
    savePaymentSplit,
    saveTransactionNetting,
    deleteTransactionNetting,
    transactionFixes,
    applyTransactionFix,
    applyAllTransactionFixes,
    dismissedSuggestions,
    hiddenSuggestionsFailed,
    dismissSuggestion,
    dismissSuggestions,
    restoreSuggestion,
    updateProfile,
    netWorthHistory,
    profiles,
    profileLoadState,
    profileLoadError,
    retryProfiles: loadProfiles,
    unloaded,
    retryUnloaded,
    setProfiles,
    fetchingHolidays,
    setFetchingHolidays,
    fetchedBankHolidays,
    fetchedBankHolidaysMap,
    bankHolidaysList,
    bankHolidaysMap,
    setBankHolidaysMap,
    breakdownRateMode,
    setBreakdownRateMode,
    includeWorkLeaveInActual,
    setIncludeWorkLeaveInActual,
    bankAccounts,
    budgetCategories,
    creditBureaus,
    creditScores,
    databaseDefaults,
    debts,
    defaultBudgetCategories,
    fetchSupabaseData,
    refreshAfterBankSync,
    goals,
    holidayDefaults,
    investmentHoldings,
    investmentActivities,
    loadingDb,
    hasLoaded,
    memberships,
    mockTransactions,
    payDayInput,
    paydayBiweeklyAnchor,
    paydaySchedule,
    paydayWeekday,
    presets,
    profileId,
    recurringTemplates,
    // Consumers calculate obligations from active bills; CRUD keeps every review.
    recurrings: activeRecurrings,
    allRecurrings: visibleRecurrings,
    spendingLedger,
    categoryLedger,
    budgets,
    datedBudget,
    recurringDataReady: recurringRowsLoaded(hasLoaded && lastLoadedProfileRef.current === profileId, blockedSaveKeysFor(profileId)),
    saveDataToSupabase,
    currentLoadGenerations,
    registerBeforeLoadFlush,
    refreshIfStale,
    deleteFinanceRows,
    savingDb,
    selectedGoalId,
    categoryRules,
    setCategoryRules,
    saveCategoryRule,
    deleteCategoryRule,
    setBankAccounts,
    setBudgetCategories,
    setCreditBureaus,
    setCreditScores,
    setDatabaseDefaults,
    setDebts,
    debtObservations,
    setDebtObservations,
    addDebtObservation,
    deleteDebtObservation,
    setDefaultBudgetCategories,
    setGoals,
    setHolidayDefaults,
    setInvestmentHoldings,
    setInvestmentActivities,
    setLoadingDb,
    setMemberships,
    setMockTransactions,
    setPayDayInput,
    setPaydayBiweeklyAnchor,
    setPaydaySchedule,
    setPaydayWeekday,
    setPresets,
    setProfileId,
    setRecurringTemplates,
    setRecurrings,
    setSavingDb,
    setSelectedGoalId,
    setSettings,
    settings,
  };

  return value;
}

type FinanceDataValue = ReturnType<typeof useProvideFinanceData>;

const FinanceDataContext = createContext<FinanceDataValue | null>(null);

export function FinanceDataProvider({ children }: { children: ReactNode }) {
  return (
    <FinanceDataContext.Provider value={useProvideFinanceData()}>
      {children}
    </FinanceDataContext.Provider>
  );
}

/** Throws rather than returning undefined, so a surface rendered outside the
 *  provider fails loudly at the point of the mistake. */
export function useFinanceData() {
  const ctx = useContext(FinanceDataContext);
  if (!ctx) throw new Error('useFinanceData must be used inside FinanceDataProvider');
  return ctx;
}
