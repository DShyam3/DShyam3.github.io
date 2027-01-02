/**
 * Every subscription there has ever been: those paid now, those that ended, and what each has cost since the first
 * payment the bank knows of. Pure: rows in, figures out. Money is added in pence.
 */
import { brandOf } from './merchant-category';
import { paidSlugOf } from './merchant';
import { candidateMatchesBill, detectionKeys, isTransferLike, joinDetectionKeys, priceInKey, pricedCandidate, recurringPaymentKey, type RecurringCandidate } from './recurring-detection';
import { pricedAt } from './shared-name';
import { isLivingCost, type SubscriptionLifecycle } from './subscription-lifecycle';
import { KIND_LABEL, nameOf, namesAtBank, planAtPrice, planNamed, planOf, type Kind, type SubscriptionPlan } from './subscription-plans';
import { accountOf, byNewest, isNoSubscription, isToPerson, newestByAccount, payee, stillPaid, STORES, type Subscription, type SubscriptionRows } from './subscriptions';
import type { MockTransaction, RecurringBill } from './types';

export interface SubscriptionSpend {
  id: string;
  name: string;
  plan?: SubscriptionPlan;
  /** Newest first. */
  payments: MockTransaction[];
  first: string;
  last: string;
  /** £ since the first payment, less refunds and what people paid back. */
  spent: number;
  /** £ by the year it was paid. */
  years: Map<string, number>;
  current: boolean;
  /** The bill that was stopped by hand. */
  bill?: RecurringBill;
  /** A store charged it monthly, which a game's pass bought each month does too. Not counted until it is named. */
  unsure: boolean;
}

/** Of a brand that is no known plan, fewer repeats than this are as likely instalments or a habit. */
const ENOUGH: Partial<Record<RecurringBill['frequency'], number>> = { monthly: 4, quarterly: 4, annually: 3 };

/** A refund says who it is from. */
const sender = (row: MockTransaction): string => payee(row).replace(/^\(?refund(ed)?\)?[\s:-]+/i, '').replace(/^from\s+/i, '');
const bankName = (row: MockTransaction): string => (JSON.parse(recurringPaymentKey(sender(row))) as string[])[0]!;
/** Billed by a shop that bills for others, so its name does not say what for. */
export const isStore = (row: MockTransaction): boolean => STORES.has(brandOf(payee(row))?.slug ?? '');
const pence = (row: MockTransaction): number => Math.round(row.amount * 100);
const charged = (row: MockTransaction): number => Math.round((row.bankAmount ?? row.amount) * 100);

/** For saving or hiding it: every name and card it had at the bank, and each price where a store sells others. */
export const candidateOfPast = ({ payments }: Pick<SubscriptionSpend, 'payments'>): RecurringCandidate => {
  const store = isStore(payments[0]!);
  const key = (row: MockTransaction) => (store ? pricedCandidate([row]).key : recurringPaymentKey(payee(row), accountOf(row)));
  const oldest = [...payments].reverse();
  const { amount } = pricedCandidate([oldest[pricedAt(oldest.map(row => Math.round((row.chargedAmount ?? row.amount) * 100)))]!]);
  return { ...pricedCandidate(oldest), amount, key: joinDetectionKeys([...new Set(payments.map(key))]) };
};

/** What a saved one was paid. Under a store's bare name that is everything it bills for, so only the plan's own prices. */
const paidTo = (bill: RecurringBill, plan: SubscriptionPlan | undefined, rows: readonly MockTransaction[]): readonly MockTransaction[] =>
  (!plan?.store || detectionKeys(bill.detectionKey).some(key => priceInKey(key) !== undefined) ? rows
    : rows.filter(row => !isStore(row) || planNamed(payee(row)) === plan || charged(row) === Math.round(bill.amount * 100) || planAtPrice(payee(row), charged(row) / 100) === plan));

