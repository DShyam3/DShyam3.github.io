/**
 * Historical Net Worth reconstruction (2020 -> now) & UK Tax-Wrapper tracking.
 *
 * Walks backwards from each account's anchored current balance using settled
 * transactions so the owner gets a monthly 2020-now net worth curve even before
 * nightly snapshots existed. Clearly separates verified snapshots from
 * reconstructed points, supports toggling Student Loan debt, and tracks UK £20k
 * ISA & £60k Pension allowances.
 */

import { bankWording } from '../../../supabase/functions/_shared/payee-name';
import { epochDay } from './dates';
import type { BankAccount, MockTransaction } from './types';
import type { NetWorthPoint } from './history';
import type { Payslip } from './payslip';
import { pensionTypeOn, type PensionMethod } from './student-loan';

export interface NetWorthHistoryPoint {
  /** YYYY-MM */
  month: string;
  netWorth: number;
  assets: number;
  liabilities: number;
  source: 'snapshot' | 'reconstructed';
}

export interface HistoricalNetWorthResult {
  series: NetWorthHistoryPoint[];
  currentNetWorth: number;
  currentAssets: number;
  currentLiabilities: number;
  studentLoanBalance: number;
}

export interface UkTaxWrapperProgress {
  taxYearLabel: string;
  taxYearStart: string;
  isaUsed: number;
  isaLimit: number;
  isaRemaining: number;
  /** The day of the typed figure `isaUsed` starts from, or null when it is counted from payments alone. */
  isaTypedOn: string | null;
  pensionUsed: number;
  pensionLimit: number;
  pensionRemaining: number;
  /** Payslips this tax year with your pension on them but no employer share, which `pensionUsed` is missing. */
  payslipsWithoutEmployerPension: number;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

const monthKey = (iso: string): string => iso.slice(0, 7);

const listMonths = (startYm: string, endYm: string): string[] => {
  const [sy, sm] = startYm.split('-').map(Number);
  const [ey, em] = endYm.split('-').map(Number);
  if (!sy || !sm || !ey || !em) return [];
  const result: string[] = [];
  let y = sy;
  let m = sm;
  while (y < ey || (y === ey && m <= em)) {
    result.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    if (result.length > 240) break;
  }
  return result;
};

/**
 * Reconstructs month-end net worth from earliest recorded transaction up to
 * `today`, walking backwards from current account balances and overlaying any
 * real nightly snapshots.
 */
export function reconstructNetWorthHistory(params: {
  accounts: readonly Pick<BankAccount, 'id' | 'balance' | 'type' | 'openedOn'>[];
  /** Full transaction ledger INCLUDING transfers (because transfers move real account balances). */
  allTransactions: readonly Pick<MockTransaction, 'amount' | 'date' | 'bankAccountId' | 'accountId'>[];
  holdingsValue: number;
  debts: readonly { balance: number; type: string }[];
  snapshots?: readonly NetWorthPoint[];
  includeStudentLoan: boolean;
  today: string;
}): HistoricalNetWorthResult {
  const {
    accounts,
    allTransactions,
    holdingsValue,
    debts,
    snapshots = [],
    includeStudentLoan,
    today,
  } = params;

  const studentLoanBalance = round2(
    debts.filter(d => d.type === 'student').reduce((sum, d) => sum + Math.max(0, d.balance), 0),
  );
  const nonStudentDebt = round2(
    debts.filter(d => d.type !== 'student').reduce((sum, d) => sum + Math.max(0, d.balance), 0),
  );
  const includedLoanDebt = includeStudentLoan ? round2(nonStudentDebt + studentLoanBalance) : nonStudentDebt;

  const currentYm = monthKey(today);

  // Group net transaction delta per (accountId -> YYYY-MM).
  // Ledger sign: positive = outflow (reduces balance), negative = inflow (increases balance).
  const deltaByAccMonth = new Map<string, Map<string, number>>();
  const earliestMonthByAcc = new Map<string, string>();
  let globalEarliest = currentYm;

  for (const tx of allTransactions) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tx.date) || tx.date > today) continue;
    const accId = tx.bankAccountId || tx.accountId;
    if (!accId) continue;
    const ym = monthKey(tx.date);
    if (ym < globalEarliest) globalEarliest = ym;
    const prevEarliest = earliestMonthByAcc.get(accId);
    if (!prevEarliest || ym < prevEarliest) earliestMonthByAcc.set(accId, ym);

    let mMap = deltaByAccMonth.get(accId);
    if (!mMap) {
      mMap = new Map<string, number>();
      deltaByAccMonth.set(accId, mMap);
    }
    // Balance change during month = -tx.amount
    mMap.set(ym, (mMap.get(ym) ?? 0) - tx.amount);
  }

  for (const acc of accounts) {
    if (acc.openedOn && /^\d{4}-\d{2}-\d{2}$/.test(acc.openedOn)) {
      const openedYm = monthKey(acc.openedOn);
      const prev = earliestMonthByAcc.get(acc.id);
      if (!prev || openedYm < prev) earliestMonthByAcc.set(acc.id, openedYm);
    }
  }

  const months = listMonths(globalEarliest, currentYm);
  // Latest snapshot per month
  const snapshotByMonth = new Map<string, NetWorthPoint>();
  for (const snap of snapshots) {
    const ym = monthKey(snap.capturedOn);
    const existing = snapshotByMonth.get(ym);
    if (!existing || snap.capturedOn > existing.capturedOn) {
      snapshotByMonth.set(ym, snap);
    }
  }

  // Walk backwards from currentYm to globalEarliest per account
  const runningBalance = new Map<string, number>(accounts.map(a => [a.id, a.balance]));
  const monthBalances = new Map<string, { assets: number; liabilities: number }>();

  for (let i = months.length - 1; i >= 0; i -= 1) {
    const ym = months[i]!;
    let cashAssets = 0;
    let cardLiabilities = 0;

    for (const acc of accounts) {
      const earliest = earliestMonthByAcc.get(acc.id);
      const bal = runningBalance.get(acc.id) ?? 0;
      if (!earliest || ym >= earliest) {
        if (bal >= 0) cashAssets += bal;
        else cardLiabilities += -bal;
      }
      // Step backwards to previous month-end: subtract this month's net balance change
      const monthDelta = deltaByAccMonth.get(acc.id)?.get(ym) ?? 0;
      runningBalance.set(acc.id, round2(bal - monthDelta));
    }

    monthBalances.set(ym, {
      assets: round2(cashAssets + Math.max(0, holdingsValue)),
      liabilities: round2(cardLiabilities + includedLoanDebt),
    });
  }

  const series: NetWorthHistoryPoint[] = months.map(ym => {
    const snap = snapshotByMonth.get(ym);
    if (snap && includeStudentLoan) {
      return {
        month: ym,
        netWorth: round2(snap.netWorth),
        assets: round2(snap.assets),
        liabilities: round2(snap.liabilities),
        source: 'snapshot',
      };
    }
    const rec = monthBalances.get(ym) ?? { assets: 0, liabilities: 0 };
    return {
      month: ym,
      netWorth: round2(rec.assets - rec.liabilities),
      assets: rec.assets,
      liabilities: rec.liabilities,
      source: 'reconstructed',
    };
  });

  const latest = series[series.length - 1] ?? { netWorth: 0, assets: 0, liabilities: 0 };

  return {
    series,
    currentNetWorth: latest.netWorth,
    currentAssets: latest.assets,
    currentLiabilities: latest.liabilities,
    studentLoanBalance,
  };
}

