/**
 * Pay as the bank shows it: which money in is pay, and who sends it. Employers pay early, by more than a
 * week in December, so the date printed on a payslip is not the day the money came.
 *
 * Rules over rows. Nothing here is saved: a match worked out here is shown, and only a person confirms one.
 */
import { canonicalMerchantName } from './merchant';
import { merchantPatternFor } from './merchant-category';
import type { Payslip } from './payslip';
import { findPayslipTransactionCandidates, type PayslipTransactionCandidate, type PayslipTransactionLink } from './payslip-reconciliation';
import { paydaysAwaited } from './payday';
import { isTransferLike } from './recurring-detection';
import { isUncategorisedTransaction } from './review';
import type { FinanceSettings, MockTransaction } from './types';

export interface ReceivedPay {
  /** The day the bank had it. */
  date: string;
  amount: number;
  paymentId: string;
  /** Absent for pay whose payslip has not been added. */
  payslip?: { id: string; payDate: string };
}

export interface PayReceived {
  pays: readonly ReceivedPay[];
  /** Everyone who has paid a wage, by `payerOf`. */
  employers: ReadonlySet<string>;
}

const INCOME = 'Income';

const pence = (pounds: number): number => Math.round(pounds * 100);
/** One name for a payer, however the bank spells it that month. Empty when the text names nobody. */
const payerOf = (raw: string): string => canonicalMerchantName(merchantPatternFor(raw)).toLowerCase();
const payer = (tx: MockTransaction): string => payerOf(tx.merchant || tx.name);

export const payslipMatchFingerprint = ({ payslipId, transactionId }: PayslipTransactionLink): string => `payslip:${payslipId}:${transactionId}`;

/** Money in of exactly the take-home, the employer's name before the nearest day: the same sum can also come from the owner's own savings. Never a pair already turned down. */
const candidatesFor = (slip: Payslip, open: readonly MockTransaction[], employers: ReadonlySet<string>, dismissed: ReadonlySet<string>): PayslipTransactionCandidate[] => {
  const byId = new Map(open.map(tx => [tx.id, tx]));
  const named = (c: PayslipTransactionCandidate) => c.employerMentioned || employers.has(payer(byId.get(c.transactionId)!));
  // Sort is stable, so nearest first is kept inside each half.
  return findPayslipTransactionCandidates(slip, open).filter(c => !dismissed.has(payslipMatchFingerprint(c))).sort((a, b) => Number(named(b)) - Number(named(a)));
};

export function payReceived({ payslips, links, payments, dismissed }: {
  payslips: readonly Payslip[];
  /** Payslip id to the payment a person confirmed as it. */
  links: ReadonlyMap<string, string>;
  payments: readonly MockTransaction[];
  dismissed: ReadonlySet<string>;
}): PayReceived {
  const moneyIn = new Map(payments.flatMap(tx => (tx.amount < 0 ? [[tx.id, tx] as const] : [])));
  const pays: ReceivedPay[] = [];
  const taken = new Set<string>();
  const add = (tx: MockTransaction, slip?: Payslip) => {
    taken.add(tx.id);
    pays.push({ date: tx.date.slice(0, 10), amount: -tx.amount, paymentId: tx.id, ...(slip && { payslip: { id: slip.id, payDate: slip.payDate.slice(0, 10) } }) });
  };

  const employers = new Set(payslips.map(slip => payerOf(slip.employer ?? '')));
  const unmatched: Payslip[] = [];
  for (const slip of payslips) {
    const tx = moneyIn.get(links.get(slip.id) ?? '');
    if (!tx) { unmatched.push(slip); continue; }
    add(tx, slip);
    employers.add(payer(tx));
  }
  employers.delete('');

  const open = [...moneyIn.values()].filter(tx => !taken.has(tx.id) && !isTransferLike(tx));
  for (const slip of unmatched) {
    const best = candidatesFor(slip, open.filter(tx => !taken.has(tx.id)), employers, dismissed)[0];
    const tx = best && moneyIn.get(best.transactionId)!;
    if (tx && (best.employerMentioned || employers.has(payer(tx)))) add(tx, slip);
  }

  // A wage with no payslip yet. An employer also pays back expenses, so it has to be near the usual wage.
  const usual = pays.map(pay => pence(pay.amount)).sort((a, b) => a - b)[Math.floor(pays.length / 2)];
  if (usual !== undefined) {
    for (const tx of open) {
      if (!taken.has(tx.id) && pence(-tx.amount) * 4 >= usual * 3 && employers.has(payer(tx))) add(tx);
    }
  }
  return { pays, employers };
}

