/**
 * Deterministic suggestions for connecting a payslip to a bank transaction.
 *
 * This deliberately does not create links. A bank's payment reference is not
 * reliable enough to be proof of employment, so the caller presents these
 * candidates for a person to confirm (docs/finance/HISTORY.md 7.8).
 */

import type { Payslip } from './payslip';

/** Ledger amounts are positive for money spent and negative for money received. */
export interface ReconciliationTransaction {
  id: string;
  date: string;
  name: string;
  merchant?: string;
  amount: number;
}

export interface PayslipTransactionCandidate {
  payslipId: string;
  transactionId: string;
  date: string;
  name: string;
  amount: number;
  /** Absolute number of calendar days from payslip pay date to bank posting. */
  daysApart: number;
  /** A useful tie-breaker only; never enough to confirm a link automatically. */
  employerMentioned: boolean;
}

/** Grace either side of the pay date, for a payment posted in a neighbouring month. */
export const PAYSLIP_MATCH_WINDOW_DAYS = 5;

const pence = (amount: number): number => Math.round(amount * 100);

const dateAtMidnightUtc = (value: string): number | undefined => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return undefined;
  const [, year, month, day] = match;
  const timestamp = Date.UTC(Number(year), Number(month) - 1, Number(day));
  const parsed = new Date(timestamp);
  if (
    parsed.getUTCFullYear() !== Number(year)
    || parsed.getUTCMonth() !== Number(month) - 1
    || parsed.getUTCDate() !== Number(day)
  ) return undefined;
  return timestamp;
};

/** Both dates are validated as YYYY-MM-DD before this is reached, so the prefix is the month. */
const sameMonth = (left: string, right: string): boolean => left.slice(0, 7) === right.slice(0, 7);

const employerTokens = (employer: string | undefined): string[] =>
  (employer ?? '')
    .toLocaleLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(token => token.length >= 3 && !['ltd', 'limited', 'llp', 'plc', 'the'].includes(token));

const mentionsEmployer = (payslip: Payslip, transaction: ReconciliationTransaction): boolean => {
  const reference = `${transaction.name} ${transaction.merchant ?? ''}`.toLocaleLowerCase();
  return employerTokens(payslip.employer).some(token => reference.includes(token));
};

/**
 * Finds the small set of exact, incoming take-home payments worth reviewing.
 *
 * An amount is compared as pence rather than floating point. The date window
 * is the pay date's calendar month, because employers pay early -- in December
 * especially -- by more than any fixed few days. A short grace either side
 * still catches a payment posted across a month boundary. The window is not a
 * guess at which transaction is correct; results are ordered deterministically
 * for the UI, nearest first.
 */
export const findPayslipTransactionCandidates = (
  payslip: Payslip,
  transactions: readonly ReconciliationTransaction[],
): PayslipTransactionCandidate[] => {
  const payDate = dateAtMidnightUtc(payslip.payDate);
  const takeHomePence = pence(payslip.net);
  if (payDate === undefined || takeHomePence <= 0) return [];

  return transactions
    .flatMap(transaction => {
      const transactionDate = dateAtMidnightUtc(transaction.date);
      if (transactionDate === undefined) return [];
      const daysApart = Math.abs(transactionDate - payDate) / 86_400_000;
      if (
        pence(transaction.amount) !== -takeHomePence
        || (daysApart > PAYSLIP_MATCH_WINDOW_DAYS && !sameMonth(transaction.date, payslip.payDate))
      ) return [];

      return [{
        payslipId: payslip.id,
        transactionId: transaction.id,
        date: transaction.date,
        name: transaction.name,
        amount: transaction.amount,
        daysApart,
        employerMentioned: mentionsEmployer(payslip, transaction),
      }];
    })
    .sort((left, right) => (
      left.daysApart - right.daysApart
      || Number(right.employerMentioned) - Number(left.employerMentioned)
      || left.date.localeCompare(right.date)
      || left.transactionId.localeCompare(right.transactionId)
    ));
};

export interface PayslipTransactionLink {
  payslipId: string;
  transactionId: string;
}

/**
 * The matches clear enough to confirm together: an unlinked payslip with
 * exactly one candidate, paid on the pay date itself, whose transaction is
 * offered to no other unlinked payslip. Anything less certain stays for
 * one-at-a-time review. This only narrows the list -- a person still presses
 * the button, and nothing is linked on load.
 */
export const unambiguousPayslipMatches = (
  candidatesByPayslip: ReadonlyMap<string, readonly PayslipTransactionCandidate[]>,
  linkedPayslipIds: ReadonlySet<string>,
): PayslipTransactionLink[] => {
  const unlinked = [...candidatesByPayslip].filter(([payslipId]) => !linkedPayslipIds.has(payslipId));
  const offers = new Map<string, number>();
  for (const [, candidates] of unlinked) {
    for (const { transactionId } of candidates) offers.set(transactionId, (offers.get(transactionId) ?? 0) + 1);
  }

  return unlinked.flatMap(([payslipId, candidates]) => {
    const [only] = candidates;
    return candidates.length === 1 && only.daysApart === 0 && offers.get(only.transactionId) === 1
      ? [{ payslipId, transactionId: only.transactionId }]
      : [];
  });
};
