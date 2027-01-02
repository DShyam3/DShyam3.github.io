/**
 * Deterministic monthly pay-in check for current accounts with a fee-waiver
 * requirement (e.g. paying £2,000/month into an account to avoid a £5 fee).
 *
 * Reads all raw account transactions (including own-account bank transfers,
 * which UK banks count toward monthly pay-in targets) while excluding bank
 * interest and fee-waiver credits.
 */
import type { BankAccount, MockTransaction } from './types';

export interface PayInStatus {
  accountId: string;
  accountName: string;
  target: number;
  monthlyFee: number | null;
  paidIn: number;
  remaining: number;
  met: boolean;
  /** Calendar days remaining in `month` after `today` (0 on the last day of the month). */
  daysLeft: number;
  month: string;
}

const NON_QUALIFYING_CREDIT = /\b(gross interest|credit interest|bank interest|monthly interest|interest paid|fee waived|club\b.*\bwaived)\b/i;

const daysInMonth = (year: number, month: number): number =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

const isQualifyingCredit = (tx: MockTransaction): boolean => {
  if (!Number.isFinite(tx.amount) || tx.amount >= 0) return false;
  const text = `${tx.merchant ?? ''} ${tx.name}`.trim();
  const cat = tx.category?.trim().toLowerCase();
  if (cat === 'interest') return false;
  if (cat === 'cashback' && !/\b(saver|savings|transfer)\b/i.test(text)) return false;
  return !NON_QUALIFYING_CREDIT.test(text);
};

/** Monthly pay-in progress for one open current account, or null if it has no pay-in target. */
export function accountPayInStatus(
  account: BankAccount,
  transactions: readonly MockTransaction[],
  today: string,
): PayInStatus | null {
  if (account.closedOn || account.type !== 'checking') return null;
  const target = account.monthlyPayInTarget;
  if (target == null || !Number.isFinite(target) || target <= 0) return null;

  const dayIso = today.slice(0, 10);
  const month = dayIso.slice(0, 7);
  const year = Number(month.slice(0, 4));
  const mon = Number(month.slice(5, 7));
  const day = Number(dayIso.slice(8, 10));
  if (!Number.isInteger(year) || !Number.isInteger(mon) || !Number.isInteger(day) || mon < 1 || mon > 12) return null;
  const maxDay = daysInMonth(year, mon);
  if (day < 1 || day > maxDay) return null;

  const targetPence = Math.round(target * 100);
  if (targetPence <= 0) return null;
  let paidInPence = 0;
  for (const tx of transactions) {
    if ((tx.bankAccountId || tx.accountId) !== account.id) continue;
    const txDay = tx.date.slice(0, 10);
    if (!txDay.startsWith(month) || txDay > dayIso) continue;
    if (!isQualifyingCredit(tx)) continue;
    paidInPence += Math.round(Math.abs(tx.amount) * 100);
  }

  const remainingPence = Math.max(0, targetPence - paidInPence);
  const fee = account.monthlyFee != null && Number.isFinite(account.monthlyFee) && account.monthlyFee > 0
    ? Math.round(account.monthlyFee * 100) / 100
    : null;

  return {
    accountId: account.id,
    accountName: account.name,
    target: targetPence / 100,
    monthlyFee: fee,
    paidIn: paidInPence / 100,
    remaining: remainingPence / 100,
    met: remainingPence === 0,
    daysLeft: Math.max(0, maxDay - day),
    month,
  };
}

/** Open current accounts that have not met their monthly pay-in target yet, largest remaining first. */
export function payInReminders(
  accounts: readonly BankAccount[],
  transactions: readonly MockTransaction[],
  today: string,
): PayInStatus[] {
  const out: PayInStatus[] = [];
  for (const account of accounts) {
    const status = accountPayInStatus(account, transactions, today);
    if (status && !status.met) out.push(status);
  }
  return out.sort((a, b) => b.remaining - a.remaining || a.accountName.localeCompare(b.accountName));
}
