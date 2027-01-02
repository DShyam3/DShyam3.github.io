/**
 * Deterministic candidates for money moved between the owner's own accounts.
 *
 * Current -> savings -> back again, or a loop through three accounts, is not
 * income and not spending, but it arrives in the ledger looking exactly like
 * both: a positive row on the source account and a matching negative row on
 * the destination. Counted as-is, it inflates every gross figure the app
 * shows.
 *
 * This module only detects. It never links, tags or mutates a transaction --
 * a bank reference is not proof, so a person confirms every pair before it
 * is treated as a transfer (the same stance as `payslip-reconciliation.ts`).
 *
 * Not every transfer has both legs in the ledger -- money can leave for an
 * account this app never sees. `findSingleLegTransferCandidates` proposes
 * those unpaired rows too; a person still decides whether each one really
 * left the owner's own pocket ('internal') or was real spending or income
 * ('external'). Only 'internal' changes a figure.
 */

import { epochDay } from './dates';
import { merchantPatternFor } from './merchant-category';

/** Ledger amounts are positive for money spent and negative for money received. */
export interface TransferCandidateTransaction {
  id: string;
  /** YYYY-MM-DD. */
  date: string;
  name: string;
  /** Positive = money out, negative = money in. */
  amount: number;
  /** Null when the row is not attributed to an account; such rows never pair. */
  accountId: string | null;
  /** Account type, when known, used to detect checking/savings → credit card repayments. */
  accountType?: 'checking' | 'savings' | 'credit' | 'investment';
  /** Account display name, used to spot own-account references in transaction descriptions. */
  accountName?: string;
  /** Account issuer/bank name, used to spot own-account references in transaction descriptions. */
  accountIssuer?: string;
  /** The category the row currently carries, e.g. 'Savings', 'Wants'. */
  category?: string;
  /** The provider's own classification, lowercased, e.g. 'transfer'. */
  providerCategory?: string;
}

export type TransferSignal =
  | 'exact_amount'
  | 'same_day'
  | 'provider_says_transfer'
  | 'name_suggests_transfer'
  | 'savings_category'
  | 'card_repayment'
  | 'account_name_match';

export interface TransferPairCandidate {
  outflowId: string;
  inflowId: string;
  /** Absolute, in whole currency units, rounded to 2dp. */
  amount: number;
  fromAccountId: string;
  toAccountId: string;
  /** Absolute calendar days between the two postings. */
  daysApart: number;
  signals: TransferSignal[];
}

export interface TransferCycle {
  /** Pair candidates in order, forming a closed loop back to the first account. */
  pairs: TransferPairCandidate[];
  /** Accounts visited, starting and ending with the same id. */
  accountPath: string[];
  /** Total moved around the loop, 2dp. */
  totalMoved: number;
}

export const TRANSFER_MATCH_WINDOW_DAYS = 3;
/** After this long without rows a card is no longer kept up, so its repayments are asked about. */
const UNLANDED_DAYS = 60;

/**
 * The graph-search budget for `findTransferCycles`. Simple-cycle counts can
 * grow combinatorially when several pairs share the same pair of accounts
 * (three round trips between the same two accounts, say), so the search
 * stops expanding once it has looked at this many edges rather than trying
 * to be exhaustive. A personal ledger's account graph is tiny -- a handful
 * of nodes -- so in practice this cap is never approached; it exists to keep
 * pathological or adversarial input from hanging the caller.
 */
const MAX_CYCLE_SEARCH_STEPS = 5_000;

const pence = (amount: number): number => Math.round(amount * 100);

const round2 = (n: number): number => Math.round(n * 100) / 100;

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

/** Word-boundary, case-insensitive: transfer, xfer, "to savings", "from savings". */
const TRANSFER_NAME_PATTERN = /\b(transfer|xfer|to savings|from savings)\b/i;

/** Unambiguous self-investment & savings platforms whose single-leg movements are internal transfers. */
const AUTO_INTERNAL_PLATFORM_PATTERN = /\b(trading\s*212|trading\s*two\s*one\s*two|kraken|payward|vanguard|moneybox|hargreaves\s+lansdown|aj\s+bell|freetrade|nutmeg|interactive\s+investor|ns&i|ns\s+and\s+i|premium\s+bonds)\b/i;

