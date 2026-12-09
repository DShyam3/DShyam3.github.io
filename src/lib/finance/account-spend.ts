/**
 * Per-account tenure and spending history (all-time, yearly, and monthly).
 *
 * Pure and deterministic: takes `today` as a parameter and sums in integer
 * pence so totals never drift. Expects `spendingTransactions` to come from
 * `useSpendingLedger()` (confirmed internal transfers already removed), where
 * `amount > 0` is money out (spending) and `amount < 0` is money in/refund.
 */

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

export interface AccountLedgerTx {
  /** ISO YYYY-MM-DD. Invalid dates are ignored. */
  date: string;
  /** Positive = spending (money out); negative = inflow/refund. */
  amount: number;
}

export interface AccountTenure {
  /** ISO YYYY-MM-DD. */
  since: string;
  source: 'opened' | 'first_transaction';
  years: number;
  months: number;
  totalMonths: number;
  /** Human-readable duration: "6y 2m", "4m", "< 1m". */
  label: string;
}

export interface AccountMonthlySpend {
  /** YYYY-MM */
  key: string;
  /** e.g. "Oct 2020" */
  label: string;
  /** e.g. "Oct 20" */
  shortLabel: string;
  spend: number;
  txCount: number;
}

export interface AccountYearlySpend {
  year: number;
  spend: number;
  /** Elapsed months in this year within the account's active spending span (1..12). */
  monthsElapsed: number;
  avgMonthlySpend: number;
  txCount: number;
}

export interface AccountSpendSummary {
  tenure: AccountTenure | null;
  earliestTxDate: string | null;
  latestTxDate: string | null;
  spendTxCount: number;
  allTimeSpend: number;
  thisYearSpend: number;
  thisYear: number;
  avgMonthlySpend: number;
  trackedMonths: number;
  peakMonth: AccountMonthlySpend | null;
  /** Oldest to newest, every calendar month from first spend month through `today`. */
  monthly: AccountMonthlySpend[];
  /** Newest year first. */
  yearly: AccountYearlySpend[];
}

interface ParsedDate {
  iso: string;
  year: number;
  month: number; // 1..12
  day: number;
}