/** Every subscription ever paid, dearest first. `subs` are the ones paid now, `rhythms` what has repeated at the bank. */
export const everySubscription = ({ bills, paidByBill, ledger, today }: Pick<SubscriptionRows, 'bills' | 'paidByBill' | 'ledger' | 'today'>, subs: readonly Subscription[], rhythms: readonly SubscriptionLifecycle[]): SubscriptionSpend[] => {
  const groups = new Map<string, { name: string; plan?: SubscriptionPlan; current: boolean; bill?: RecurringBill; saved?: boolean; guessed?: boolean; yearly?: boolean; rows: MockTransaction[] }>();
  const taken = new Set<string>();
  // The ledger's own copy of a payment has the refunds linked to it taken off.
  const known = new Map(ledger.filter(row => row.amount > 0 && row.date <= today).map(row => [row.id, row]));
  const add = (id: string, one: { name: string; plan?: SubscriptionPlan; current: boolean; bill?: RecurringBill; saved?: boolean; guessed?: boolean; yearly?: boolean }, rows: readonly MockTransaction[]) => {
    const fresh = rows.flatMap(row => known.get(row.id) ?? []).filter(row => !taken.has(row.id));
    if (fresh.length === 0) return;
    for (const row of fresh) taken.add(row.id);
    const group = groups.get(id);
    if (group) group.rows.push(...fresh); else groups.set(id, { ...one, rows: fresh });
  };

  for (const sub of subs) add(sub.plan?.id ?? sub.id, { name: sub.name, plan: sub.plan, current: true, saved: !sub.found }, sub.found ? sub.payments : paidTo(sub.bill, sub.plan, sub.payments));
  const ended = new Map<string, RecurringBill>();
  for (const bill of bills.filter(one => one.status === 'inactive' && !one.paysAccountId)) {
    const plan = planOf(bill);
    const paid = paidTo(bill, plan, paidByBill.get(bill.id) ?? []);
    if (plan) ended.set(plan.id, bill);
    // One of two to the same plan: the other is still paid.
    const id = plan && !groups.get(plan.id)?.current ? plan.id : bill.id;
    if (plan || !isLivingCost(bill.category) || paid[0] && isStore(paid[0])) add(id, { name: nameOf(bill, plan), plan, current: false, bill, saved: true }, paid);
  }

  const out = bills.filter(bill => bill.status === 'dismissed' && bill.plan?.out);
  const outPlans = new Set(out.flatMap(bill => planOf(bill)?.id ?? []));
  const outNames = new Set(out.flatMap(namesAtBank));
  for (const row of known.values()) {
    const plan = planNamed(payee(row));
    if (plan && !isToPerson(payee(row)) && !isTransferLike(row) && (groups.has(plan.id) || !outPlans.has(plan.id))) add(plan.id, { name: plan.name, plan, current: false, bill: ended.get(plan.id) }, [row]);
  }

  // Any other brand that kept a rhythm: with anyone else it is as likely a friend. Another price at the same shop is
  // the same one, but for a store's.
  const shops = new Map([...groups].filter(([, group]) => !group.plan && !isStore(group.rows[0]!)).map(([id, group]) => [paidSlugOf(payee(group.rows[0]!)), id]));
  for (const one of rhythms) {
    const rows = one.paymentIds.flatMap(id => known.get(id) ?? []);
    const last = byNewest(rows)[0];
    if (!last || planNamed(payee(last)) || !brandOf(payee(last))) continue;
    // Not `one.slug`, which is the shop's page: a brand with one logo can sell two subscriptions.
    const slug = paidSlugOf(payee(last));
    const store = isStore(last);
    const plan = store && one.frequency === 'monthly' ? planAtPrice(payee(last), one.currentAmount) : undefined;
    // Paid all through another at the same plan, it is something else the store sells at that price.
    const at = plan && groups.get(plan.id)?.rows.map(row => row.date).sort();
    const beside = at !== undefined && rows.filter(row => !taken.has(row.id) && row.date > at[0]! && row.date < at[at.length - 1]!).length > 1;
    const home = !beside && plan?.id || (store ? `${slug} ${one.currentAmount}` : shops.get(slug) ?? slug);
    if (!plan && isNoSubscription(payee(last))) continue;
    if (!groups.has(home)) {
      if (!plan && (one.paymentCount < (ENOUGH[one.frequency] ?? Infinity))) continue;
      if (store ? out.some(bill => candidateMatchesBill(pricedCandidate([last]), bill)) : rows.some(row => outNames.has(bankName(row)))) continue;
    }
    // A store's name alone would be the same for each thing it bills for.
    add(home, { name: !beside && plan?.name || (store ? `${one.canonicalName}, £${one.currentAmount.toFixed(2)}` : one.canonicalName), plan: beside ? undefined : plan, current: false, guessed: true, yearly: one.frequency === 'annually' }, rows);
  }

  const credits = ledger.filter(row => row.amount < 0 && row.date <= today);
  const used = new Set<string>();
  const newest = newestByAccount(ledger);
  return [...groups].map(([id, { rows, yearly, saved, guessed, ...one }]): SubscriptionSpend => {
    const payments = byNewest(rows);
    const first = payments[payments.length - 1]!.date;
    const [names, prices, store] = [new Set(payments.map(bankName)), new Set(payments.map(charged)), isStore(payments[0]!)];
    const dearest = Math.max(...prices);
    // Money back that nobody linked: under the shop's own name, at its price where a store sells others, or saying what it was for.
    const back = credits.filter(row => !used.has(row.id) && row.date >= first && -pence(row) <= dearest
      && (one.plan && planNamed(sender(row)) === one.plan || names.has(bankName(row)) && (!store || prices.has(-pence(row)))));
    for (const row of back) used.add(row.id);
    const years = new Map<string, number>();
    for (const row of [...rows, ...back]) years.set(row.date.slice(0, 4), (years.get(row.date.slice(0, 4)) ?? 0) + pence(row));
    return {
      ...one, id, payments, unsure: store && !saved && (!one.plan || guessed === true), current: one.current || !one.bill && stillPaid(payments, yearly || one.plan?.yearly ? 'annually' : 'monthly', newest, today), first, last: payments[0]!.date,
      spent: [...years.values()].reduce((sum, part) => sum + part, 0) / 100,
      years: new Map([...years].map(([year, part]) => [year, part / 100])),
    };
  }).sort((a, b) => b.spent - a.spent || a.name.localeCompare(b.name));
};