/** Credit card repayment inflows (e.g. "PAYMENT RECEIVED - THANK YOU") when the paying bank account is untracked. */
const CREDIT_CARD_REPAYMENT_NAME = /\b(payment\s+received|direct\s+debit\s+payment|card\s+payment|thank\s+you)\b/i;

/** Money a shop or bank gave back. It matches someone's purchase by chance, and was never moved between accounts. */
const GIVEN_BACK = /\b(refund(ed)?|waived)\b/i;

const suggestsTransfer = (name: string): boolean => TRANSFER_NAME_PATTERN.test(name);

const normaliseToken = (value: string): string =>
  value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** True when a transaction's description names the counterparty account or its issuer (length >= 4 to avoid noise). */
const mentionsCounterpartyAccount = (
  txName: string,
  otherAccountName?: string,
  otherAccountIssuer?: string,
): boolean => {
  const haystack = normaliseToken(txName);
  if (!haystack) return false;
  for (const label of [otherAccountName, otherAccountIssuer]) {
    if (!label) continue;
    const needle = normaliseToken(label);
    if (needle.length >= 4 && haystack.includes(needle)) return true;
  }
  return false;
};

const isCardRepayment = (
  outflow: TransferCandidateTransaction,
  inflow: TransferCandidateTransaction,
): boolean => (
  (outflow.accountType === 'checking' || outflow.accountType === 'savings')
  && inflow.accountType === 'credit'
);

const signalsFor = (
  outflow: TransferCandidateTransaction,
  inflow: TransferCandidateTransaction,
  daysApart: number,
): TransferSignal[] => {
  const signals: TransferSignal[] = ['exact_amount'];
  if (daysApart === 0) signals.push('same_day');
  if (outflow.providerCategory === 'transfer' || inflow.providerCategory === 'transfer') {
    signals.push('provider_says_transfer');
  }
  if (suggestsTransfer(outflow.name) || suggestsTransfer(inflow.name)) {
    signals.push('name_suggests_transfer');
  }
  if (outflow.category === 'Savings' || inflow.category === 'Savings') {
    signals.push('savings_category');
  }
  if (isCardRepayment(outflow, inflow)) {
    signals.push('card_repayment');
  }
  if (
    mentionsCounterpartyAccount(outflow.name, inflow.accountName, inflow.accountIssuer)
    || mentionsCounterpartyAccount(inflow.name, outflow.accountName, outflow.accountIssuer)
  ) {
    signals.push('account_name_match');
  }
  return signals;
};

/**
 * High-confidence pairs are auto-linked at read time (reversible via dismissal)
 * so obvious internal movements and credit card repayments stop inflating totals
 * without requiring manual per-pair confirmation.
 */
export const isHighConfidenceTransferPair = (pair: TransferPairCandidate): boolean => {
  const has = (signal: TransferSignal) => pair.signals.includes(signal);
  return (
    has('card_repayment')
    || has('provider_says_transfer')
    || has('name_suggests_transfer')
    || has('account_name_match')
    || (has('same_day') && has('savings_category'))
  );
};

export interface CrossCurrencyTransferCandidate {
  outflowId: string;
  inflowId: string;
  outflowAmount: number;
  inflowAmount: number;
  fromAccountId: string;
  toAccountId: string;
  daysApart: number;
  diffRatio: number;
}

/**
 * Finds near-match transfer pairs across different accounts where FX spread or
 * conversion fees cause a small amount difference (up to `toleranceRatio`).
 * Always proposed for human confirmation, never auto-linked.
 */
