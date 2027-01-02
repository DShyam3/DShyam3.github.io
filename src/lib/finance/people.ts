/**
 * People in bank rows: who money comes from and goes to, and which earlier
 * spend an incoming payment from a person is probably paying back (friends
 * splitting a bill).
 *
 * Suggestions are only suggestions. The owner confirms them elsewhere; a
 * confirmed link is a stored netting row of kind 'reimbursement'.
 *
 * Sign convention: amount > 0 is money out, amount < 0 is money in.
 * Pure: rows in, summary out. No model output reaches any figure here.
 */

import { bankWording } from '../../../supabase/functions/_shared/payee-name';
import { epochDay } from './dates';
import { merchantSlug, resolveMerchant } from './merchant';
import { MERCHANT_DIRECTORY } from './merchant-directory';
import type { StoredTransactionNetting } from './tx-netting';

export const PEOPLE_LOOKBACK_DAYS = 120;
export const PEOPLE_MAX_SPLIT = 6;
export const PEOPLE_TOTALS_DAYS = 365;
/** Only money that landed this recently is suggested: an older payment is linked by hand, not raised as news. */
export const PEOPLE_SUGGEST_DAYS = 60;
/** A spend that is the only fit, with no reference to back it, must be this recent to be suggested. */
export const PEOPLE_SOLE_FIT_DAYS = 45;
/** A repayment may land this many days before the spend: card charges post late, and people pay when you book. */
export const PEOPLE_PREPAY_DAYS = 7;
/** Payments from different people this close together, for about the same amount, are read as one shared cost. */
export const PEOPLE_GROUP_DAYS = 3;

export interface PeopleTransaction {
  id: string;
  name: string;
  merchant?: string;
  amount: number;
  date: string;
  category: string;
  accountId?: string;
  bankAccountId?: string;
}

export interface PeopleInput {
  transactions: readonly PeopleTransaction[];
  /** Rows already answered as transfers or the owner's own money: never people, never parents. */
  excludedIds: ReadonlySet<string>;
  /** Card account ids (accountId or bankAccountId): their rows never parse as people by the bank-format rules. */
  cardAccountIds: ReadonlySet<string>;
  /** Every stored netting link. Only 'reimbursement' with a person inflow is a confirmed people link; any kind makes its inflow unavailable for suggestion. */
  netting: readonly Pick<StoredTransactionNetting, 'id' | 'parentTransactionId' | 'inflowTransactionId' | 'kind'>[];
  dismissed: ReadonlySet<string>;
  today: string;
}

export interface ParsedPayee { key: string; name: string; reference: string }

export interface PersonPayment {
  id: string;
  date: string;
  /** Positive £. */
  amount: number;
  reference: string;
  direction: 'in' | 'out';
}

export interface PersonMatch {
  inflowId: string;
  parentId: string;
  personKey: string;
  parentName: string;
  parentAmount: number;
  parentDate: string;
  inflowAmount: number;
  split: number;
  daysToRepay: number;
  referenceFits: boolean;
  confirmed: boolean;
  nettingId?: string;
}

export interface Person {
  key: string;
  name: string;
  paidIn: number;
  paidOut: number;
  payments: PersonPayment[];
  medianDaysToRepay: number | null;
  matches: PersonMatch[];
}

export interface OpenShare {
  parentId: string;
  parentName: string;
  parentAmount: number;
  parentDate: string;
  split: number;
  paidShares: number;
  shareAmount: number;
  daysOpen: number;
}

/** Someone hidden by hand, listed so they can be brought back. */
export interface HiddenPerson {
  key: string;
  /** As their bank rows name them, or the stored key when no loaded row does. */
  name: string;
  /** A row from the last year still reads as theirs, so unhiding puts them back in `people`. */
  recent: boolean;
}

export interface PeopleSummary {
  people: Person[];
  hidden: HiddenPerson[];
  suggestions: PersonMatch[];
  openShares: OpenShare[];
}

/**
 * The summary with nothing left to ask: only answers already given. For when
 * the dismissed list did not load, so a question already answered is not asked
 * again. A payment whose suggestion is held back counts as unmatched.
 */
export const answeredOnly = (summary: PeopleSummary): PeopleSummary => ({
  people: summary.people.map(p => ({ ...p, matches: p.matches.filter(m => m.confirmed) })),
  hidden: summary.hidden,
  suggestions: [],
  openShares: [],
});