/** Says that the pension figure is missing employer shares, or null when no payslip lacks one. */
export const missingEmployerPensionNote = (payslips: number): string | null =>
  payslips > 0
    ? `${payslips === 1 ? '1 payslip has' : `${payslips} payslips have`} no employer pension, so this may read low. Edit a payslip to add it.`
    : null;

interface IsaMove { day: number; pence: number; name: string; account: string }

/** Days between money leaving one account and arriving in another. */
const ISA_MOVE_DAYS = 5;

/** Money that reaches an ISA without being paid in. */
const NOT_PAID_IN = /\b(interest|dividends?|bonus|cashback|tax relief|isa transfer|transfer(?:red)? (?:in )?from .*\bl?isa)\b/i;

/**
 * Current UK tax year (6 April -> 5 April) ISA (£20,000) & Pension (£60,000)
 * allowance progress derived from ISA transfers/contributions and payslips.
 *
 * Paid into an ISA is new money only. Interest, dividends and a Lifetime ISA's
 * bonus are not, nor is money moved from another ISA. A payment towards an ISA
 * counts where it leaves, unless it is seen arriving: in an ISA with a feed it
 * counts once, and in another of the owner's accounts not at all.
 *
 * A figure typed this tax year stands for everything up to and including its
 * day, and only payments after that day are added to it.
 */
