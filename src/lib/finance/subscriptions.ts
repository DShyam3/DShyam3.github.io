/**
 * The sums behind the Subscriptions page: what each costs this year, which ones Finance had missed, where two do the
 * same job, and what came back. Pure: rows in, figures out. Money is added in pence.
 */
import { fullOn, priceOn } from './bill-plan';
import { billOccurrences } from './bill-schedule';
import { epochDay, isoOfEpochDay } from './dates';
import { brandOf, merchantCategoryFor } from './merchant-category';
import { payeeMark } from './payee-mark';
import { billLikeCandidate, candidateMatchesBill, draftFromCandidate, isActiveRecurring, isTransferLike, pricedCandidate, recurringPaymentKey, type RecurringCandidate } from './recurring-detection';
import { NON_SUBSCRIPTION_SLUGS, pricedAt, pricePence } from './shared-name';
import { isLivingCost } from './subscription-lifecycle';
import { nameOf, namesAtBank, planAtPrice, planNamed, planOf, storageSize, type Benefit, type Kind, type SubscriptionPlan } from './subscription-plans';
import type { MockTransaction, RecurringBill } from './types';

const PERIOD_DAYS: Record<RecurringBill['frequency'], number> = { weekly: 7, monthly: 31, quarterly: 92, annually: 366 };
const PER_YEAR: Record<RecurringBill['frequency'], number> = { weekly: 52, monthly: 12, quarterly: 4, annually: 1 };
/** A bank that stopped sending payments is waited for this long before its subscriptions count as stopped. */
const BANK_LAG_DAYS = 92;
/** One that began within this long is new. */
const NEW_DAYS = 92;
/** A new one starts up to this long after the last payment of the one it took over from. A phone network may still send a final bill. */
const HANDOVER_DAYS = { gap: 62, finalBill: 35 };
/** People settle up within about this long. */
const PAY_BACK_DAYS = 14;

const dayOf = (date: string): number => epochDay(date) ?? 0;
const pence = (row: MockTransaction): number => Math.round((row.chargedAmount ?? row.amount) * 100);
export const accountOf = (row: MockTransaction): string => row.bankAccountId || row.accountId || '';
export const byNewest = (rows: readonly MockTransaction[]): MockTransaction[] => [...rows].sort((a, b) => b.date.localeCompare(a.date));

/** Whether a rhythm was still going at the last payment its account sent. */
export const stillPaid = (payments: readonly MockTransaction[], frequency: RecurringBill['frequency'], newest: ReadonlyMap<string, string>, today: string): boolean => {
  const last = byNewest(payments)[0];
  if (!last) return false;
  const sent = dayOf(newest.get(accountOf(last)) ?? last.date);
  const upTo = dayOf(today) - sent <= BANK_LAG_DAYS ? Math.min(sent, dayOf(today)) : dayOf(today);
  return upTo - dayOf(last.date) <= PERIOD_DAYS[frequency] * 1.5;
};

/** The newest day each account has a payment for. */
export const newestByAccount = (rows: readonly MockTransaction[]): Map<string, string> => {
  const newest = new Map<string, string>();
  for (const row of rows) if (row.date > (newest.get(accountOf(row)) ?? '')) newest.set(accountOf(row), row.date);
  return newest;
};

/** Set when the last twelve months say more than the schedule does: the price moves about, or months are skipped. */
export interface UsualYear { total: number; times: number; skips: boolean }

const usualYear = (bill: RecurringBill, payments: readonly MockTransaction[]): UsualYear | null => {
  const rows = byNewest(payments);
  const [last, first] = [rows[0], rows[rows.length - 1]];
  if (!last || !first || bill.plan?.next || bill.frequency === 'annually' || dayOf(last.date) - dayOf(first.date) < 330) return null;
  // No more than a year has, or a payment a day early would make thirteen months.
  const year = rows.filter(row => dayOf(row.date) > dayOf(last.date) - 365).slice(0, PER_YEAR[bill.frequency]);
  const skips = year.length < PER_YEAR[bill.frequency] * 0.8;
  if (!skips && new Set(year.map(pence)).size < 4) return null;
  return { total: year.reduce((sum, row) => sum + pence(row), 0) / 100, times: year.length, skips };
};

