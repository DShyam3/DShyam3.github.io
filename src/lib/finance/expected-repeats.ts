/**
 * What the bank shows repeating that nobody has made a bill of: subscriptions, direct debits, a fee that comes
 * straight back, and the day each card is usually paid. For the calendar and for asking about. Nothing here is
 * stored, and no budget, balance or safe-to-spend figure counts it: that takes a bill the owner said yes to.
 */
import { epochDay } from './dates';
import {
  billLikeCandidate, candidateMatchesBill, detectRecurringPayments, draftFromCandidate, joinSameShop, recurringPayments, usualDay, type RecurringCandidate,
} from './recurring-detection';
import type { BankAccount, MockTransaction, RecurringBill } from './types';

export interface ExpectedRepeat {
  /** As a bill would be saved, but for its id. */
  bill: RecurringBill;
  candidate: RecurringCandidate;
  /** The newest payment. */
  paymentId: string;
  /** Each charge is given back within days, so it costs nothing. */
  comesBack: boolean;
  /** The card it pays off: its purchases were counted when they were made. */
  cardId?: string;
}

/** Payments looked back over. */
const RECENT = 6;
/** Banks move a payment past a weekend or a holiday. */
const DAY_SLIP = 4;
const BACK_WITHIN = 5;

const pence = (amount: number) => Math.round(amount * 100);
const accountOf = (tx: MockTransaction) => tx.bankAccountId || tx.accountId || '';

/** A habit can keep a monthly rhythm by chance. What leaves on its own keeps its day, or its price if weekly. */
const leavesByItself = (candidate: RecurringCandidate): boolean => {
  const recent = candidate.payments.slice(-RECENT);
  if (candidate.frequency === 'weekly') return recent.every(tx => pence(tx.amount) === pence(recent[0]!.amount));
  const usual = usualDay(candidate);
  const near = recent.filter(tx => {
    const off = Math.abs(Number(tx.date.slice(8, 10)) - usual);
    return Math.min(off, 31 - off) <= DAY_SLIP;
  });
  return near.length / recent.length >= 0.8;
};

export function expectedRepeats({ today, payments, ownMoney, cardPayments, accounts, bills, paid }: {
  today: string;
  /** Every payment, before refunds are taken off. */
  payments: readonly MockTransaction[];
  ownMoney: ReadonlySet<string>;
  /** Payments known to have paid a card, and which. */
  cardPayments: ReadonlyMap<string, string>;
  accounts: readonly BankAccount[];
  /** Dismissed ones too: a no is not asked about again. */
  bills: readonly RecurringBill[];
  /** Each bill's payments at the bank. */
  paid: ReadonlyMap<string, readonly MockTransaction[]>;
}): ExpectedRepeat[] {
  const back = new Map<string, number[]>();
  for (const tx of payments) {
    const day = epochDay(tx.date);
    // A top-up from the owner's own savings is not a refund.
    if (tx.amount >= 0 || day === undefined || ownMoney.has(tx.id)) continue;
    const key = `${accountOf(tx)}|${pence(-tx.amount)}`;
    back.set(key, [...(back.get(key) ?? []), day]);
  }
  const givenBack = (tx: MockTransaction) => {
    const day = epochDay(tx.date)!;
    return (back.get(`${accountOf(tx)}|${pence(tx.amount)}`) ?? []).some(other => other >= day && other - day <= BACK_WITHIN);
  };
  const asRepeat = (candidate: RecurringCandidate, more: Pick<ExpectedRepeat, 'comesBack' | 'cardId'>): ExpectedRepeat => ({
    ...more,
    candidate,
    bill: { ...draftFromCandidate(candidate), id: `expected:${candidate.key}` },
    paymentId: candidate.payments[candidate.payments.length - 1]!.id,
  });

  const now = epochDay(today) ?? 0;
  // The newest charge may still be waiting for its refund.
  const comesBack = ({ payments: all }: RecurringCandidate) => {
    const settled = all.filter(tx => now - epochDay(tx.date)! > BACK_WITHIN).slice(-3);
    return settled.length > 0 && settled.every(givenBack);
  };
  // A bill typed by hand matches no payment once the price moves, so by shop and rhythm alone it is still that bill.
  const hasBill = (c: RecurringCandidate) =>
    bills.some(bill => candidateMatchesBill(c, bill)) || !!billLikeCandidate(c, bills.map(bill => (paid.get(bill.id)?.length ? bill : { ...bill, amount: c.amount })), paid);

  const repeats = joinSameShop(detectRecurringPayments(payments, today, ownMoney))
    .filter(c => !c.stale && leavesByItself(c) && !hasBill(c))
    .map(c => asRepeat(c, { comesBack: comesBack(c) }));

  // A card's payments are grouped by the card, whatever the bank called them.
  const cards = accounts.filter(a => a.type === 'credit' && !a.closedOn);
  const cardRepeats = cards.flatMap(card => {
    // Without the bank's label, or a card bill typed by hand would not know its own payments: they read as transfers.
    const rows = payments.filter(tx => cardPayments.get(tx.id) === card.id).map(tx => ({ ...tx, category: '', providerCategory: undefined }));
    if (bills.some(bill => bill.paysAccountId === card.id || (bill.status !== 'dismissed' && recurringPayments(rows, bill, today).length > 0))) return [];
    const asCard = rows.map(tx => ({ ...tx, name: card.name, merchant: undefined }));
    return joinSameShop(detectRecurringPayments(asCard, today))
      .filter(c => !c.stale && leavesByItself(c))
      .slice(-1)
      .map(c => asRepeat(c, { comesBack: false, cardId: card.id }));
  });
  return [...repeats, ...cardRepeats];
}
