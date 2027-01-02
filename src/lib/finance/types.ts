import type { BudgetAmount } from './budget-carry';
import type {
  DebtObservation,
  RatePeriod,
  StudentLoanPlanKey,
} from './debt';
import type {
  BirthdayDate,
  BirthdayLeaveRule,
  BuyLeaveWindow,
  HalfDay,
  LeavePolicy,
  LeaveType,
  OptimalLeaveBias,
} from './holidays';
export type { BirthdayDate, BirthdayLeaveRule, BuyLeaveWindow, DebtObservation, HalfDay, LeavePolicy, LeaveType, OptimalLeaveBias, RatePeriod };

export interface FinanceSettings {
  grossSalary: number;
  pensionType: 'net_pay' | 'salary_sacrifice' | 'relief_at_source';
  /** How it was taken before `pensionTypeSince`. Both are set, or neither: one method throughout. */
  pensionTypeBefore?: FinanceSettings['pensionType'] | null;
  /** The first pay date, YYYY-MM-DD, on `pensionType`. */
  pensionTypeSince?: string | null;
  /** Paid into every ISA by the end of `isaPaidInOn`, YYYY-MM-DD, as typed. Both are set, or neither: counted from payments. */
  isaPaidIn?: number | null;
  isaPaidInOn?: string | null;
  personalPensionPercent: number;
  employerPensionPercent: number;
  studentLoanPlan: 'none' | 'plan1' | 'plan2' | 'plan4' | 'plan5' | 'postgrad';
  taxCode: string;
  personalAllowance: number;
  weekends: number;
  bankHolidays: number;
  workHolidays: number;
  workingHoursPerDay: number;
  taxYear: number;
  ukRegion: 'england-and-wales' | 'scotland' | 'northern-ireland';
  holidaysByUser?: Record<number, { count: number; dates: string; occasion: string }> | UserHoliday[];
  payDayOfMonth?: number;
  paydaySchedule?: 'monthly_date' | 'last_working_day' | 'last_friday' | 'biweekly' | 'weekly' | 'semimonthly';
  paydayWeekday?: number;
  paydayBiweeklyAnchor?: string;
  packageBenefits?: PackageBenefit[];
  birthdayLeaveEnabled?: boolean;
  birthdayLeaveRule?: BirthdayLeaveRule;
  birthdayMonth?: number | null;
  birthdayDay?: number | null;
  leavePolicy?: LeavePolicy;
}

/**
 * How a package item reaches you. A 'cash' item is paid through payroll, so it
 * is taxed (income tax, NI, loans) like a bonus and has its own after-tax value.
 * A 'benefit-in-kind' item is something given rather than paid: only income tax
 * applies, and the tax is worked out from its value, never typed in.
 */
export type PackageBenefitKind = 'cash' | 'benefit-in-kind';

export interface PackageBenefit {
  id: string;
  name: string;
  amount: number;
  type: 'monetary' | 'percentage';
  /** Absent on rows saved before the field existed, which read as 'benefit-in-kind'. */
  kind?: PackageBenefitKind;
  emoji?: string;
  notes?: string;
  /**
   * Legacy: a hand-typed annual tax figure. No longer used in any calculation;
   * benefit-in-kind tax is derived from the item's value. Kept so stored rows
   * still type-check and round-trip.
   */
  annualTaxCost?: number;
}

/** One 'cash' package item after tax, each taxed alone on top of the salary. */
export interface CashBenefitAfterTax {
  id: string;
  name: string;
  /** The item's annual value, from its amount or its percentage of salary. */
  gross: number;
  incomeTax: number;
  nationalInsurance: number;
  studentLoan: number;
  net: number;
}


export interface UserHoliday {
  id: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  occasion: string;
  count: number;
  type?: LeaveType; // 'holiday' | 'sick' | 'birthday'
  halfDay?: HalfDay; // 'am' | 'pm'; set only for a half day
}