/** The paydays this pay answers: the date on its payslip where there is one, for pay that came early. */
export const paydaysMet = (pays: readonly ReceivedPay[]): string[] => pays.map(pay => pay.payslip?.payDate ?? pay.date);

/** Payslips the bank shows no pay for. Pay near one but linked to none is its pay all the same: the sum differed, or the match was turned down. */
export const payslipsUnseen = <T extends { id: string; payDate: string }>(payslips: readonly T[], pays: readonly ReceivedPay[], schedule: FinanceSettings['paydaySchedule']): T[] => {
  const seen = new Set(pays.map(pay => pay.payslip?.id));
  const unlinked = pays.flatMap(pay => (pay.payslip ? [] : [pay.date]));
  return payslips.filter(slip => !seen.has(slip.id) && paydaysAwaited([slip.payDate.slice(0, 10)], unlinked, schedule).length > 0);
};

/** A payment this filed as income, as it was before. One a person has since filed is theirs. */
const unfiled = <T extends MockTransaction>(tx: T): T => (tx.filedOver === undefined || tx.userModified ? tx
  : { ...tx, category: tx.filedOver, storedCategory: tx.storedCategory === tx.filedOver ? undefined : tx.storedCategory, filedOver: undefined });

/**
 * Money in from an employer shown as income, where nothing else has filed it. The stored category stays in `storedCategory`.
 * An edit hands the rows shown back as the loaded ones, so a payment filed before may arrive that is no longer pay: it goes back.
 */
export function filePayAsIncome<T extends MockTransaction>(transactions: T[], { pays, employers }: PayReceived): T[] {
  const paid = new Set(pays.map(pay => pay.paymentId));
  let changed = false;
  const filed = transactions.map(shown => {
    const tx = unfiled(shown);
    const isPay = tx.amount < 0 && !tx.userModified && isUncategorisedTransaction(tx) && (paid.has(tx.id) || employers.has(payer(tx)));
    if (isPay ? tx !== shown : tx === shown) return shown;
    changed = true;
    return isPay ? { ...tx, category: INCOME, storedCategory: tx.storedCategory ?? tx.category, filedOver: tx.category } : tx;
  });
  return changed ? filed : transactions;
}

/** One payment to ask about for each payslip nobody has matched, newest payslip first. A pair once turned down is not asked again. */
export function payslipsToAsk({ payslips, links, payments, employers, dismissed }: {
  payslips: readonly Payslip[];
  links: ReadonlyMap<string, string>;
  payments: readonly MockTransaction[];
  employers: ReadonlySet<string>;
  dismissed: ReadonlySet<string>;
}): PayslipTransactionLink[] {
  const taken = new Set(links.values());
  const open = payments.filter(tx => tx.amount < 0 && !isTransferLike(tx));
  return payslips.filter(slip => !links.has(slip.id)).sort((a, b) => b.payDate.localeCompare(a.payDate)).flatMap(slip => {
    const best = candidatesFor(slip, open.filter(tx => !taken.has(tx.id)), employers, dismissed)[0];
    if (!best) return [];
    taken.add(best.transactionId);
    return [{ payslipId: slip.id, transactionId: best.transactionId }];
  });
}