export const findCrossCurrencyTransferCandidates = (
  transactions: readonly TransferCandidateTransaction[],
  excludedIds: ReadonlySet<string> = NO_EXCLUDED_PAIRS,
  excludedPairs: ReadonlySet<string> = NO_EXCLUDED_PAIRS,
  windowDays: number = 2,
  toleranceRatio: number = 0.05,
): CrossCurrencyTransferCandidate[] => {
  const dated: DatedTransaction[] = [];
  for (const transaction of transactions) {
    if (excludedIds.has(transaction.id)) continue;
    if (transaction.accountId === null) continue;
    const timestamp = dateAtMidnightUtc(transaction.date);
    if (timestamp === undefined) continue;
    dated.push({ ...transaction, accountId: transaction.accountId, timestamp });
  }

  const outflows = dated.filter(t => pence(t.amount) > 0);
  const inflowsByDay = new Map<number, DatedTransaction[]>();
  for (const t of dated) {
    if (pence(t.amount) >= 0) continue;
    const dayNum = Math.floor(t.timestamp / 86_400_000);
    const bucket = inflowsByDay.get(dayNum);
    if (bucket) bucket.push(t);
    else inflowsByDay.set(dayNum, [t]);
  }

  const scored: CrossCurrencyTransferCandidate[] = [];
  for (const outflow of outflows) {
    const outPence = pence(outflow.amount);
    const outDay = Math.floor(outflow.timestamp / 86_400_000);
    const outflowTransfer = outflow.providerCategory === 'transfer' || suggestsTransfer(outflow.name);

    for (let offset = -windowDays; offset <= windowDays; offset += 1) {
      const candidates = inflowsByDay.get(outDay + offset);
      if (!candidates) continue;
      for (const inflow of candidates) {
        if (outflow.accountId === inflow.accountId) continue;
        if (excludedPairs.has(transferPairKey(outflow.id, inflow.id))) continue;
        const inPence = -pence(inflow.amount);
        if (outPence === inPence) continue; // exact matches are handled by findTransferPairCandidates

        const hasTransferEvidence = (
          outflowTransfer
          || inflow.providerCategory === 'transfer'
          || suggestsTransfer(inflow.name)
        );
        if (!hasTransferEvidence) continue;

        const diffRatio = Math.abs(outPence - inPence) / Math.max(outPence, inPence);
        if (diffRatio > toleranceRatio) continue;

        const daysApart = Math.abs(offset);
        scored.push({
          outflowId: outflow.id,
          inflowId: inflow.id,
          outflowAmount: outPence / 100,
          inflowAmount: inPence / 100,
          fromAccountId: outflow.accountId,
          toAccountId: inflow.accountId,
          daysApart,
          diffRatio: Math.round(diffRatio * 1000) / 1000,
        });
      }
    }
  }

  scored.sort((a, b) => (
    a.diffRatio - b.diffRatio
    || a.daysApart - b.daysApart
    || a.outflowId.localeCompare(b.outflowId)
    || a.inflowId.localeCompare(b.inflowId)
  ));

  const used = new Set<string>();
  const result: CrossCurrencyTransferCandidate[] = [];
  for (const candidate of scored) {
    if (used.has(candidate.outflowId) || used.has(candidate.inflowId)) continue;
    used.add(candidate.outflowId);
    used.add(candidate.inflowId);
    result.push(candidate);
  }
  return result;
};

/** Who the owner's own money is named after, as their banks print it. */
export interface OwnerIdentity {
  /** First and last name, e.g. "Jane Doe": banks print "JANE DOE", "From Doe J - Chase". */
  fullName?: string;
  /** The owner's account names, for wording like "To Boosted account". */
  accountNames?: readonly string[];
  /** The owner's banks, e.g. "Chase": "From Doe J - Chase" names the owner. */
  accountIssuers?: readonly string[];
}

// Bank wording that can come before the payee itself. A title is not stripped:
// "MRS J DOE" is evidence of someone else, not a spelling of the owner.
const LEADING_PAYEE_WORDS = /^(?:(?:payment\s+)?(?:to|from)\s+)?/;

interface OwnerSpellings {
  /** First and last name in either order: no relative shares both. */
  full: string[];
  /** Surname and initial: a relative with the same initial prints the same. */
  initial: string[];
}

const ownerSpellings = (fullName: string): OwnerSpellings => {
  const words = normaliseToken(fullName).split(' ');
  if (words.length < 2) return { full: [], initial: [] };
  const first = words[0]!;
  const last = words[words.length - 1]!;
  return { full: [`${first} ${last}`, `${last} ${first}`], initial: [`${last} ${first[0]}`, `${first[0]} ${last}`] };
};

const restAfter = (payee: string, spelling: string): string | undefined =>
  payee === spelling ? '' : payee.startsWith(`${spelling} `) ? payee.slice(spelling.length + 1) : undefined;