const toPence = (amount: number): number => Math.round(amount * 100);

/** Words that mark an own account rather than a person. */
const OWN_WORDS = new Set([
  'account', 'accounts', 'savings', 'saver', 'isa', 'pot', 'pots', 'vault',
  'round', 'roundup', 'round-up', 'boosted', 'card', 'bank', 'payments', 'payment',
]);

/**
 * Words that mark an organisation: hidden by hand when one still gets through.
 * Left out on purpose: trades that are common surnames, such as Barber, Baker,
 * Butcher, Mason, Flowers and Kitchen.
 */
const TRADE_WORDS = new Set([
  'ltd', 'limited', 'plc', 'llp', 'inc', 'services', 'group', 'medical', 'practice', 'surgery', 'clinic', 'hospital', 'club', 'centre', 'center',
  'school', 'college', 'university', 'academy', 'council', 'trust', 'society', 'association',
  'shop', 'store', 'cafe', 'restaurant', 'hotel', 'gym', 'fitness', 'golf', 'golfing', 'studio',
  'stores', 'supermarket', 'market', 'express', 'news', 'newsagents', 'hardware', 'furniture', 'pharmacy', 'dental',
  'food', 'foods', 'wines', 'bakery', 'butchers', 'brewers', 'brewery', 'kebab', 'pizza', 'catering', 'takeaway',
  'taxis', 'cars', 'motors', 'garage', 'tyres', 'autos', 'travel', 'tours', 'energy', 'next',
  'electrical', 'plumbing', 'heating', 'roofing', 'builders', 'construction', 'contractors', 'cleaners', 'laundry',
  'trading', 'traders', 'holdings', 'solutions', 'enterprises', 'solicitors', 'accountants', 'insurance',
  'property', 'properties', 'lettings', 'estates', 'salon', 'barbers',
]);
const isTradeWord = (word: string): boolean => TRADE_WORDS.has(word.toLowerCase().replace(/[^\p{L}]/gu, ''));

// A title is part of how a bank prints a person, not part of their name.
const TITLES = /^(?:mr|mrs|ms|miss|mx|dr)\.?\s+/i;

/** What a reference word may stand for in a merchant name. Small on purpose. */
const SYNONYMS: Readonly<Record<string, readonly string[]>> = (() => {
  const travel = ['air', 'airline', 'airways', 'expedia', 'easyjet', 'ryanair', 'jet2', 'wizz', 'skyscanner', 'lastminute', 'opodo', 'booking'];
  const film = ['vue', 'odeon', 'cineworld', 'curzon', 'picturehouse', 'everyman', 'cinema'];
  const stay = ['airbnb', 'booking', 'hotel', 'hostel', 'expedia', 'travelodge'];
  const ride = ['uber', 'bolt'];
  return {
    flight: travel,
    cinema: film, film, movie: film,
    hotel: stay, trip: stay, holiday: stay, stay,
    taxi: ride, uber: ride,
  };
})();

// Money moved, not spent on something shared: card bills, transfers, savings.
const NOT_A_SHARED_SPEND_CATEGORY = new Set(['Transfers', 'Savings', 'Income', 'Cashback']);
const NOT_A_SHARED_SPEND = /\b(?:transfer|american express|amex|direct debit|standing order|repayment|credit card|payment received|interest)\b|^\s*\d[\d\s]{5,}/i;