export interface Goal {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  targetDate: string; // YYYY-MM-DD
  contributions: { id: string; amount: number; date: string; note?: string; bankAccountId?: string }[];
  startDate?: string; // YYYY-MM-DD
  status?: 'active' | 'archived';
  emoji?: string;
  /** The profile's emergency reserve. At most one goal per profile. */
  isEmergencyFund?: boolean;
  /** What the goal is meant to receive each month. 0 means unfunded. */
  monthlyContribution?: number;
}

export interface BankAccount {
  id: string;
  name: string;
  type: 'checking' | 'savings' | 'credit' | 'investment';
  issuer: string;
  balance: number; // Positive for asset, negative for debt
  annualFee: number;
  /** Cards only. Null when unknown -- such a card is left out of credit
   *  utilisation rather than counted as fully used. Bank-synced cards take
   *  it from the bank whenever the bank returns one. */
  creditLimit?: number | null;
  /** YYYY-MM-DD date the account/card was opened. Null when unknown. */
  openedOn?: string | null;
  /** YYYY-MM-DD date the account/card was closed. When set, hidden from active lists while keeping history intact. */
  closedOn?: string | null;
  /** Six digits, no dashes. Null when unknown. Never sent to a model. */
  sortCode?: string | null;
  /** Last four digits of the account (or card) number -- never the full
   *  number. Null when unknown. Never sent to a model. */
  accountNumberLast4?: string | null;
  /** Interest rate as AER, percent a year (4.5 = 4.5%). Null when not stated. */
  interestRate?: number | null;
  /** The balance the owner last typed on an account kept by hand; the database follows payments from it. */
  balanceTyped?: number | null;
  /** The local day, `YYYY-MM-DD`, it was typed. Set whenever `balanceTyped` is. */
  balanceTypedOn?: string | null;
  /** Cards only. Full balance on the latest statement in GBP (never the minimum payment). */
  statementBalance?: number | null;
  /** Cards only. `YYYY-MM-DD` cut-off date of the latest statement, when known. */
  statementDate?: string | null;
  /** Cards only. `YYYY-MM-DD` due date of the latest statement, when known. */
  statementDueDate?: string | null;
  /** Cards only. Unsettled pending spend in GBP derived from `credit_limit - available - current`. */
  pendingBalance?: number | null;
  /** Current accounts only. Minimum GBP to pay in each calendar month to waive the monthly fee. */
  monthlyPayInTarget?: number | null;
  /** Current accounts only. Monthly fee in GBP charged if `monthlyPayInTarget` is missed. */
  monthlyFee?: number | null;
  useCase?: string;
  emoji?: string;
  color?: string;
}

export interface Membership {
  id: string;
  name: string;
  type: 'points' | 'cashback' | 'miles' | 'perks';
  status: string; // e.g., "Silver", "Active"
  annualFee: number;
  useCase?: string;
  /** `YYYY-MM-DD` as typed; `membershipDate` works out the one to show. */
  renewsOn?: string;
}

export interface BudgetItem {
  id: string;
  name: string;
  budgeted: number;
  spent: number;
  linkedAccountId?: string;
  emoji?: string;
  provider?: string;
  /** Weeks between payments, 8 for a haircut every 8 weeks. Missing is every month. `spent` is the cost a month either way. */
  everyWeeks?: number;
}

export interface BudgetCategory {
  id: string;
  name: string;
  budgeted: number;
  group?: 'needs' | 'wants' | 'savings';
  items: BudgetItem[];
  emoji?: string;
  /** What the budget was, and from when. `datedBudgets` keeps it up to date, so every save goes through it. */
  history?: readonly BudgetAmount[];
}

/** Tickets that came together. New ones can come before the old ones run out. */
export interface TicketBatch {
  left: number;
  of: number;
  /** The last day they work. */
  until: string;
}