// The payee, not merely the reference, must be the owner: "From A Friend - Jane
// Doe" is the friend paying. An initial alone counts only when nothing but a
// number or one of the owner's banks follows ("From Doe J - Chase"), since
// "DOE J SCHOOL FEES" may be a relative paying.
const namesOwner = (txName: string, spellings: OwnerSpellings, ownBanks: readonly string[]): boolean => {
  const payee = normaliseToken(txName).replace(LEADING_PAYEE_WORDS, '');
  if (spellings.full.some(spelling => restAfter(payee, spelling) !== undefined)) return true;
  return spellings.initial.some(spelling => {
    const rest = restAfter(payee, spelling);
    if (rest === undefined) return false;
    return rest === '' || /^[0-9 ]+$/.test(rest) || ownBanks.some(bank => rest === bank || rest.startsWith(`${bank} `));
  });
};

const POCKET_WORDING = /^(?:to|from) (.+) account$/;

// "To Boosted account": a bank's own wording for one of the owner's pockets.
export const namesOwnAccount = (txName: string, accountNames: readonly string[]): boolean => {
  const pocket = POCKET_WORDING.exec(normaliseToken(txName))?.[1];
  if (!pocket || pocket.length < 4) return false;
  return accountNames.some(name => {
    const account = normaliseToken(name);
    return account === pocket || account.startsWith(`${pocket} `);
  });
};

/**
 * Finds unpaired rows to/from unambiguous self-investment & savings platforms
 * (e.g. Trading 212, Kraken, Vanguard, Moneybox) so they auto-exclude from
 * spending/income at read time unless the owner overrides them as 'external'.
 * With an `owner`, so are rows paid to or from the owner by name, or to one of
 * their accounts by its name.
 */
export const findAutoInternalSingleLegs = (
  transactions: readonly TransferCandidateTransaction[],
  excludedIds: ReadonlySet<string>,
  owner: OwnerIdentity = {},
): SingleLegTransferCandidate[] => {
  const spellings = ownerSpellings(owner.fullName ?? '');
  const accountNames = owner.accountNames ?? [];
  const ownBanks = (owner.accountIssuers ?? []).map(normaliseToken).filter(bank => bank.length >= 4);
  const candidates: SingleLegTransferCandidate[] = [];
  for (const transaction of transactions) {
    if (excludedIds.has(transaction.id)) continue;
    const amountPence = pence(transaction.amount);
    if (amountPence === 0) continue;
    const isPlatformTransfer = AUTO_INTERNAL_PLATFORM_PATTERN.test(transaction.name);
    const isCardRepaymentInflow = (
      transaction.accountType === 'credit'
      && amountPence < 0
      && CREDIT_CARD_REPAYMENT_NAME.test(transaction.name)
    );
    const isOwnMoney = namesOwner(transaction.name, spellings, ownBanks) || namesOwnAccount(transaction.name, accountNames);
    if (!isPlatformTransfer && !isCardRepaymentInflow && !isOwnMoney) continue;
    candidates.push({
      transactionId: transaction.id,
      direction: amountPence > 0 ? 'out' : 'in',
      amount: Math.abs(amountPence) / 100,
      accountId: transaction.accountId,
      date: transaction.date,
      signals: ['name_suggests_transfer'],
    });
  }
  candidates.sort((left, right) => {
    if (left.date !== right.date) return left.date < right.date ? 1 : -1;
    return left.transactionId.localeCompare(right.transactionId);
  });
  return candidates;
};

/**
 * Payments to one of the owner's cards that the card does not show yet. A card kept by hand gets its rows with
 * the next import, so until then its repayment has no other side and would read as spending. Where it went is
 * said by at least two earlier payments worded the same from the same account, all paired with that one card.
 * One the card never showed while it was up to date, such as a loan from the same bank, spoils the proof.
 */