/** What a bill costs over a calendar year: what was paid, then each date still to come at the price it will have. */
export const costInYear = (bill: RecurringBill, payments: readonly MockTransaction[], year: number): number => {
  const latest = byNewest(payments)[0]?.date;
  const due = billOccurrences(bill, `${year}-01-01`, `${year}-12-31`, latest);
  // No day to place it by: a full year at today's price.
  if (due.length === 0) return Math.round(bill.amount * PER_YEAR[bill.frequency] * 100) / 100;
  const window = PERIOD_DAYS[bill.frequency] / 2;
  const left = new Set(payments);
  // Nothing was due before the first payment the bank knows of.
  const began = Math.min(...payments.map(row => dayOf(row.date)));
  // Two yearly ones paid on one day are one bill.
  const withIt = (paid: MockTransaction) => (bill.frequency === 'annually' ? payments.filter(row => row.date === paid.date) : [paid]);
  return due.filter(date => payments.length === 0 || dayOf(date) > began - window).reduce((sum, date) => {
    const paid = [...left].filter(row => Math.abs(dayOf(row.date) - dayOf(date)) < window)
      .sort((a, b) => Math.abs(dayOf(a.date) - dayOf(date)) - Math.abs(dayOf(b.date) - dayOf(date)))[0];
    if (paid) left.delete(paid);
    return sum + (paid ? withIt(paid).reduce((all, row) => all + pence(row), 0) : Math.round(priceOn(bill, date) * 100));
  }, 0) / 100;
};

/** Whether each of its latest payments was handed straight back, as a bank does with a fee it waives. */
export const givenBack = (payments: readonly MockTransaction[], credits: readonly MockTransaction[]): boolean => {
  const latest = byNewest(payments).slice(0, 3);
  return latest.length > 0 && latest.every(row => credits.some(credit => pence(credit) === -pence(row)
    && accountOf(credit) === accountOf(row) && Math.abs(dayOf(credit.date) - dayOf(row.date)) <= 1));
};

/** Money people sent soon after a payment, saying what it was for. */
export const paidBack = (payments: readonly MockTransaction[], credits: readonly MockTransaction[], plan: SubscriptionPlan | undefined, since: string) => {
  const rows = plan ? credits.filter(credit => credit.date >= since && planNamed(credit.name) === plan
    && payments.some(row => dayOf(credit.date) >= dayOf(row.date) && dayOf(credit.date) - dayOf(row.date) <= PAY_BACK_DAYS)) : [];
  return { total: -rows.reduce((sum, row) => sum + pence(row), 0) / 100, people: new Set(rows.map(row => row.name)).size };
};

export type FoundBy = 'name' | 'price' | 'paid-back' | 'dismissed' | 'repeats' | 'new';

export interface Subscription {
  /** The bill's id, or the suggestion's key. */
  id: string;
  name: string;
  /** As saved, or as it would be. */
  bill: RecurringBill;
  plan?: SubscriptionPlan;
  /** Newest first. */
  payments: MockTransaction[];
  /** £ this calendar year. */
  yearly: number;
  free: boolean;
  usual: UsualYear | null;
  next?: string;
  paidBack: { total: number; people: number };
  /** Missing once it is saved. */
  found?: { by: FoundBy; candidate?: RecurringCandidate };
  /** What did the same job and was last paid as this one began: it may have taken over. */
  replaces?: Replaced;
}

export interface Replaced { plan: SubscriptionPlan; bill?: RecurringBill; payments: MockTransaction[] }

export interface SubscriptionRows {
  bills: readonly RecurringBill[];
  /** The bank payments of each bill, by its id. */
  paidByBill: ReadonlyMap<string, readonly MockTransaction[]>;
  /** What repeats and is not a bill yet. */
  candidates: readonly RecurringCandidate[];
  /** Those of them that look like a saved bill under a new name, by key: Bills joins those. */
  likeBill?: ReadonlyMap<string, unknown>;
  /** Spending, without money moved between own accounts. */
  ledger: readonly MockTransaction[];
  /** Every payment, in and out. */
  all: readonly MockTransaction[];
  today: string;
}

const nextDue = (bill: RecurringBill, payments: readonly MockTransaction[], today: string): string | undefined => {
  const latest = payments[0]?.date;
  return billOccurrences(bill, today, isoOfEpochDay(dayOf(today) + 400), latest)
    .find(date => !latest || dayOf(date) - dayOf(latest) > PERIOD_DAYS[bill.frequency] / 2);
};