/** Those no longer paid, latest to end first. */
export const pastOf = (every: readonly SubscriptionSpend[]): SubscriptionSpend[] =>
  every.filter(one => !one.current).sort((a, b) => b.last.localeCompare(a.last) || a.name.localeCompare(b.name));

const addUp = (amounts: readonly number[]): number => amounts.reduce((sum, amount) => sum + Math.round(amount * 100), 0) / 100;

export interface SpendLine { name: string; spent: number; share: number; of: SubscriptionSpend[] }

/** All that is sure: by year with none left out, and by what it was for, so one that took over from another is beside it. */
export const allTime = (found: readonly SubscriptionSpend[], today: string): { total: number; since?: string; years: { year: string; spent: number }[]; lines: SpendLine[] } => {
  const every = found.filter(one => !one.unsure);
  const total = addUp(every.map(one => one.spent));
  const since = every.map(one => one.first).sort()[0];
  const years = since ? Array.from({ length: Number(today.slice(0, 4)) - Number(since.slice(0, 4)) + 1 }, (_, i) => `${Number(since.slice(0, 4)) + i}`) : [];
  const jobs = new Map<string, SubscriptionSpend[]>();
  for (const one of every) jobs.set(one.plan?.kind ?? one.id, [...(jobs.get(one.plan?.kind ?? one.id) ?? []), one]);
  return {
    total, since,
    years: years.map(year => ({ year, spent: addUp(every.map(one => one.years.get(year) ?? 0)) })),
    lines: [...jobs].map(([id, of]) => {
      const spent = addUp(of.map(one => one.spent));
      return { name: of.length > 1 ? KIND_LABEL[id as Kind] : of[0]!.name, spent, share: total > 0 ? Math.round((spent / total) * 100) : 0, of };
    }).sort((a, b) => b.spent - a.spent || a.name.localeCompare(b.name)),
  };
};