export const findUnlandedCardPayments = (
  transactions: readonly TransferCandidateTransaction[],
  /** Every pair already known, confirmed or clear enough to link. */
  pairs: readonly { outflowId: string; inflowId: string }[],
  answeredIds: ReadonlySet<string>,
  /** Rows the owner said are their own money, with no other side to pair. Found too: the card was still paid. */
  internalIds: ReadonlySet<string> = new Set(),
): (SingleLegTransferCandidate & { cardId: string })[] => {
  const byId = new Map(transactions.map(tx => [tx.id, tx]));
  const span = new Map<string, { first: string; last: string }>();
  for (const { accountId, date } of transactions) {
    if (accountId === null) continue;
    const { first, last } = span.get(accountId) ?? { first: date, last: date };
    span.set(accountId, { first: date < first ? date : first, last: date > last ? date : last });
  }
  const wording = (tx: TransferCandidateTransaction): string | null => {
    const pattern = merchantPatternFor(tx.name);
    return pattern && tx.accountId !== null ? `${tx.accountId}|${pattern}` : null;
  };
  const seen = new Map<string, { cards: Set<string>; times: number }>();
  for (const { outflowId, inflowId } of pairs) {
    const [outflow, inflow] = [byId.get(outflowId), byId.get(inflowId)];
    const key = outflow && wording(outflow);
    if (!key || !inflow?.accountId || !isCardRepayment(outflow, inflow)) continue;
    const known = seen.get(key) ?? { cards: new Set<string>(), times: 0 };
    known.cards.add(inflow.accountId);
    known.times += 1;
    seen.set(key, known);
  }
  const paired = new Set(pairs.map(pair => pair.outflowId));
  const daysAfter = (date: string, days: number) => (epochDay(date) ?? 0) + days;
  const cardOf = new Map<string, string>();
  for (const [key, { cards, times }] of seen) if (times >= 2 && cards.size === 1) cardOf.set(key, [...cards][0]!);
  for (const tx of transactions) {
    const key = pence(tx.amount) > 0 && !paired.has(tx.id) && !internalIds.has(tx.id) ? wording(tx) : null;
    const shown = key && span.get(cardOf.get(key) ?? '');
    // The last few days are left out: one sent then may land after the card's newest row.
    if (shown && tx.date >= shown.first && (epochDay(tx.date) ?? 0) < daysAfter(shown.last, -TRANSFER_MATCH_WINDOW_DAYS)) cardOf.delete(key!);
  }
  return transactions.flatMap(tx => {
    if (pence(tx.amount) <= 0 || (answeredIds.has(tx.id) && !internalIds.has(tx.id))) return [];
    const cardId = cardOf.get(wording(tx) ?? '');
    const last = cardId && span.get(cardId)?.last;
    if (!cardId || !last || tx.date <= last || (epochDay(tx.date) ?? Infinity) > daysAfter(last, UNLANDED_DAYS)) return [];
    return [{ transactionId: tx.id, direction: 'out' as const, amount: pence(tx.amount) / 100, accountId: tx.accountId, date: tx.date, signals: [], cardId }];
  });
};

interface DatedTransaction extends TransferCandidateTransaction {
  accountId: string;
  timestamp: number;
}

/** Identity of one proposed pairing, as stored against a dismissal. */
export const transferPairKey = (outflowId: string, inflowId: string): string =>
  `${outflowId}>${inflowId}`;

const NO_EXCLUDED_PAIRS: ReadonlySet<string> = new Set();

/**
 * Finds pairs of rows that look like one leg of a transfer between two of
 * the owner's own accounts: an outflow on one account matched by an inflow
 * of the same amount, within a few days, on a different account.
 *
 * Amounts are compared as integer pence, never as floating point, so 0.1 and
 * 0.2 do not fail to equal 0.3. Each transaction id can appear in at most
 * one returned pair; when several candidates compete for the same row, the
 * closest dated match wins, with a fully deterministic tie-break so the same
 * input always produces the same output.
 *
 * `excludedPairs` holds `transferPairKey`s a person has already rejected.
 * They are dropped before the one-to-one assignment rather than after it, so
 * a rejected pairing cannot keep claiming a row that has a real partner
 * further away.
 */