/** Money to one of these is a card paid off, savings or tax. */
const BANKS: ReadonlySet<string> = new Set(['lloyds', 'barclaycard', 'barclays', 'trading212', 'hsbc', 'santander', 'revolut', 'kraken', 'monzo', 'chase', 'vanguard', 'sei',
  'freetrade', 'hmrc', 'american-express', 'natwest', 'nationwide', 'tsb', 'wise', 'coinbase']);

const MORE_BANKS = /\b(starling|halifax|mbna|capital one|first direct|virgin money)\b/i;
/** Money the bank says went to somebody, whatever their name also means. */
export const isToPerson = (name: string): boolean => /^((bill )?payment |sent )?to\s/i.test(name.trim());

/** A shop, a card being paid off, or a person: paid often, subscribed to never. */
export const isNoSubscription = (name: string): boolean => {
  const slug = brandOf(name)?.slug;
  return slug !== undefined && (NON_SUBSCRIPTION_SLUGS.has(slug) || BANKS.has(slug)) || MORE_BANKS.test(name) || ['Food & Drink', 'Transportation'].includes(merchantCategoryFor(name) ?? '')
    || !['brand', 'initials'].includes(payeeMark(name).kind) || isToPerson(name);
};

/** Brands that bill for other people's subscriptions under their own name. */
export const STORES: ReadonlySet<string> = new Set(['apple', 'google', 'paypal', 'amazon']);

export const payee = (row: MockTransaction): string => row.merchant?.trim() || row.name;

/** Payments no bill and no suggestion accounts for. */
const unexplained = ({ paidByBill, candidates, ledger, today }: SubscriptionRows): MockTransaction[] => {
  const taken = new Set([...[...paidByBill.values()].flat(), ...candidates.flatMap(c => c.payments)].map(row => row.id));
  return ledger.filter(row => row.amount > 0 && row.date <= today && !taken.has(row.id) && !isTransferLike(row));
};