/** What a subscription gives and costs next, as typed: `src/lib/finance/bill-plan.ts` reads and uses it. */
export interface BillPlan {
  /** A known plan, by its id in `subscription-plans.ts`; `none` when the owner said it is none of them. */
  id?: string;
  /** Who takes the money, in the owner's words, where that is not the brand the bank's name gives. */
  company?: string;
  /** The price from a day on. */
  next?: { amount: number; from: string };
  /** Which of a plan's yearly choices was taken. */
  pick?: string;
  /** Its tickets, a batch for each time some came, soonest to run out first. */
  tickets?: TicketBatch[];
  /** What else it gives, in the owner's words. */
  extra?: string[];
  /** Its size in GB, where the plan does not say. */
  sizeGb?: number;
  /** How full it was, oldest first. */
  readings?: { on: string; gb: number }[];
  /** Answered no for good, so it is never asked about again. */
  out?: boolean;
}

export interface RecurringBill {
  /** Missing status on legacy defaults means active. */
  status?: 'active' | 'inactive' | 'dismissed';
  /** Stable merchant/account identity from transaction detection. */
  detectionKey?: string;
  /** Owner-confirmed last payment; separate from bank evidence and isPaid. */
  lastPaidDate?: string;
  /**
   * The scheduled due date (YYYY-MM-DD) of the period the confirmed payment
   * covers; decides Paid for monthly, quarterly and annual bills. Missing on
   * rows confirmed before it existed.
   */
  paidForDueDate?: string;
  id: string;
  name: string;
  amount: number;
  dueDate: number; // Day of month
  isPaid: boolean;
  frequency: 'monthly' | 'annually' | 'quarterly' | 'weekly';
  dueMonth?: number; // 1-12, relevant for annually/quarterly
  emoji?: string;
  category?: string; // e.g. Rent, Subscriptions
  tag?: string; // e.g. RENT, SPOTIFY
  linkedBudgetItemId?: string;
  linkedAccountId?: string;
  /** The credit card account this bill pays off. */
  paysAccountId?: string;
  provider?: string;
  /** What the owner typed about it as a subscription. */
  plan?: BillPlan;
}

export interface CreditScoreEntry {
  id: string;
  date: string; // YYYY-MM-DD
  score: number;
  /** Optional private PDF/image archive that was used to capture this score. */
  storagePath?: string;
}

export interface CreditScores {
  experian: CreditScoreEntry[];
  transunion: CreditScoreEntry[];
  equifax: CreditScoreEntry[];
}

export interface MockTransaction {
  id: string;
  name: string;
  /** Who the bank said was paid. Sync-written, never edited; see the
   *  `merchant` column comment in 20260907170000_transaction_merchant.sql. */
  merchant?: string;
  /** The bank's own classification, lowercased (`transfer`, `purchase`...).
   *  Sync-written, never edited or saved back; evidence for transfer
   *  detection only. Absent for manual rows and rows synced before it existed. */
  providerCategory?: string;
  category: string;
  amount: number;
  date: string;
  isReviewed: boolean;
  bankAccountId?: string;
  goalId?: string;
  notes?: string;
  tags?: string[];
  isRecurring?: boolean;
  accountId?: string;
  userModified?: boolean;
  /** The stored category, kept when a rule or the merchant directory chose
   *  the shown one at read time. Saves write this back instead, so an
   *  inferred category reaches the row only once a person edits it. */
  storedCategory?: string;
  /** Set where a refund was taken off `amount`: what it was before that refund. */
  chargedAmount?: number;
  /** What the bank took, set where a payback, refund or split changed `amount`: a bill knows its payments by it. */
  bankAmount?: number;
  /** The category shown before `filePayAsIncome` put `Income` there, so it can go back. */
  filedOver?: string;
}

export interface RecurringTemplate {
  name: string;
  category: string;
  emoji: string;
  tag: string;
  defaultAmount: number;
  frequency: 'monthly' | 'annually' | 'quarterly' | 'weekly';
  linkedBudgetItemId: string;
  budgetCategoryName?: string;
}