export const findTransferPairCandidates = (
  transactions: readonly TransferCandidateTransaction[],
  windowDays: number = TRANSFER_MATCH_WINDOW_DAYS,
  excludedPairs: ReadonlySet<string> = NO_EXCLUDED_PAIRS,
): TransferPairCandidate[] => {
  const dated: DatedTransaction[] = [];
  for (const transaction of transactions) {
    if (transaction.accountId === null) continue;
    const timestamp = dateAtMidnightUtc(transaction.date);
    if (timestamp === undefined) continue;
    dated.push({ ...transaction, accountId: transaction.accountId, timestamp });
  }

  const outflows = dated.filter(t => pence(t.amount) > 0);

  /* Inflows indexed by the amount they would match. Only an exact amount can
     pair, so comparing every outflow with every inflow was quadratic in the
     ledger for no gain; this keeps the whole history in scope -- an old,
     unconfirmed transfer still inflates the months it sits in -- at the cost
     of one pass. */
  const inflowsByPence = new Map<number, DatedTransaction[]>();
  for (const transaction of dated) {
    const amountPence = pence(transaction.amount);
    if (amountPence >= 0) continue;
    const bucket = inflowsByPence.get(-amountPence) ?? [];
    bucket.push(transaction);
    inflowsByPence.set(-amountPence, bucket);
  }

  interface Scored {
    pair: TransferPairCandidate;
    daysApart: number;
    earliestTimestamp: number;
  }

  const scored: Scored[] = [];
  for (const outflow of outflows) {
    const outflowPence = pence(outflow.amount);
    for (const inflow of inflowsByPence.get(outflowPence) ?? []) {
      if (outflow.accountId === inflow.accountId) continue;
      if (GIVEN_BACK.test(inflow.name) && ![outflow, inflow].some(row => row.providerCategory === 'transfer')
        && !suggestsTransfer(outflow.name) && !mentionsCounterpartyAccount(outflow.name, inflow.accountName, inflow.accountIssuer)) continue;
      if (excludedPairs.has(transferPairKey(outflow.id, inflow.id))) continue;
      const daysApart = Math.abs(outflow.timestamp - inflow.timestamp) / 86_400_000;
      if (daysApart > windowDays) continue;

      scored.push({
        pair: {
          outflowId: outflow.id,
          inflowId: inflow.id,
          amount: outflowPence / 100,
          fromAccountId: outflow.accountId,
          toAccountId: inflow.accountId,
          daysApart,
          signals: signalsFor(outflow, inflow, daysApart),
        },
        daysApart,
        earliestTimestamp: Math.min(outflow.timestamp, inflow.timestamp),
      });
    }
  }

  scored.sort((left, right) => (
    left.daysApart - right.daysApart
    || left.earliestTimestamp - right.earliestTimestamp
    || left.pair.outflowId.localeCompare(right.pair.outflowId)
    || left.pair.inflowId.localeCompare(right.pair.inflowId)
  ));

  const used = new Set<string>();
  const result: TransferPairCandidate[] = [];
  for (const { pair } of scored) {
    if (used.has(pair.outflowId) || used.has(pair.inflowId)) continue;
    used.add(pair.outflowId);
    used.add(pair.inflowId);
    result.push(pair);
  }

  return result;
};

interface Edge {
  pair: TransferPairCandidate;
  to: string;
}

interface RawCycle {
  pairs: TransferPairCandidate[];
  accountPath: string[];
}

/** Rotates a closed loop to start (and end) at its lexicographically smallest account. */
const normaliseCycle = (raw: RawCycle): RawCycle => {
  const loop = raw.accountPath.slice(0, -1); // drop the repeated closing account
  let smallestIndex = 0;
  for (let i = 1; i < loop.length; i += 1) {
    if (loop[i]!.localeCompare(loop[smallestIndex]!) < 0) smallestIndex = i;
  }
  if (smallestIndex === 0) return raw;

  const rotatedPairs = [...raw.pairs.slice(smallestIndex), ...raw.pairs.slice(0, smallestIndex)];
  const rotatedAccounts = [...loop.slice(smallestIndex), ...loop.slice(0, smallestIndex)];
  return { pairs: rotatedPairs, accountPath: [...rotatedAccounts, rotatedAccounts[0]!] };
};

const cycleKey = (cycle: RawCycle): string =>
  cycle.pairs.map(pair => `${pair.outflowId}>${pair.inflowId}`).join('|');

/**
 * Finds closed loops of transfer candidates -- A to B and back, or a chain
 * through several accounts that returns to where it started. A two-account
 * round trip is the common case; longer loops are found the same way.
 *
 * Each pair can belong to at most one reported cycle. Cycles are reported
 * longest first, then by their (normalised) starting account, so the output
 * is deterministic regardless of the order pairs were supplied in.
 */
