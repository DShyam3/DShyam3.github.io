/**
 * What well-known subscriptions include, so the page can say what each gives and where two cover the same thing.
 * The bank only sends a name and a price. Kept by hand, read on 2027-01-02: a plan not here still works, and the
 * owner can type what it gives. UK prices, used only to guess which of a store's plans a payment is.
 */
import { canonicalMerchantName } from './merchant';
import { billNameFrom, detectionKeys } from './recurring-detection';
import { subscriptionBrand } from './shared-name';
import type { RecurringBill } from './types';

/** What two subscriptions can both do. */
export type Kind = 'ai' | 'music' | 'phone';
export const KIND_LABEL: Record<Kind, string> = { ai: 'AI assistants', music: 'Music', phone: 'Phone' };

export interface Benefit {
  id: string;
  name: string;
  /** Uses a year, for tickets. */
  count?: number;
  /** The plan it does the job of. */
  covers?: string;
  kind?: Kind;
  to?: string;
}

export interface SubscriptionPlan {
  id: string;
  name: string;
  /** Tried on a name in small letters with no punctuation. */
  match: RegExp;
  kind?: Kind;
  gives?: readonly Benefit[];
  /** One of these a year, the owner's pick. */
  choose?: readonly Benefit[];
  sizeGb?: number;
  storage?: boolean;
  /** Phone backups can only go here. */
  backups?: boolean;
  /** Never sold by the month. */
  yearly?: boolean;
  /** Billed under a store's name: the store's brand, its prices in pence, and the storage each buys. */
  store?: { brand: string; prices: Readonly<Record<number, number | null>> };
}

/** Phone networks: people move between them, and one payment is enough to know one. Some banks add a new reference each month. */
const NETWORKS: readonly SubscriptionPlan[] = ([
  ['o2', 'O2', /^o2( d\d+| uk| mobile)?$/], ['ee', 'EE', /^ee( limited| ltd| mobile)?( \w*\d\w*)*$/], ['vodafone', 'Vodafone', /\bvodafone\b(?! (broadband|home))/],
  ['three', 'Three', /^(three( uk| mobile| co uk)?|h3g( uk)?)( \w*\d\w*)*$/], ['lebara', 'Lebara', /\blebara\b/], ['giffgaff', 'giffgaff', /\bgiffgaff\b/],
  ['voxi', 'VOXI', /\bvoxi\b/], ['smarty', 'SMARTY', /^smarty( mobile)?( \w*\d\w*)*$/], ['tesco-mobile', 'Tesco Mobile', /\btesco mobile\b/],
  ['id-mobile', 'iD Mobile', /\bid mobile\b/], ['lyca', 'Lyca Mobile', /\blyca ?mobile\b/],
] as const).map(([id, name, match]) => ({
  id, name, match, kind: 'phone', gives: id === 'o2' ? [{ id: 'priority', name: 'O2 Priority', to: 'https://www.o2.co.uk/priority' }] : undefined,
}));

export const SUBSCRIPTION_PLANS: readonly SubscriptionPlan[] = [
  {
    id: 'google-ai-pro', name: 'Google AI Pro', match: /\bgoogle ai pro\b/, storage: true, sizeGb: 5000,
    gives: [{ id: 'gemini', name: 'Gemini', kind: 'ai' }, { id: 'youtube-lite', name: 'YouTube Premium Lite', covers: 'youtube-premium' }],
  },
  { id: 'google-one', name: 'Google One', match: /\bgoogle one\b/, storage: true },
  {
    id: 'icloud', name: 'iCloud+', match: /\bicloud\b/, storage: true, backups: true,
    store: { brand: 'apple', prices: { 99: 50, 299: 200, 899: 2000, 2699: 6000, 5499: 12000 } },
  },
  { id: 'apple-music', name: 'Apple Music', match: /\bapple music\b/, kind: 'music', store: { brand: 'apple', prices: { 599: null, 1099: null, 1199: null, 1699: null } } },
  { id: 'spotify', name: 'Spotify', match: /\bspotify\b/, kind: 'music' },
  { id: 'youtube-premium', name: 'YouTube Premium', match: /\byoutube ?premium\b(?! lite)/, gives: [{ id: 'youtube-music', name: 'YouTube Music', kind: 'music' }] },
  { id: 'disney', name: 'Disney+', match: /\bdisney\b(?! (store|world|land|parks?|on ice)\b)/ },
  { id: 'chatgpt', name: 'ChatGPT', match: /\b(chatgpt|openai)\b/, kind: 'ai' },
  { id: 'claude', name: 'Claude', match: /\b(claude|anthropic)\b/, kind: 'ai' },
  { id: 'cursor', name: 'Cursor', match: /\bcursor\b/, kind: 'ai' },
  {
    id: 'club-lloyds', name: 'Club Lloyds', match: /\bclub lloyds\b/,
    choose: [
      { id: 'vue', name: 'Vue tickets', count: 6 },
      { id: 'odeon', name: 'Odeon tickets', count: 6 },
      { id: 'disney-ads', name: 'Disney+ with ads', covers: 'disney' },
      { id: 'dining', name: 'Coffee Club and Gourmet Society' },
      { id: 'magazine', name: 'A magazine' },
    ],
  },
  { id: 'netflix', name: 'Netflix', match: /\bnetflix\b/ },
  { id: 'amazon-prime', name: 'Amazon Prime', match: /\b(amazon|amzn) prime\b(?! video)/ },
  { id: 'audible', name: 'Audible', match: /\baudible\b/ },
  { id: 'car-tax', name: 'Car tax', match: /\bdvla (evl|vehicle)\b|\bvehicle tax\b/, yearly: true },
  { id: 'tv-licence', name: 'TV Licence', match: /\btv licen[cs](e|ing)\b/ },
  { id: 'domain', name: 'Website name', match: /\b(cloudflare|namecheap|godaddy)\b/, yearly: true },
  ...NETWORKS,
];