export interface CategoryPreset {
  name: string;
  emoji: string;
  group: 'needs' | 'wants' | 'savings';
}

export interface CreditBureauConfig {
  key: 'experian' | 'transunion' | 'equifax';
  label: string;
  emoji: string;
  color: string;
  maxScore: number;
  gradient: string;
}

export interface TrueLayerConnection {
  id: string;
  provider_id: string;
  provider_name: string;
  provider_logo_uri: string | null;
  consent_expires_at: string | null;
  last_synced_at: string | null;
  backfilled_from: string | null;
  backfill_complete: boolean;
  expires_at: string | null;
  created_at?: string;
}

export interface TrueLayerStatus {
  connected: boolean;
  connections?: TrueLayerConnection[];
  expires_at: string | null;
}

export interface InvestmentHolding {
  id: string;
  /** Optional broker/exchange account in which this position is held. */
  accountId?: string;
  name: string;
  ticker?: string;
  shares: number;
  avgPrice: number;
  /** False when an import did not supply a GBP cost basis. */
  costBasisKnown?: boolean;
  currentPrice: number;
  /** False when an import did not supply a GBP valuation price. */
  currentPriceKnown?: boolean;
  category: 'Stock' | 'ETF' | 'Crypto' | 'Mutual Fund' | 'Real Estate' | 'Cash' | 'Other';
}

export interface InvestmentActivity {
  id: string;
  accountId: string;
  provider: 'trading212' | 'kraken';
  activityType: 'buy' | 'sell';
  occurredOn: string;
  name: string;
  ticker?: string;
  quantity: number;
  /** Undefined when the original export price was not GBP or was absent. */
  unitPriceGbp?: number;
  /** Stable provider reference used only to make overlapping imports idempotent. */
  sourceReference: string;
}

export interface DebtDraw {
  id: string;
  date: string; // YYYY-MM-DD
  amount: number; // always positive; `kind` gives the direction
  label?: string; // e.g. "Year 1 tuition"
  /**
   * Borrowing when absent. A refund is money the lender paid back to you, so
   * it adds to the balance; a payment is one made outside payroll, so it
   * takes from it. Kept in the same list because both are dated money
   * movements on the debt, and absent means borrowing for every older row.
   */
  kind?: 'borrowing' | 'refund' | 'payment';
}

export interface Debt {
  id: string;
  name: string;
  type: 'mortgage' | 'student' | 'auto' | 'personal' | 'credit' | 'other';
  lender: string;
  originalAmount: number; // Amount borrowed; derived from draws when present
  balance: number; // Outstanding amount owed, stored positive (cached view of latest observation)
  interestRate: number; // Annual percentage rate
  minPayment: number; // Contractual monthly payment (amortising debts)
  startDate?: string; // When the debt was taken on (YYYY-MM-DD)
  courseEndDate?: string; // Student loans: last day of study, which sets when repayment is first due
  payoffDate?: string; // Expected final payment (YYYY-MM-DD)
  // 'amortising' = fixed monthly payment (mortgage, car, personal loan).
  // 'income_contingent' = UK student loan: % of income above a threshold,
  // written off after a set number of years.
  // 'pcp' = car finance with balloon payment (finalPayment).
  repaymentType: 'amortising' | 'income_contingent' | 'pcp';
  studentLoanPlan?: StudentLoanPlanKey;
  writeOffYears?: number; // income_contingent only
  draws: DebtDraw[];
  ratePeriods?: RatePeriod[];
  finalPayment?: number;
  observations?: DebtObservation[];
  notes?: string;
  emoji?: string;
  color?: string;
}

export interface FinanceProfile {
  id: string;
  name: string;
  isSelf: boolean;
  isPublic: boolean;
  emoji: string | null;
  currency: string;
  region: string;
  /** Year of birth; null until set. A year is all the projection needs. */
  birthYear: number | null;
  retirementAge: number;
  /** Assumed annual growth after inflation. */
  pensionGrowthPercent: number;
}
