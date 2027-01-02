/**
 * Places gone back to over the last 12 months, against the 12 before. Pure: the spending ledger in, pounds out.
 * shortcut: a place the brand list does not know is sorted by its category, so an unfiled café is under Other.
 */

import { epochDay } from '@/lib/finance/dates';
import { brandOf, merchantCategoryFor, namesOtherBusiness } from '@/lib/finance/merchant-category';
import { canonicalMerchantName, cleanPayeeName } from '@/lib/finance/merchant';
import { hideFingerprint, parsePayee } from '@/lib/finance/people';
import { payeeMark } from '@/lib/finance/payee-mark';
import { planNamed } from '@/lib/finance/subscription-plans';
import { isToPerson, STORES } from '@/lib/finance/subscriptions';
import type { MockTransaction } from '../../finance-types';
import { shopId } from './activity-model';
import { yearBefore } from './cash-flow-model';

export type RegularKind = 'eating' | 'groceries' | 'travel' | 'other';

export interface Regular {
  key: string;
  /** The shop's own key. A supermarket's petrol shares it. */
  shop: string;
  name: string;
  kind: RegularKind;
  spent: number;
  visits: number;
  /** In the 12 months before. */
  before: number;
}

export interface Regulars {
  /** Dearest first. One no longer visited is last, at nothing. */
  places: Regular[];
  /** False when the records do not reach back over the 12 months before. */
  comparable: boolean;
}

const SUPERMARKETS: ReadonlySet<string> = new Set([
  'tesco', 'sainsburys', 'asda', 'morrisons', 'aldi', 'lidl', 'waitrose', 'co-op', 'marks-and-spencer', 'iceland',
  'ocado', 'costco', 'londis', 'budgens', 'spar', 'nisa', 'farmfoods', 'one-stop', 'premier-stores', 'whole-foods-market',
  'albert-heijn', 'carrefour', 'ica', 'mercadona', 'rewe',
]);

const BILLED: ReadonlySet<string | null> = new Set(['Home', 'Subscriptions']);
const PETROL = /\b(petrol|pfs|pay at pump)\b/i;

/** Visits, and the months they fall in, before a place is one gone back to. */
const VISITS = 5;
const MONTHS = 3;

/** Phones, power and subscriptions have their own pages, and a person or a cash machine is no shop. Amazon sells both, and is mostly parcels. */
const isPlace = (text: string): boolean => {
  const brand = brandOf(text)?.slug ?? '';
  return !(STORES.has(brand) && brand !== 'amazon') && !BILLED.has(merchantCategoryFor(text)) && !planNamed(text) && !isToPerson(text)
    && !(SUPERMARKETS.has(shopId(text)) && namesOtherBusiness(text)) && ['brand', 'initials'].includes(payeeMark(text).kind);
};

const kindOf = (text: string, category: string): RegularKind => {
  const filed = merchantCategoryFor(text) ?? category;
  const supermarket = SUPERMARKETS.has(brandOf(text)?.slug ?? '');
  if (/transport|travel|fuel|petrol/i.test(filed) || supermarket && PETROL.test(text)) return 'travel';
  if (supermarket || /grocer|supermarket/i.test(filed)) return 'groceries';
  return /food|eating|restaurant|coffee|takeaway/i.test(filed) ? 'eating' : 'other';
};

interface Tally { pence: number; visits: number; months: Set<string> }
const tally = (): Tally => ({ pence: 0, visits: 0, months: new Set() });

/** Once a month is a bill's rhythm, and one may slip into the month before. Nobody is billed for lunch. */
const goneBackTo = ({ visits, months }: Tally, kind: RegularKind): boolean =>
  visits >= VISITS && months.size >= MONTHS && (kind === 'eating' || kind === 'groceries' || visits >= months.size + 2);

export function regularsOf({ ledger, cardIds, dismissed, today }: {
  /** Less refunds, savings and the owner's own money moving. */
  ledger: readonly MockTransaction[];
  cardIds: ReadonlySet<string>;
  /** People hidden on the People page count as shops. */
  dismissed: ReadonlySet<string>;
  today: string;
}): Regulars {
  const lastYear = yearBefore(today, today).to;
  const yearBeforeThat = yearBefore(lastYear, lastYear).to;
  const known = new Map<string, boolean>();
  const places = new Map<string, { shop: string; name: string; kind: RegularKind; latest: MockTransaction; now: Tally; before: Tally }>();
  let first = today;
  for (const tx of ledger) {
    const date = tx.date.slice(0, 10);
    const text = cleanPayeeName((tx.merchant || tx.name).trim());
    if (tx.amount <= 0 || date > today || !text) continue;
    if (!known.has(text)) known.set(text, isPlace(text));
    if (!known.get(text)) continue;
    const person = parsePayee(tx, cardIds.has(tx.accountId ?? '') || cardIds.has(tx.bankAccountId ?? ''));
    if (person && !dismissed.has(hideFingerprint(person.key))) continue;
    if (date < first && epochDay(date) !== undefined) first = date;
    if (date <= yearBeforeThat) continue;
    const shop = shopId(text);
    const kind = kindOf(text, tx.category);
    // Filling the car is not the weekly shop, and would hide what either costs.
    const petrol = kind === 'travel' && SUPERMARKETS.has(brandOf(text)?.slug ?? '');
    const key = petrol ? `${shop} petrol` : shop;
    let place = places.get(key);
    if (!place) places.set(key, place = { shop, name: '', kind, latest: tx, now: tally(), before: tally() });
    if (!place.name || `${date}${tx.id}` > `${place.latest.date.slice(0, 10)}${place.latest.id}`) Object.assign(place, { latest: tx, kind, name: `${canonicalMerchantName(text)}${petrol ? ' petrol' : ''}` });
    const sum = date > lastYear ? place.now : place.before;
    sum.pence += Math.round(tx.amount * 100);
    sum.visits += 1;
    sum.months.add(date.slice(0, 7));
  }
  // A first visit within its first week will do.
  const comparable = epochDay(first)! <= epochDay(yearBeforeThat)! + 7;
  return {
    comparable,
    places: [...places]
      .filter(([, { kind, now, before }]) => goneBackTo(now, kind) || (comparable && goneBackTo(before, kind)))
      .map(([key, { shop, name, kind, now, before }]) => ({ key, shop, name, kind, spent: now.pence / 100, visits: now.visits, before: before.pence / 100 }))
      .sort((a, b) => b.spent - a.spent || b.before - a.before || a.name.localeCompare(b.name)),
  };
}

const sum = (places: readonly Regular[], of: 'spent' | 'before'): number => places.reduce((total, place) => total + Math.round(place[of] * 100), 0) / 100;

export interface RegularsSum {
  spent: number;
  before: number;
  /** The place that went up the most, and the one that came down the most. */
  up: Regular | null;
  down: Regular | null;
}

export function sumOf(places: readonly Regular[]): RegularsSum {
  const moved = [...places].sort((a, b) => (b.spent - b.before) - (a.spent - a.before));
  const [up, down] = [moved[0], moved[moved.length - 1]];
  return {
    spent: sum(places, 'spent'),
    before: sum(places, 'before'),
    up: up && up.spent > up.before ? up : null,
    down: down && down.spent < down.before ? down : null,
  };
}