export const findTransferCycles = (
  pairs: readonly TransferPairCandidate[],
): TransferCycle[] => {
  if (pairs.length === 0) return [];

  const edgesByAccount = new Map<string, Edge[]>();
  for (const pair of pairs) {
    if (pair.fromAccountId === pair.toAccountId) continue; // not a real move
    const edges = edgesByAccount.get(pair.fromAccountId) ?? [];
    edges.push({ pair, to: pair.toAccountId });
    edgesByAccount.set(pair.fromAccountId, edges);
  }

  const accounts = [...edgesByAccount.keys()].sort((a, b) => a.localeCompare(b));
  const rawCycles: RawCycle[] = [];
  const seenKeys = new Set<string>();
  let steps = 0;

  const dfs = (
    start: string,
    current: string,
    visited: Set<string>,
    pathPairs: TransferPairCandidate[],
    pathAccounts: string[],
  ): void => {
    const edges = edgesByAccount.get(current);
    if (!edges) return;
    for (const edge of edges) {
      if (steps >= MAX_CYCLE_SEARCH_STEPS) return;
      steps += 1;

      if (edge.to === start) {
        const raw = normaliseCycle({
          pairs: [...pathPairs, edge.pair],
          accountPath: [...pathAccounts, edge.to],
        });
        const key = cycleKey(raw);
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          rawCycles.push(raw);
        }
        continue;
      }

      if (visited.has(edge.to)) continue;
      visited.add(edge.to);
      dfs(start, edge.to, visited, [...pathPairs, edge.pair], [...pathAccounts, edge.to]);
      visited.delete(edge.to);
    }
  };

  for (const start of accounts) {
    if (steps >= MAX_CYCLE_SEARCH_STEPS) break;
    dfs(start, start, new Set([start]), [], [start]);
  }

  rawCycles.sort((left, right) => (
    right.pairs.length - left.pairs.length
    || left.accountPath[0]!.localeCompare(right.accountPath[0]!)
  ));

  const usedPairs = new Set<TransferPairCandidate>();
  const cycles: TransferCycle[] = [];
  for (const raw of rawCycles) {
    if (raw.pairs.some(pair => usedPairs.has(pair))) continue;
    for (const pair of raw.pairs) usedPairs.add(pair);
    cycles.push({
      pairs: raw.pairs,
      accountPath: raw.accountPath,
      totalMoved: round2(raw.pairs.reduce((sum, pair) => sum + pair.amount, 0)),
    });
  }

  return cycles;
};

export type SingleLegSignal = 'provider_says_transfer' | 'name_suggests_transfer';

export interface SingleLegTransferCandidate {
  transactionId: string;
  /** 'out' for money leaving (positive amount), 'in' for money arriving. */
  direction: 'out' | 'in';
  /** Absolute, 2dp. */
  amount: number;
  accountId: string | null;
  /** YYYY-MM-DD, as given. */
  date: string;
  signals: SingleLegSignal[];
}

export type SingleLegVerdict = 'internal' | 'external';

/** A person's verdict on one unpaired transfer-looking row, as stored. */
export interface StoredSingleLegDecision {
  id: string;
  transactionId: string;
  verdict: SingleLegVerdict;
  decidedAt: string;
}

/*
 * Deliberately excludes the 'Savings' category as a signal here. In
 * `signalsFor` above it corroborates an already-matched pair; alone, on one
 * row with no partner, a Savings budget line only says the owner chose to
 * label their own spending that way -- it says nothing about which account,
 * if any, the money actually went to. Using it here would flag ordinary
 * categorised spending as a transfer candidate on category alone.
 */
const singleLegSignalsFor = (transaction: TransferCandidateTransaction): SingleLegSignal[] => {
  const signals: SingleLegSignal[] = [];
  if (transaction.providerCategory === 'transfer') signals.push('provider_says_transfer');
  if (suggestsTransfer(transaction.name)) signals.push('name_suggests_transfer');
  return signals;
};

/**
 * Finds rows that look like one leg of a transfer with no matching leg
 * anywhere in this ledger -- money moved to or from an account this app
 * never sees. Unlike `findTransferPairCandidates`, there is no second row to
 * corroborate the guess, so this only fires on direct evidence: the
 * provider's own classification, or the row's name.
 *
 * `excludedIds` is the caller's job to build: both legs of every confirmed
 * link, both legs of every currently proposed pair candidate (a row already
 * explained by a pairing should not also be offered as unpaired), and every
 * row that already carries a single-leg verdict. This function does not
 * re-derive any of that -- it only skips what it is told to.
 *
 * A row with an unparseable date is still proposed; the date string is
 * passed through as given so the caller can still decide, it just sorts
 * last here for lack of anything to sort it by.
 */