export function computeUkTaxWrappers(params: {
  accounts: readonly Pick<BankAccount, 'id' | 'name' | 'type'>[];
  allTransactions: readonly Pick<MockTransaction, 'name' | 'amount' | 'date' | 'bankAccountId' | 'accountId'>[];
  payslips: readonly Pick<Payslip, 'payDate' | 'pensionEmployee' | 'pensionEmployer'>[];
  today: string;
  /** Both set, or neither. */
  isaPaidIn?: number | null;
  isaPaidInOn?: string | null;
} & PensionMethod): UkTaxWrapperProgress {
  const { accounts, allTransactions, payslips, today, isaPaidIn, isaPaidInOn } = params;
  const year = Number(today.slice(0, 4)) || 2026;
  const monthDay = today.slice(5, 10);
  const startYear = monthDay >= '04-06' ? year : year - 1;
  const taxYearStart = `${startYear}-04-06`;
  const taxYearEnd = `${startYear + 1}-04-05`;
  const taxYearLabel = `${startYear}/${String(startYear + 1).slice(-2)}`;

  const isaAccountIds = new Set(
    accounts
      .filter(a => /\b(isa|lisa)\b/i.test(a.name))
      .map(a => a.id),
  );

  // A broker's name alone says ISA only where an ISA is the one account there, or no ISA is named at all.
  const namesOf = (isa: boolean) => accounts.filter(a => isaAccountIds.has(a.id) === isa).map(a => a.name.toLowerCase().replace(/\s+/g, ' '));
  const isaNames = namesOf(true);
  const otherNames = namesOf(false);
  const towardsIsa = (name: string) => {
    if (/\b(isa|lisa)\b/i.test(name)) return true;
    const broker = /\b(trading\s*212|vanguard|moneybox)\b/i.exec(name)?.[1]?.toLowerCase().replace(/\s+/g, ' ');
    return broker !== undefined && (isaNames.length === 0 || (isaNames.some(n => n.includes(broker)) && !otherNames.some(n => n.includes(broker))));
  };
  const arrivals: IsaMove[] = [];
  const leavingIsa: IsaMove[] = [];
  const leavingElsewhere: IsaMove[] = [];
  const arrivingElsewhere: IsaMove[] = [];
  for (const tx of allTransactions) {
    const day = epochDay(tx.date.slice(0, 10));
    if (day === undefined || tx.date < taxYearStart || tx.date > taxYearEnd) continue;
    const accId = tx.bankAccountId || tx.accountId;
    const move = { day, pence: Math.round(Math.abs(tx.amount) * 100), name: bankWording(tx), account: accId ?? '' };
    if (accId && isaAccountIds.has(accId)) (tx.amount < 0 ? arrivals : leavingIsa).push(move);
    else (tx.amount > 0 ? leavingElsewhere : arrivingElsewhere).push(move);
  }
  // The nearest payment of the same amount that left another account for this
  // arrival, taken so it answers once. Banks can date the two a day out of order.
  const take = (from: IsaMove[], move: IsaMove): boolean => {
    let best = -1;
    from.forEach((other, i) => {
      const waited = move.day - other.day;
      const apart = Math.abs(waited);
      if (other.pence === move.pence && other.account !== move.account && waited >= -1 && waited <= ISA_MOVE_DAYS && (best < 0 || apart < Math.abs(from[best]!.day - move.day))) best = i;
    });
    if (best < 0) return false;
    from.splice(best, 1);
    return true;
  };
  const typed = isaPaidIn != null && isaPaidInOn && isaPaidInOn >= taxYearStart && isaPaidInOn <= taxYearEnd
    ? { amount: isaPaidIn, on: isaPaidInOn, day: epochDay(isaPaidInOn) ?? 0 } : null;
  let isaUsed = typed?.amount ?? 0;
  // Asked after pairs are matched, so money moved between ISAs is never new. Money seen arriving goes by the day the
  // ISA itself gives it, which is the day the provider's own total took it in, not the day it left.
  const isSince = (move: IsaMove) => typed === null || move.day > typed.day;
  for (const arrival of arrivals) {
    if (NOT_PAID_IN.test(arrival.name) || take(leavingIsa, arrival)) continue;
    take(leavingElsewhere, arrival);
    if (isSince(arrival)) isaUsed += arrival.pence / 100;
  }
  const towards = leavingElsewhere.filter(payment => towardsIsa(payment.name));
  for (const arrival of arrivingElsewhere) take(towards, arrival);
  for (const payment of towards) {
    if (isSince(payment)) isaUsed += payment.pence / 100;
  }

  let pensionUsed = 0;
  let payslipsWithoutEmployerPension = 0;
  for (const slip of payslips) {
    if (slip.payDate < taxYearStart || slip.payDate > taxYearEnd) continue;
    const pensionType = pensionTypeOn(params, slip.payDate);
    // Under salary sacrifice the employer figure includes the sacrificed amount, as in `jobPackage`.
    // shortcut: reads low where a sacrifice payslip prints only the employer's own share, and that share is the
    // larger; ask what the figure covers, per employer, if one ever does.
    const sacrificed = pensionType === 'salary_sacrifice' && slip.pensionEmployer >= slip.pensionEmployee;
    // Under relief at source 80% leaves your pay and the provider adds the other 20% from HMRC. The allowance counts both.
    const own = pensionType === 'relief_at_source' ? slip.pensionEmployee / 0.8 : slip.pensionEmployee;
    pensionUsed += slip.pensionEmployer + (sacrificed ? 0 : own);
    if (slip.pensionEmployee > 0 && slip.pensionEmployer === 0) payslipsWithoutEmployerPension++;
  }

  const isaLimit = 20_000;
  const pensionLimit = 60_000;
  isaUsed = round2(isaUsed);
  pensionUsed = round2(pensionUsed);

  return {
    taxYearLabel,
    taxYearStart,
    isaUsed,
    isaLimit,
    isaRemaining: round2(Math.max(0, isaLimit - isaUsed)),
    isaTypedOn: typed?.on ?? null,
    pensionUsed,
    pensionLimit,
    pensionRemaining: round2(Math.max(0, pensionLimit - pensionUsed)),
    payslipsWithoutEmployerPension,
  };
}