/** Recent payments at a price a store's known plan costs, that nothing else explains. */
const atKnownPrices = ({ bills, today }: SubscriptionRows, rest: readonly MockTransaction[], newest: ReadonlyMap<string, string>): RecurringCandidate[] => {
  const groups = new Map<string, MockTransaction[]>();
  for (const row of rest) {
    const name = payee(row);
    if (!planAtPrice(name, pricePence(row) / 100)) continue;
    const key = `${recurringPaymentKey(name, accountOf(row))}|${pricePence(row)}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.values()]
    .filter(rows => stillPaid(rows, 'monthly', newest, today))
    .map(rows => pricedCandidate(byNewest(rows).reverse()))
    .filter(candidate => !bills.some(bill => candidateMatchesBill(candidate, bill)));
};

/** Its latest stretch: what came before a gap this long was another time. */
const latestRun = (oldestFirst: readonly MockTransaction[], gapDays: number): MockTransaction[] => {
  let from = oldestFirst.length - 1;
  while (from > 0 && dayOf(oldestFirst[from]!.date) - dayOf(oldestFirst[from - 1]!.date) <= gapDays) from -= 1;
  return oldestFirst.slice(Math.max(0, from));
};

/** From here one payment is a year of it, not a month, but for those that reach this by the month. */
const YEAR_PRICE_PENCE = 4000;
const DEAR_BY_THE_MONTH: ReadonlySet<string> = new Set(['chatgpt', 'claude', 'google-ai-pro', 'cursor']);

/**
 * Ones too new to have a rhythm, so they are asked about before they have cost much: a first payment to a service sold
 * only as a subscription, or the same price twice a month apart. What was turned down stays so under a new card or reference.
 */
const justStarted = ({ bills, paidByBill, today }: SubscriptionRows, rest: readonly MockTransaction[], newest: ReadonlyMap<string, string>): { candidate: RecurringCandidate; plan?: SubscriptionPlan }[] => {
  const out = bills.filter(bill => bill.plan?.out);
  const outPlans = new Set(out.flatMap(bill => planOf(bill)?.id ?? []));
  const outNames = new Set(out.flatMap(namesAtBank));
  const groups = new Map<string, MockTransaction[]>();
  for (const row of rest) {
    const key = recurringPaymentKey(payee(row), accountOf(row));
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups].flatMap(([key, group]) => {
    const ever = byNewest(group).reverse();
    const run = latestRun(ever, NEW_DAYS);
    const [before, last] = [run[run.length - 2], run[run.length - 1]!];
    const name = payee(last);
    const store = STORES.has(brandOf(name)?.slug ?? '');
    const plan = planNamed(name);
    if (isToPerson(name) || (plan ? outPlans.has(plan.id) : !store && outNames.has((JSON.parse(key) as string[])[0]!))) return [];
    const apart = before ? dayOf(last.date) - dayOf(before.date) : 0;
    const twice = run.length === 2 && pence(before!) === pence(last) && apart >= 26 && apart <= 35;
    // A shop's own price repeats by chance.
    if (!plan && (!twice || ['Shopping', 'Travel'].includes(merchantCategoryFor(name) ?? '') && !store)) return [];
    const yearly = plan?.yearly || plan && !twice && !DEAR_BY_THE_MONTH.has(plan.id) && plan.kind !== 'phone' && pence(last) >= YEAR_PRICE_PENCE;
    const payments = yearly ? ever : run;
    // Two paid on one day renew together.
    const amount = yearly ? payments.filter(row => row.date === last.date).reduce((sum, row) => sum + pence(row), 0) / 100 : pence(last) / 100;
    // A last bill after it was stopped is not a new start.
    if (run.length === 1 && plan && bills.some(bill => bill.status === 'inactive' && planOf(bill)?.id === plan.id
      && (paidByBill.get(bill.id) ?? []).some(row => row.date <= last.date && dayOf(last.date) - dayOf(row.date) <= HANDOVER_DAYS.gap))) return [];
    const priced = pricedCandidate(payments);
    // A store keeps its price in the key: its bare name is every subscription it bills for.
    const candidate: RecurringCandidate = { ...priced, key: store ? priced.key : key, amount, frequency: yearly ? 'annually' : 'monthly' };
    return stillPaid(payments, candidate.frequency, newest, today) && !bills.some(bill => candidateMatchesBill(candidate, bill))
      && (plan || !billLikeCandidate(candidate, bills, paidByBill)) ? [{ candidate, plan }] : [];
  });
};

/** The one a new one may have taken over from: a phone network for another, say. */
const replacedBy = ({ plan, payments }: Subscription, { bills, ledger, today }: SubscriptionRows): Replaced | undefined => {
  if (!plan?.kind) return undefined;
  const others = new Map<SubscriptionPlan, MockTransaction[]>();
  for (const row of ledger) {
    const other = row.amount > 0 && row.date <= today && !isToPerson(payee(row)) ? planNamed(payee(row)) : undefined;
    if (other?.kind === plan.kind) others.set(other, [...(others.get(other) ?? []), row]);
  }
  // From every payment to it: a network whose reference changes is not new each time.
  const began = latestRun([...byNewest([...payments, ...others.get(plan) ?? []])].reverse(), NEW_DAYS)[0];
  if (!began || dayOf(today) - dayOf(began.date) > NEW_DAYS) return undefined;
  others.delete(plan);
  return [...others].map(([other, rows]) => ({ plan: other, payments: byNewest(rows) })).filter(old => {
    const gap = dayOf(began.date) - dayOf(old.payments[0]!.date);
    return gap <= HANDOVER_DAYS.gap && gap >= (plan.kind === 'phone' ? -HANDOVER_DAYS.finalBill : 0)
      && latestRun([...old.payments].reverse(), NEW_DAYS)[0]!.date < began.date;
  }).sort((a, b) => b.payments[0]!.date.localeCompare(a.payments[0]!.date)).map(old => {
    const own = bills.filter(bill => !bill.paysAccountId && planOf(bill)?.id === old.plan.id);
    return { ...old, bill: own.find(isActiveRecurring) ?? own[0] };
  }).find(old => old.bill?.status !== 'inactive');
};

/** Every subscription, saved or not, dearest first. */
export const subscriptionsOf = (rows: SubscriptionRows): Subscription[] => {
  const { bills, paidByBill, candidates, all, today } = rows;
  const year = Number(today.slice(0, 4));
  const newest = newestByAccount(all);
  const credits = all.filter(row => row.amount < 0);

  const view = (bill: RecurringBill, paid: readonly MockTransaction[], plan: SubscriptionPlan | undefined, found?: Subscription['found']): Subscription => {
    const payments = byNewest(paid);
    const free = givenBack(payments, credits);
    const usual = usualYear(bill, payments);
    return {
      id: bill.id, name: nameOf(bill, plan), bill, plan, payments, free, usual, found,
      yearly: free ? 0 : usual?.total ?? costInYear(bill, payments, year),
      next: nextDue(bill, payments, today),
      paidBack: free ? { total: 0, people: 0 } : paidBack(payments, credits, plan, `${year - 1}-01-01`),
    };
  };

  const saved = bills.filter(bill => isActiveRecurring(bill) && !bill.paysAccountId).flatMap(bill => {
    const plan = planOf(bill);
    return plan || !isLivingCost(bill.category) ? [view(bill, paidByBill.get(bill.id) ?? [], plan)] : [];
  });

  /** What a payback, the name or the price says it is. */
  const guess = (draft: RecurringBill, paid: readonly MockTransaction[]): { plan?: SubscriptionPlan; by: FoundBy } => {
    const named = planNamed(draft.name);
    if (named) return { plan: named, by: 'name' };
    const store = draft.frequency === 'annually' && STORES.has(brandOf(draft.name)?.slug ?? '');
    // Small prices are paid back by chance too often for a reference alone to say which.
    const told = !store ? [] : credits.filter(credit => paid.some(row => dayOf(credit.date) >= dayOf(row.date) && dayOf(credit.date) - dayOf(row.date) <= PAY_BACK_DAYS
      && -pence(credit) <= pence(row))).flatMap(credit => planNamed(credit.name) ?? []);
    if (told[0]) return { plan: told[0], by: 'paid-back' };
    const plan = planOf(draft);
    return plan ? { plan, by: 'price' } : { by: 'repeats' };
  };

  const rest = unexplained(rows);
  const priced = atKnownPrices(rows, rest, newest);
  const explained = new Set(priced.flatMap(one => one.payments));
  const missed = [...candidates.filter(one => !rows.likeBill?.has(one.key)), ...priced].flatMap(candidate => {
    const last = candidate.payments[candidate.payments.length - 1];
    const draft: RecurringBill = { ...draftFromCandidate(candidate), id: candidate.key };
    const { plan, by } = guess(draft, candidate.payments);
    if (!stillPaid(candidate.payments, candidate.frequency, newest, today)) return [];
    if (!plan && (isLivingCost(last?.category) || isNoSubscription(candidate.name))) return [];
    return [view(plan ? { ...draft, name: plan.name, plan: { id: plan.id } } : draft, candidate.payments, plan, { by, candidate })];
  });

  const dismissed = bills.filter(bill => bill.status === 'dismissed' && !bill.plan?.out && !bill.paysAccountId).flatMap(bill => {
    const paid = byNewest(paidByBill.get(bill.id) ?? []);
    const plan = planOf(bill);
    if (!stillPaid(paid, bill.frequency, newest, today) || !plan && (isLivingCost(bill.category ?? paid[0]?.category) || isNoSubscription(bill.name))) return [];
    const prices = paid.map(pence).reverse();
    return [view({ ...bill, amount: prices[pricedAt(prices)]! / 100, status: 'active' }, paid, plan, { by: 'dismissed' })];
  });

  const known = [...saved, ...missed, ...dismissed];
  const plans = new Set(known.flatMap(sub => sub.plan?.id ?? []));
  const started = justStarted(rows, rest.filter(row => !explained.has(row)), newest).flatMap(({ candidate, plan }) => {
    const last = candidate.payments[candidate.payments.length - 1]!;
    if (plan ? plans.has(plan.id) : isLivingCost(last.category) || isNoSubscription(candidate.name)) return [];
    if (plan) plans.add(plan.id);
    const draft: RecurringBill = { ...draftFromCandidate(candidate), id: candidate.key };
    const sub = view(plan ? { ...draft, name: plan.name, plan: { id: plan.id } } : draft, candidate.payments, plan, { by: 'new', candidate });
    return sub.free ? [] : [sub];
  });

  const every = [...known, ...started].map(sub => (sub.found ? { ...sub, replaces: replacedBy(sub, rows) } : sub));
  // The new one's question settles the old one, so it is not asked about as well.
  const handedOver = new Set(every.flatMap(sub => sub.replaces?.plan.id ?? []));
  return every.filter(sub => !sub.found || !sub.plan || !handedOver.has(sub.plan.id)).sort((a, b) => b.yearly - a.yearly || a.name.localeCompare(b.name));
};

const addUp = (subs: readonly Subscription[]): number => subs.reduce((sum, sub) => sum + Math.round(sub.yearly * 100), 0) / 100;

export const yearTotals = (subs: readonly Subscription[]) => {
  const [known, missed] = [addUp(subs.filter(sub => !sub.found)), addUp(subs.filter(sub => sub.found))];
  const total = Math.round((known + missed) * 100) / 100;
  const share = (part: number) => (total > 0 ? Math.round((part / total) * 100) : 0);
  return { known, missed, total, monthly: Math.round((total / 12) * 100) / 100, knownShare: share(known), missedShare: share(missed) };
};

/** Price changes the owner noted that have not started, soonest first. */
export const risesAhead = (subs: readonly Subscription[], today: string) =>
  subs.flatMap(sub => (sub.bill.plan?.next && sub.bill.plan.next.from > today && sub.bill.plan.next.amount !== sub.bill.amount
    ? [{ sub, now: sub.bill.amount, next: sub.bill.plan.next.amount, from: sub.bill.plan.next.from, percent: Math.round(Math.abs(sub.bill.plan.next.amount / sub.bill.amount - 1) * 100) }] : []))
    .sort((a, b) => a.from.localeCompare(b.from));

/** What a plan's yearly choice is set to. */
export const pickedOf = ({ plan, bill }: Pick<Subscription, 'plan' | 'bill'>): Benefit | undefined => plan?.choose?.find(one => one.id === bill.plan?.pick);

export const benefitsOf = (sub: Pick<Subscription, 'plan' | 'bill'>): Benefit[] => {
  const picked = pickedOf(sub);
  return [...(sub.plan?.gives ?? []), ...(picked ? [picked] : []), ...(sub.bill.plan?.extra ?? []).map(name => ({ id: name, name }))];
};

export const storageOf = (subs: readonly Subscription[]) => subs.filter(sub => sub.plan?.storage).map(sub => {
  const sizeGb = storageSize(sub.bill, sub.plan);
  const readings = sub.bill.plan?.readings;
  return { sub, sizeGb, usedGb: readings?.[readings.length - 1]?.gb, fullOn: fullOn(readings, sizeGb) };
});

/** Two or more that do one job, with what each is inside, if it is not paid for by itself. */
export const sameJob = (subs: readonly Subscription[], kind: Kind): { name: string; sub: Subscription; inside: boolean }[] =>
  subs.flatMap(sub => [
    ...(sub.plan?.kind === kind ? [{ name: sub.name, sub, inside: false }] : []),
    ...benefitsOf(sub).filter(one => one.kind === kind).map(one => ({ name: one.name, sub, inside: true })),
  ]);

export type Covered = { benefit: Benefit; from: Subscription } & (
  /** Paid for twice. */
  | { state: 'twice'; paid: Subscription }
  /** Could be had instead of this year's choice. */
  | { state: 'could'; paid: Subscription; instead?: Benefit }
  /** No longer paid for. */
  | { state: 'sorted'; last: MockTransaction });

/** Subscriptions another one already gives, or could. */
export const coveredBy = (subs: readonly Subscription[], ledger: readonly MockTransaction[], today: string): Covered[] =>
  subs.flatMap(from => {
    const given = benefitsOf(from);
    const could = (from.plan?.choose ?? []).filter(one => !given.includes(one));
    return [...given, ...could].flatMap((benefit): Covered[] => {
      if (!benefit.covers) return [];
      const paid = subs.find(sub => sub !== from && sub.plan?.id === benefit.covers);
      if (could.includes(benefit)) return paid ? [{ benefit, from, state: 'could', paid, instead: pickedOf(from) }] : [];
      if (paid) return [{ benefit, from, state: 'twice', paid }];
      const last = byNewest(ledger.filter(row => row.amount > 0 && row.date <= today && dayOf(today) - dayOf(row.date) <= 400
        && planNamed(row.merchant?.trim() || row.name)?.id === benefit.covers))[0];
      return last ? [{ benefit, from, state: 'sorted', last }] : [];
    });
  });

/** Each yearly choice that comes as tickets, with the batches that still work, soonest to run out first. */
export const ticketsOf = (subs: readonly Subscription[], today: string) => subs.flatMap(sub => benefitsOf(sub).filter(one => one.count).map(benefit => {
  const batches = (sub.bill.plan?.tickets ?? []).filter(batch => batch.until >= today);
  return { sub, benefit, batches, left: batches.reduce((sum, batch) => sum + batch.left, 0) };
}));