export const findSingleLegTransferCandidates = (
  transactions: readonly TransferCandidateTransaction[],
  excludedIds: ReadonlySet<string>,
): SingleLegTransferCandidate[] => {
  const candidates: SingleLegTransferCandidate[] = [];
  for (const transaction of transactions) {
    if (excludedIds.has(transaction.id)) continue;
    const amountPence = pence(transaction.amount);
    if (amountPence === 0) continue;

    const signals = singleLegSignalsFor(transaction);
    if (signals.length === 0) continue;

    candidates.push({
      transactionId: transaction.id,
      direction: amountPence > 0 ? 'out' : 'in',
      amount: Math.abs(amountPence) / 100,
      accountId: transaction.accountId,
      date: transaction.date,
      signals,
    });
  }

  candidates.sort((left, right) => {
    const leftValid = dateAtMidnightUtc(left.date) !== undefined;
    const rightValid = dateAtMidnightUtc(right.date) !== undefined;
    if (leftValid !== rightValid) return leftValid ? -1 : 1; // unparseable dates sort last
    if (leftValid && left.date !== right.date) return left.date < right.date ? 1 : -1; // descending
    return left.transactionId.localeCompare(right.transactionId);
  });

  return candidates;
};

/**
 * A pair a person has confirmed really is one internal movement.
 *
 * Detection above proposes; this is the record of the answer. Only confirmed
 * links change a figure -- an amount and a date agreeing is a coincidence
 * often enough that acting on it unasked would reclassify real income as
 * internal movement, which is a worse error than the one it corrects.
 */
export interface ConfirmedTransferLink {
  outflowTransactionId: string;
  inflowTransactionId: string;
}

/**
 * Every transaction id excluded from income and spending totals: both legs
 * of every confirmed pair, plus every single-leg row a person has marked
 * 'internal'.
 *
 * Income and spending totals exclude these. Both legs of a confirmed pair
 * go: the money leaving one account and arriving in another is a single
 * movement between pockets the owner already had, so counting either leg
 * would overstate the month -- the outflow as spending it never did, the
 * inflow as income it never earned. An 'internal' single leg is excluded for
 * the same reason -- its other leg exists, just not in this ledger, so it is
 * still a movement between the owner's own pockets, not spending or income.
 * 'external' adds nothing: that verdict means the row really was spending or
 * income, so it stays counted.
 *
 * The balances themselves are untouched. Moving £500 to savings really does
 * leave the current account £500 lighter; what it does not do is mean £500
 * was spent.
 */
export const transferExcludedTransactionIds = (
  links: readonly ConfirmedTransferLink[],
  singleLegs: readonly { transactionId: string; verdict: SingleLegVerdict }[] = [],
  autoPairs: readonly Pick<TransferPairCandidate, 'outflowId' | 'inflowId'>[] = [],
  autoInternalIds: readonly string[] = [],
): Set<string> => {
  const excluded = new Set<string>();
  for (const link of links) {
    excluded.add(link.outflowTransactionId);
    excluded.add(link.inflowTransactionId);
  }
  for (const pair of autoPairs) {
    excluded.add(pair.outflowId);
    excluded.add(pair.inflowId);
  }
  for (const singleLeg of singleLegs) {
    if (singleLeg.verdict === 'internal') excluded.add(singleLeg.transactionId);
  }
  for (const id of autoInternalIds) {
    excluded.add(id);
  }
  return excluded;
};

/** A confirmed link as stored: the pair, plus its identity and when. */
export interface StoredTransferLink extends ConfirmedTransferLink {
  id: string;
  confirmedAt: string;
}

/**
 * A pair a person has looked at and said is not a transfer.
 *
 * Changes no figure. Its only effect is that detection stops proposing the
 * same pairing (`excludedPairs` above); either row can still pair with
 * something else.
 */
export interface StoredTransferDismissal {
  id: string;
  outflowTransactionId: string;
  inflowTransactionId: string;
  dismissedAt: string;
}