const byId = new Map(SUBSCRIPTION_PLANS.map(plan => [plan.id, plan]));
export const planById = (id: string | undefined): SubscriptionPlan | undefined => (id ? byId.get(id) : undefined);

const plain = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const named = new Map<string, SubscriptionPlan | undefined>();
/** Kept once read: a page asks this of every payment. */
export const planNamed = (name: string): SubscriptionPlan | undefined => {
  if (!named.has(name)) {
    const words = plain(name);
    named.set(name, SUBSCRIPTION_PLANS.find(plan => plan.match.test(words)));
  }
  return named.get(name);
};

/** The plan a store sells at this price, where its name is all the bank shows. */
export const planAtPrice = (bankName: string, pounds: number): SubscriptionPlan | undefined => {
  const pence = Math.round(pounds * 100);
  return SUBSCRIPTION_PLANS.find(plan => plan.store && pence in plan.store.prices && plan.store.brand === subscriptionBrand({ name: bankName }));
};

export const namesAtBank = (bill: Pick<RecurringBill, 'detectionKey'>): string[] => detectionKeys(bill.detectionKey).flatMap(key => {
  try { const [name] = JSON.parse(key) as unknown[]; return typeof name === 'string' ? [name] : []; } catch { return []; }
});

/** The plan the owner said a bill is, else the one its name, its bank names or its company gives away. */
export const planSaid = (bill: Pick<RecurringBill, 'name' | 'detectionKey' | 'plan'>): SubscriptionPlan | undefined => {
  if (bill.plan?.id) return planById(bill.plan.id);
  for (const name of [bill.name, ...namesAtBank(bill), bill.plan?.company ?? '']) { const plan = planNamed(name); if (plan) return plan; }
  return undefined;
};

/** The plan a bill is: the one said, else the one its price gives away. */
export const planOf = (bill: RecurringBill): SubscriptionPlan | undefined => {
  const said = planSaid(bill);
  if (said || bill.plan?.id) return said;
  const names = [bill.name, ...namesAtBank(bill)];
  // A store's prices are known by the month only.
  for (const name of bill.frequency === 'monthly' ? names : []) { const plan = planAtPrice(name, bill.amount); if (plan) return plan; }
  return undefined;
};

/** What to call it: the owner's name for it, unless that is only the bank's wording carried over. */
export const nameOf = (bill: RecurringBill, plan: SubscriptionPlan | undefined): string =>
  (namesAtBank(bill).includes(plain(bill.name)) ? plan?.name ?? billNameFrom(bill.name) : bill.name);

/** What only a bank adds to a name: a long reference, its short word for a subscription, a web address, a country. */
const BANK_WORDING = /\d{6,}|\bsubscr\b|\.com\b|\s(gb|us|ie)$/i;

/** A saved bill's name to show. Only the bank's own additions come off: Adobe Stock is not just Adobe. */
export const savedNameOf = (bill: RecurringBill): string => {
  if (!BANK_WORDING.test(bill.name) || !namesAtBank(bill).includes(plain(bill.name))) return bill.name;
  const plan = planNamed(bill.name);
  return plan && plan.id !== 'domain' ? plan.name : canonicalMerchantName(bill.name, {}) || bill.name;
};

/** How much a bill's storage holds: what the owner typed, else what the plan or its price says. */
export const storageSize = (bill: RecurringBill, plan: SubscriptionPlan | undefined): number | undefined =>
  bill.plan?.sizeGb ?? plan?.sizeGb ?? plan?.store?.prices[Math.round(bill.amount * 100)] ?? undefined;