function parseIsoDate(raw: string | null | undefined): ParsedDate | null {
  if (!raw) return null;
  const match = ISO_DATE_RE.exec(raw.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { iso: `${match[1]}-${match[2]}-${match[3]}`, year, month, day };
}

function toPence(amount: number): number {
  return Number.isFinite(amount) ? Math.round(amount * 100) : 0;
}

function fromPence(pence: number): number {
  return Math.round(pence) / 100;
}

export function formatTenureDuration(totalMonths: number): string {
  const safe = Math.max(0, Math.floor(totalMonths));
  if (safe === 0) return '< 1m';
  const years = Math.floor(safe / 12);
  const months = safe % 12;
  if (years === 0) return `${months}m`;
  if (months === 0) return `${years}y`;
  return `${years}y ${months}m`;
}

export function formatIsoMonthYear(iso: string): string {
  const parsed = parseIsoDate(iso);
  if (!parsed) return iso;
  return `${MONTH_SHORT[parsed.month - 1]} ${parsed.year}`;
}

function computeTenure(
  since: ParsedDate,
  source: 'opened' | 'first_transaction',
  today: Date,
): AccountTenure {
  const todayYear = today.getFullYear();
  const todayMonth = today.getMonth() + 1;
  const todayDay = today.getDate();

  const rawMonths =
    (todayYear - since.year) * 12 +
    (todayMonth - since.month) -
    (todayDay < since.day ? 1 : 0);
  const totalMonths = Math.max(0, rawMonths);
  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;

  return {
    since: since.iso,
    source,
    years,
    months,
    totalMonths,
    label: formatTenureDuration(totalMonths),
  };
}

export function summarizeAccountSpend(
  spendingTransactions: readonly AccountLedgerTx[],
  options: {
    openedOn?: string | null;
    /** Optional full account ledger (including transfers) for earliest/latest activity date. */
    allAccountTransactions?: readonly AccountLedgerTx[];
    today?: Date;
  } = {},
): AccountSpendSummary {
  const today = options.today ?? new Date();
  const todayYear = today.getFullYear();
  const todayMonth = today.getMonth() + 1; // 1..12
  const todayKey = `${todayYear}-${String(todayMonth).padStart(2, '0')}`;

  const activitySource = options.allAccountTransactions ?? spendingTransactions;
  let earliestActivity: ParsedDate | null = null;
  let latestActivity: ParsedDate | null = null;
  for (const tx of activitySource) {
    const parsed = parseIsoDate(tx.date);
    if (!parsed) continue;
    if (!earliestActivity || parsed.iso < earliestActivity.iso) earliestActivity = parsed;
    if (!latestActivity || parsed.iso > latestActivity.iso) latestActivity = parsed;
  }

  const parsedOpened = parseIsoDate(options.openedOn);
  const tenure = parsedOpened
    ? computeTenure(parsedOpened, 'opened', today)
    : earliestActivity
      ? computeTenure(earliestActivity, 'first_transaction', today)
      : null;

  const monthlyMap = new Map<string, { pence: number; txCount: number }>();
  let allTimePence = 0;
  let spendTxCount = 0;
  let earliestSpend: ParsedDate | null = null;

  for (const tx of spendingTransactions) {
    if (tx.amount <= 0) continue;
    const parsed = parseIsoDate(tx.date);
    if (!parsed) continue;
    const key = `${parsed.year}-${String(parsed.month).padStart(2, '0')}`;
    // Exclude future-dated rows from historical spend totals.
    if (key > todayKey) continue;

    const pence = toPence(tx.amount);
    if (pence <= 0) continue;

    allTimePence += pence;
    spendTxCount += 1;
    if (!earliestSpend || parsed.iso < earliestSpend.iso) earliestSpend = parsed;

    const bucket = monthlyMap.get(key);
    if (bucket) {
      bucket.pence += pence;
      bucket.txCount += 1;
    } else {
      monthlyMap.set(key, { pence, txCount: 1 });
    }
  }

  const monthly: AccountMonthlySpend[] = [];
  let peakMonth: AccountMonthlySpend | null = null;

  if (earliestSpend) {
    let y = earliestSpend.year;
    let m = earliestSpend.month;
    while (y < todayYear || (y === todayYear && m <= todayMonth)) {
      const key = `${y}-${String(m).padStart(2, '0')}`;
      const bucket = monthlyMap.get(key);
      const entry: AccountMonthlySpend = {
        key,
        label: `${MONTH_SHORT[m - 1]} ${y}`,
        shortLabel: `${MONTH_SHORT[m - 1]} ${String(y).slice(-2)}`,
        spend: bucket ? fromPence(bucket.pence) : 0,
        txCount: bucket?.txCount ?? 0,
      };
      monthly.push(entry);
      if (entry.spend > 0 && (!peakMonth || entry.spend > peakMonth.spend)) {
        peakMonth = entry;
      }
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
    }
  }

  const yearly: AccountYearlySpend[] = [];
  if (earliestSpend) {
    const startYear = earliestSpend.year;
    const startMonth = earliestSpend.month;

    for (let year = todayYear; year >= startYear; year--) {
      const firstMonth = year === startYear ? startMonth : 1;
      const lastMonth = year === todayYear ? todayMonth : 12;
      const monthsElapsed = Math.max(1, lastMonth - firstMonth + 1);

      let yearPence = 0;
      let txCount = 0;
      for (let month = firstMonth; month <= lastMonth; month++) {
        const key = `${year}-${String(month).padStart(2, '0')}`;
        const bucket = monthlyMap.get(key);
        if (bucket) {
          yearPence += bucket.pence;
          txCount += bucket.txCount;
        }
      }

      const spend = fromPence(yearPence);
      yearly.push({
        year,
        spend,
        monthsElapsed,
        avgMonthlySpend: fromPence(Math.round(yearPence / monthsElapsed)),
        txCount,
      });
    }
  }

  const trackedMonths = monthly.length;
  const thisYearEntry = yearly.find(y => y.year === todayYear);
  const allTimeSpend = fromPence(allTimePence);

  return {
    tenure,
    earliestTxDate: earliestActivity?.iso ?? null,
    latestTxDate: latestActivity?.iso ?? null,
    spendTxCount,
    allTimeSpend,
    thisYearSpend: thisYearEntry?.spend ?? 0,
    thisYear: todayYear,
    avgMonthlySpend: trackedMonths > 0 ? fromPence(Math.round(allTimePence / trackedMonths)) : 0,
    trackedMonths,
    peakMonth,
    monthly,
    yearly,
  };
}