// Capitals after a hyphen or apostrophe too: "George-Jones", "O'Neil".
const titleCase = (w: string): string => w.toLowerCase().replace(/(^|[-'])([a-z])/g, (_, sep: string, c: string) => sep + c.toUpperCase());

interface InternalPayee extends ParsedPayee { firstNameFirst: boolean }

const P1 = /^(?:payment\s+)?(from|to)\s+(.+?)(?:\s+-\s+(.*))?$/i;
const P2 = /^((?:[A-Z][A-Z'&-]+ )*[A-Z][A-Z'&-]+)((?: [A-Z]){1,3})(?: (.*))?$/;
const P3 = /^((?:[A-Z]{1,2} ){1,3})([A-Z][A-Z&'-]{2,})(?: (.*))?$/;

const isNameLike = (payee: string): boolean => {
  const words = payee.split(' ');
  if (words.length < 2 || words.length > 4) return false;
  return words.every(w => {
    const lower = w.toLowerCase();
    return /^\p{L}/u.test(w) && !/\d/.test(w)
      && !OWN_WORDS.has(lower) && !OWN_WORDS.has(lower.replace(/[^\p{L}]/gu, '')) && !isTradeWord(w);
  });
};

const parseInternal = (
  tx: Pick<PeopleTransaction, 'name' | 'merchant' | 'amount'>,
  isCard: boolean,
): InternalPayee | null => {
  const text = (bankWording(tx) || tx.merchant || '').trim().replace(/\s+/g, ' ');
  // A shop the directory recognises is never a person ("PRET A MANGER" is not "A Pret").
  const knownShop = (s: string): boolean => s !== '' && resolveMerchant(s).known;
  // A From/To payee must be a directory key or alias outright: resolveMerchant also matches
  // on the leading word, which would turn "To Zara Smith" into the shop Zara.
  const exactShop = (s: string): boolean => MERCHANT_DIRECTORY[merchantSlug(s)] !== undefined;
  if (knownShop(text) || knownShop((tx.merchant ?? '').trim())) return null;

  const m1 = P1.exec(text);
  if (m1) {
    const dir = m1[1].toLowerCase();
    if ((dir === 'from' && tx.amount < 0) || (dir === 'to' && tx.amount > 0)) {
      // "Benjamin Hooper,benjamin Ryan Hooper": the bank repeats the name after a comma.
      const payee = m1[2].split(',')[0].trim().replace(TITLES, '');
      if (!exactShop(payee) && isNameLike(payee)) {
        const words = payee.split(' ');
        let i = words.length;
        while (i > 1 && words[i - 1].length === 1) i--;
        const initials = words.slice(i).map(w => w.toUpperCase());
        const reference = (m1[3] ?? '').trim();
        if (initials.length > 0) {
          const surname = words.slice(0, i);
          return {
            key: `${surname.join(' ').toUpperCase()} ${initials[0]}`,
            name: `${initials.join(' ')} ${surname.map(titleCase).join(' ')}`,
            reference,
            firstNameFirst: false,
          };
        }
        return {
          key: `${words[words.length - 1].toUpperCase()} ${words[0][0].toUpperCase()}`,
          name: words.map(titleCase).join(' '),
          reference,
          firstNameFirst: true,
        };
      }
    }
    return null;
  }

  if (isCard) return null;

  // P3 before P2: 'AP N NAIR&CO' would otherwise read as surname AP.
  const m3 = P3.exec(text);
  if (m3) {
    const tokens = m3[1].trim().split(' ');
    if (tokens.some(t => t.length === 1) && !isTradeWord(m3[2])) {
      return {
        key: `${m3[2]} ${tokens[0][0]}`,
        name: `${tokens.join(' ')} ${titleCase(m3[2])}`,
        reference: (m3[3] ?? '').trim(),
        firstNameFirst: false,
      };
    }
  }
  const m2 = P2.exec(text);
  if (m2 && !m2[1].split(' ').some(isTradeWord)) {
    const initials = m2[2].trim().split(' ');
    return {
      key: `${m2[1]} ${initials[0]}`,
      name: `${initials.join(' ')} ${m2[1].split(' ').map(titleCase).join(' ')}`,
      reference: (m2[3] ?? '').trim(),
      firstNameFirst: false,
    };
  }

  return null;
};

/**
 * Parses who a bank row's money went to or came from, or null when the row is
 * not a person. `isCard` rows only parse by the "From/To <name>" format.
 */
export const parsePayee = (
  tx: Pick<PeopleTransaction, 'name' | 'merchant' | 'amount'>,
  isCard: boolean,
): ParsedPayee | null => {
  const p = parseInternal(tx, isCard);
  return p ? { key: p.key, name: p.name, reference: p.reference } : null;
};

/** Card account ids: type 'credit', or a TrueLayer card id. Their rows only parse as people by the From/To format. */
export const cardAccountIdsOf = (accounts: readonly { id: string; type?: string }[]): Set<string> =>
  new Set(accounts.filter(a => a.type === 'credit' || a.id.startsWith('tl_card_')).map(a => a.id));

export const matchFingerprint = (inflowId: string, parentId: string): string => `people-match:${inflowId}>${parentId}`;
const HIDE_PREFIX = 'people-hide:';
export const hideFingerprint = (personKey: string): string => `${HIDE_PREFIX}${personKey}`;
export const settledFingerprint = (parentId: string): string => `people-settled:${parentId}`;

/**
 * How far one share may sit from an exact split, in pence: 0.2% of it, at
 * least 1p and at most £1. Someone sending £621 for half of £1,240.99 has
 * rounded up; someone sending £21 for a third of £60 has not split it.
 */
export const shareTolerance = (x: number): number => Math.min(100, Math.max(1, Math.round(x * 0.002)));

/** Smallest k in 2..max where k shares of x pence land within k share tolerances of P; 0 when none. */
const splitFit = (x: number, P: number): number => {
  for (let k = 2; k <= PEOPLE_MAX_SPLIT; k++) {
    if (Math.abs(P - k * x) <= k * shareTolerance(x)) return k;
  }
  return 0;
};

const referenceTokens = (reference: string): string[] =>
  reference.toLowerCase().split(/[^a-z]+/)
    .filter(w => w.length >= 3)
    .map(w => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w));

const referenceFits = (reference: string, parent: Pick<PeopleTransaction, 'name' | 'merchant'>): boolean => {
  const words = `${bankWording(parent)} ${parent.merchant ?? ''}`.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  return referenceTokens(reference).some(token => {
    if (words.includes(token)) return true;
    return (SYNONYMS[token] ?? []).some(syn =>
      words.some(w => w === syn || (syn.length >= 4 && w.startsWith(syn))));
  });
};

const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
};

interface Row { tx: PeopleTransaction; day: number; pence: number }
interface PersonRow extends Row { payee: InternalPayee }

/**
 * Summarises the people in the rows: totals, payments, confirmed and suggested
 * repayment matches, and shares still owed on confirmed splits.
 */
export const summarisePeople = (input: PeopleInput): PeopleSummary => {
  const todayDay = epochDay(input.today);
  if (todayDay === undefined) return { people: [], hidden: [], suggestions: [], openShares: [] };

  const rows = new Map<string, Row>();
  for (const tx of input.transactions) {
    if (!Number.isFinite(tx.amount)) continue;
    const day = epochDay(tx.date);
    const pence = toPence(tx.amount);
    if (day === undefined || pence === 0) continue;
    rows.set(tx.id, { tx, day, pence });
  }

  const personRows = new Map<string, PersonRow>();
  const byKey = new Map<string, PersonRow[]>();
  for (const [id, row] of rows) {
    if (input.excludedIds.has(id)) continue;
    const { accountId, bankAccountId } = row.tx;
    const isCard = (accountId !== undefined && input.cardAccountIds.has(accountId))
      || (bankAccountId !== undefined && input.cardAccountIds.has(bankAccountId));
    const payee = parseInternal(row.tx, isCard);
    if (!payee) continue;
    const pr: PersonRow = { ...row, payee };
    personRows.set(id, pr);
    const list = byKey.get(payee.key) ?? [];
    list.push(pr);
    byKey.set(payee.key, list);
  }

  const inTotals = (r: Row): boolean => r.day > todayDay - PEOPLE_TOTALS_DAYS && r.day <= todayDay;
  const visibleKeys = new Set<string>();
  for (const [key, list] of byKey) {
    if (!input.dismissed.has(hideFingerprint(key)) && list.some(inTotals)) visibleKeys.add(key);
  }

  const makeMatch = (inflow: PersonRow, parent: Row, confirmed: boolean, nettingId?: string): PersonMatch => {
    const x = -inflow.pence;
    const fit = splitFit(x, parent.pence);
    return {
      inflowId: inflow.tx.id,
      parentId: parent.tx.id,
      personKey: inflow.payee.key,
      parentName: parent.tx.merchant || parent.tx.name,
      parentAmount: parent.pence / 100,
      parentDate: parent.tx.date,
      inflowAmount: x / 100,
      split: confirmed ? (fit || Math.max(1, Math.round(parent.pence / x))) : fit,
      // Paid before the charge posted counts as same day.
      daysToRepay: Math.max(0, inflow.day - parent.day),
      referenceFits: referenceFits(inflow.payee.reference, parent.tx),
      confirmed,
      ...(nettingId !== undefined ? { nettingId } : {}),
    };
  };

  // Confirmed links.
  const confirmed: PersonMatch[] = [];
  for (const n of input.netting) {
    if (n.kind !== 'reimbursement') continue;
    const inflow = personRows.get(n.inflowTransactionId);
    const parent = rows.get(n.parentTransactionId);
    if (!inflow || inflow.pence >= 0 || !parent || parent.pence <= 0) continue;
    confirmed.push(makeMatch(inflow, parent, true, n.id));
  }

  const capacity = new Map<string, { count: number; keys: Set<string> }>();
  for (const m of confirmed) {
    const c = capacity.get(m.parentId) ?? { count: 0, keys: new Set<string>() };
    c.count++;
    c.keys.add(m.personKey);
    capacity.set(m.parentId, c);
  }

  // Suggestions.
  const nettedInflows = new Set(input.netting.map(n => n.inflowTransactionId));
  const parents = [...rows.values()].filter(r =>
    r.pence > 0 && !input.excludedIds.has(r.tx.id) && !personRows.has(r.tx.id)
    && !NOT_A_SHARED_SPEND_CATEGORY.has(r.tx.category) && !NOT_A_SHARED_SPEND.test(`${bankWording(r.tx)} ${r.tx.merchant ?? ''}`));
  const newestFirst = <T extends Row>(a: T, b: T): number => b.day - a.day || a.tx.id.localeCompare(b.tx.id);
  const inflows = [...personRows.values()]
    .filter(r => r.pence < 0 && visibleKeys.has(r.payee.key) && !nettedInflows.has(r.tx.id)
      && r.day <= todayDay && todayDay - r.day <= PEOPLE_SUGGEST_DAYS)
    // Oldest first: whoever paid back first takes a share before a later payer.
    .sort((a, b) => a.day - b.day || a.tx.id.localeCompare(b.tx.id));

  const suggestions: PersonMatch[] = [];
  const inWindow = (inflow: Row, parent: Row): boolean => {
    const days = inflow.day - parent.day;
    return days >= -PEOPLE_PREPAY_DAYS && days <= PEOPLE_LOOKBACK_DAYS;
  };
  const take = (m: PersonMatch): void => {
    suggestions.push(m);
    const cap = capacity.get(m.parentId) ?? { count: 0, keys: new Set<string>() };
    cap.count++;
    cap.keys.add(m.personKey);
    capacity.set(m.parentId, cap);
  };

  // Groups first: two or more people sending about the same amount within a
  // few days paid for one thing. Either you covered them all (k = n shares) or
  // you had a share too (k = n + 1). Only a group can cover a spend in full.
  const grouped = new Set<string>();
  for (const first of inflows) {
    if (grouped.has(first.tx.id)) continue;
    const tol = shareTolerance(-first.pence);
    const members = [first];
    for (const other of inflows) {
      if (grouped.has(other.tx.id) || members.some(m => m.tx.id === other.tx.id || m.payee.key === other.payee.key)) continue;
      if (Math.abs(other.day - first.day) <= PEOPLE_GROUP_DAYS && Math.abs(other.pence - first.pence) <= tol) members.push(other);
    }
    if (members.length < 2) continue;
    const n = members.length;
    const sum = -members.reduce((t, m) => t + m.pence, 0);
    const cands: { parent: Row; k: number; refFits: boolean; gap: number }[] = [];
    for (const parent of parents) {
      if (!members.every(m => inWindow(m, parent))) continue;
      if (capacity.has(parent.tx.id) || members.some(m => input.dismissed.has(matchFingerprint(m.tx.id, parent.tx.id)))) continue;
      const k = Math.abs(parent.pence - sum) <= n * tol ? n
        : n + 1 <= PEOPLE_MAX_SPLIT && Math.abs(parent.pence - (sum * (n + 1)) / n) <= (n + 1) * tol ? n + 1 : 0;
      if (k === 0) continue;
      cands.push({ parent, k, refFits: members.some(m => referenceFits(m.payee.reference, parent.tx)), gap: Math.abs(first.day - parent.day) });
    }
    cands.sort((a, b) => Number(b.refFits) - Number(a.refFits) || a.gap - b.gap || a.parent.tx.id.localeCompare(b.parent.tx.id));
    const best = cands[0];
    if (!best || !(best.refFits || (cands.length === 1 && best.gap <= PEOPLE_SOLE_FIT_DAYS))) continue;
    for (const m of members) {
      grouped.add(m.tx.id);
      take({ ...makeMatch(m, best.parent, false), split: best.k });
    }
  }

  for (const inflow of inflows) {
    if (grouped.has(inflow.tx.id)) continue;
    const cands: PersonMatch[] = [];
    const gap = new Map<string, number>();
    for (const parent of parents) {
      if (!inWindow(inflow, parent)) continue;
      if (input.dismissed.has(matchFingerprint(inflow.tx.id, parent.tx.id))) continue;
      const m = makeMatch(inflow, parent, false);
      if (m.split === 0) continue;
      const cap = capacity.get(parent.tx.id);
      if (cap && (cap.count >= m.split - 1 || cap.keys.has(m.personKey))) continue;
      cands.push(m);
      gap.set(parent.tx.id, Math.abs(inflow.day - parent.day));
    }
    const gapOf = (m: PersonMatch): number => gap.get(m.parentId) ?? 0;
    cands.sort((a, b) =>
      Number(b.referenceFits) - Number(a.referenceFits)
      || gapOf(a) - gapOf(b)
      || a.split - b.split
      || a.parentId.localeCompare(b.parentId));
    const best = cands[0];
    if (!best || !(best.referenceFits || (cands.length === 1 && gapOf(best) <= PEOPLE_SOLE_FIT_DAYS))) continue;
    take(best);
  }

  // People.
  const dayOf = (id: string): number => rows.get(id)?.day ?? 0;
  const matchOrder = (a: PersonMatch, b: PersonMatch): number =>
    dayOf(b.inflowId) - dayOf(a.inflowId) || a.inflowId.localeCompare(b.inflowId);
  // The longest first-name-first form, else however the newest row writes it.
  const displayName = (list: readonly PersonRow[]): string =>
    list.filter(r => r.payee.firstNameFirst)
      .reduce<string | undefined>((best, r) => (best === undefined || r.payee.name.length > best.length ? r.payee.name : best), undefined)
      ?? [...list].sort(newestFirst)[0].payee.name;
  const people: Person[] = [];
  for (const key of visibleKeys) {
    const list = byKey.get(key) ?? [];
    const inWindow = list.filter(inTotals).sort(newestFirst);
    let inPence = 0;
    let outPence = 0;
    for (const r of inWindow) {
      if (r.pence < 0) inPence -= r.pence;
      else outPence += r.pence;
    }
    const matches = [...confirmed, ...suggestions].filter(m => m.personKey === key).sort(matchOrder);
    const days = matches.filter(m => m.confirmed).map(m => m.daysToRepay);
    people.push({
      key,
      name: displayName(list),
      paidIn: inPence / 100,
      paidOut: outPence / 100,
      payments: inWindow.map(r => ({
        id: r.tx.id,
        date: r.tx.date,
        amount: Math.abs(r.pence) / 100,
        reference: r.payee.reference,
        direction: r.pence < 0 ? 'in' : 'out',
      })),
      medianDaysToRepay: days.length ? median(days) : null,
      matches,
    });
  }
  people.sort((a, b) =>
    (b.paidIn + b.paidOut) - (a.paidIn + a.paidOut) || a.name.localeCompare(b.name));

  // Read from the stored answers, not the rows: someone with no recent row can still be brought back.
  const hidden = [...input.dismissed].filter(f => f.startsWith(HIDE_PREFIX)).map((f): HiddenPerson => {
    const key = f.slice(HIDE_PREFIX.length);
    const list = byKey.get(key);
    return { key, name: list ? displayName(list) : key, recent: list?.some(inTotals) ?? false };
  }).sort((a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key));

  // Open shares on confirmed splits.
  const openShares: OpenShare[] = [];
  const byParent = new Map<string, PersonMatch[]>();
  for (const m of confirmed) byParent.set(m.parentId, [...(byParent.get(m.parentId) ?? []), m]);
  for (const [parentId, links] of byParent) {
    const parent = rows.get(parentId);
    if (!parent) continue;
    const split = Math.max(...links.map(l => l.split));
    if (links.length >= split - 1 || input.dismissed.has(settledFingerprint(parentId))) continue;
    openShares.push({
      parentId,
      parentName: links[0].parentName,
      parentAmount: parent.pence / 100,
      parentDate: parent.tx.date,
      split,
      paidShares: links.length,
      shareAmount: Math.round(parent.pence / split) / 100,
      daysOpen: todayDay - parent.day,
    });
  }
  openShares.sort((a, b) => b.parentDate.localeCompare(a.parentDate) || a.parentId.localeCompare(b.parentId));

  suggestions.sort(matchOrder);
  return { people, hidden, suggestions, openShares };
};
