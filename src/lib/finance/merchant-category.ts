/**
 * Categories for known brands, and the read-time pass that shows them.
 *
 * The names are the default budget's groups, so a row filed here lands in a
 * budget line with no mapping step between. Public brands only: a person, an
 * employer or a one-off shop is the owner's to file with a rule, which is
 * stored per profile and never in this list.
 *
 * Nothing here is saved. `applyReadTimeCategories` keeps the stored category
 * in `storedCategory`, and `transactionRow` writes that back unless a person
 * edited the category, so a better list later re-files old rows too.
 */

import { applyCategoryRules, type CategoryRule } from './category-rules';
import { canonicalMerchantName, merchantSlug, normaliseMerchant, readableName, resolveMerchant, type MerchantVisual } from './merchant';
import { LOGO_DIRECTORY, MERCHANT_DIRECTORY, PICTURE_DIRECTORY } from './merchant-directory';
import { isUncategorisedTransaction, UNCATEGORISED } from './review';
import type { MockTransaction } from './types';

export type DirectoryCategory =
  | 'Food & Drink'
  | 'Shopping'
  | 'Transportation'
  | 'Travel'
  | 'Entertainment'
  | 'Subscriptions'
  | 'Home'
  | 'Self Care'
  | 'Other';

const of = (category: DirectoryCategory, slugs: string): Record<string, DirectoryCategory> => Object.fromEntries(slugs.split(' ').map(slug => [slug, category]));

/** By canonical slug (`merchant-directory.ts`). Banks, brokers and employers are left out on purpose. */
const BRAND_CATEGORY: Record<string, DirectoryCategory> = {
  tesco: 'Food & Drink', sainsburys: 'Food & Drink', asda: 'Food & Drink', morrisons: 'Food & Drink',
  aldi: 'Food & Drink', lidl: 'Food & Drink', waitrose: 'Food & Drink', 'co-op': 'Food & Drink',
  'marks-and-spencer': 'Food & Drink', iceland: 'Food & Drink', costco: 'Food & Drink',
  londis: 'Food & Drink', budgens: 'Food & Drink',
  deliveroo: 'Food & Drink', 'just-eat': 'Food & Drink', 'uber-eats': 'Food & Drink',
  mcdonalds: 'Food & Drink', greggs: 'Food & Drink', 'pret-a-manger': 'Food & Drink',
  costa: 'Food & Drink', starbucks: 'Food & Drink', nandos: 'Food & Drink', wagamama: 'Food & Drink',
  subway: 'Food & Drink', kfc: 'Food & Drink', 'burger-king': 'Food & Drink', dominos: 'Food & Drink',
  'papa-johns': 'Food & Drink',
  wetherspoon: 'Food & Drink', popworld: 'Food & Drink', 'revolution-bars': 'Food & Drink',
  // Brands the directory lists for their logo alone: places to eat, food shops, then getting about.
  ...of('Food & Drink', 'all-bar-one ask-italian autogrill be-at-one beefeater bella-italia big-easy black-sheep-coffee blank-street blues-kitchen caffe-nero chipotle chopstix dishoom dunkin five-guys franco-manca frankie-and-bennys gails gdk greene-king harvester honest-burgers itsu joe-and-the-juice knoops krispy-kreme las-iguanas leon mitchells-and-butlers o-neills pizza-express pizza-hut popeyes prezzo shake-shack simmons-bars slug-and-lettuce tgi-fridays tim-hortons toby-carvery too-good-to-go tortilla turtle-bay walkabout wasabi wendys wingstop yo-sushi zizzi'),
  ...of('Food & Drink', 'albert-heijn carrefour farmfoods ica mercadona nisa ocado one-stop premier-stores rewe spar whole-foods-market'),
  ...of('Transportation', 'apcoa applegreen arriva avanti-west-coast dott first-bus flixbus forest greater-anglia hozah justpark lime lothian-buses megabus national-express ncp parkingeye paybyphone plymouth-citybus reading-buses scotrail south-western-railway southeastern stagecoach texaco thameslink trainpal trentbarton'),

  amazon: 'Shopping', ebay: 'Shopping', argos: 'Shopping', 'john-lewis': 'Shopping', ikea: 'Shopping',
  screwfix: 'Shopping', 'b-q': 'Shopping', currys: 'Shopping', zara: 'Shopping', 'h-m': 'Shopping',
  uniqlo: 'Shopping', 'b-m': 'Shopping', 'home-bargains': 'Shopping', wilko: 'Shopping',
  primark: 'Shopping', 'tk-maxx': 'Shopping', 'sports-direct': 'Shopping',
  whsmith: 'Shopping',
  'charles-tyrwhitt': 'Shopping',

  uber: 'Transportation', bolt: 'Transportation', tfl: 'Transportation', trainline: 'Transportation',
  'national-rail': 'Transportation', lner: 'Transportation', gwr: 'Transportation',
  shell: 'Transportation', bp: 'Transportation', esso: 'Transportation',

  ryanair: 'Travel', easyjet: 'Travel', 'british-airways': 'Travel', hostelworld: 'Travel',
  'holiday-extras': 'Travel',

  steam: 'Entertainment', playstation: 'Entertainment', nintendo: 'Entertainment',
  cineworld: 'Entertainment', vue: 'Entertainment',

  netflix: 'Subscriptions', spotify: 'Subscriptions', 'disney-plus': 'Subscriptions',
  youtube: 'Subscriptions', audible: 'Subscriptions', apple: 'Subscriptions',

  vodafone: 'Home', ee: 'Home', o2: 'Home', three: 'Home', bt: 'Home', sky: 'Home',
  'virgin-media': 'Home', 'octopus-energy': 'Home', 'british-gas': 'Home', 'thames-water': 'Home',
  'tv-licensing': 'Home',

  puregym: 'Self Care', thegym: 'Self Care', boots: 'Self Care', nhs: 'Self Care',

  'royal-mail': 'Other',
};

// Matched on the bank's own spelling (`merchantSlug`), before the brand list:
// the directory folds a forecourt onto its supermarket and the Apple Store
// onto Apple's bills. Brands the directory lists for their logo alone sit
// here too.
const BY_BANK_SPELLING: readonly (readonly [string, DirectoryCategory])[] = [
  ['sainsburys-petrol', 'Transportation'],
  ['tesco-petrol', 'Transportation'],
  ['asda-petrol', 'Transportation'],
  ['morrisons-petrol', 'Transportation'],
  ['costco-pfs', 'Transportation'],
  ['apple-store', 'Shopping'],
  ['apple-itunes', 'Subscriptions'],
  ['steam-purchase', 'Entertainment'],
  ['vue-entertainment', 'Entertainment'],
  ['club-lloyds', 'Other'],
  ['taco-bell', 'Food & Drink'],
  ['specsavers', 'Self Care'],
  ['denplan', 'Self Care'],
  ['everyone-active', 'Self Care'],
  ['ringgo', 'Transportation'],
  // A London Underground ticket machine (`LUL TICKET MACHINE`).
  ['lul', 'Transportation'],
  ['openai', 'Subscriptions'],
  ['world-duty-free', 'Shopping'],
  ['fixr', 'Entertainment'],
];

// A brand's bank, phone network or venue is not its shop: `TESCO BANK` is a
// card repayment, `O2 ACADEMY` a gig, and cash from a supermarket's machine
// was not spent there.
const OTHER_BUSINESS = new Set([
  'bank', 'mobile', 'money', 'betting', 'bet', 'insurance', 'finance', 'loans', 'academy', 'arena',
  'cash', 'atm', 'withdrawal',
]);

/** True for a brand's bank, network, insurer or venue, which its shop's rows say nothing about. */
export const namesOtherBusiness = (raw: string): boolean =>
  merchantSlug(raw).split('-').some(word => OTHER_BUSINESS.has(word));

// Brands named by an everyday word, filed only when nothing else follows the
// name: `THREE HORSESHOES` is a pub, `APPLE TREE CAFE` a café.
const EVERYDAY_WORD_BRANDS = new Set([
  'three', 'sky', 'apple', 'bolt', 'o2', 'steam', 'vue',
  // Logo only: also a wood, a fruit, an arena, a first name or a surname.
  'forest', 'lime', 'leon', 'wise', 'lush', 'habitat', 'hilton', 'clarks', 'emirates',
  'nisa', 'aviva', 'chanel', 'ovo', 'ica', 'gails', 'levis', 'starling-bank',
  'eleven', 'leonidas', 'wildwood', 'globus', 'timpson', 'nordstrom', 'illy', 'kokoro', 'hotter', 'padella',
]);
const REFERENCE_WORDS = new Set(['uk', 'gb', 'ltd', 'limited', 'plc', 'com', 'co', 'www']);

/** The brand alone, a spelling the directory knows (`bolt-eu`), or the brand and a reference (`O2 - D2321`). */
const isPlainSpelling = (alias: string, directory = LOGO_DIRECTORY): boolean => {
  const words = alias.split('-');
  for (let take = words.length; take > 1; take--) {
    if (directory[words.slice(0, take).join('-')]) return true;
  }
  return words.slice(1).every(word => REFERENCE_WORDS.has(word) || /\d/.test(word));
};

// Bank text repeats heavily; the answer for a spelling never changes.
const categoryBySpelling = new Map<string, DirectoryCategory | null>();

/** The budget group a known brand files under, or null when the payee is not a known brand. */
export const merchantCategoryFor = (raw: string): DirectoryCategory | null => {
  let category = categoryBySpelling.get(raw);
  if (category === undefined) {
    category = categoryFromSpelling(raw);
    categoryBySpelling.set(raw, category);
  }
  return category;
};

const categoryFromSpelling = (raw: string): DirectoryCategory | null => {
  const alias = merchantSlug(raw);
  if (!alias) return null;
  for (const [prefix, category] of BY_BANK_SPELLING) {
    if (alias === prefix || alias.startsWith(`${prefix}-`)) return category;
  }
  if (namesOtherBusiness(raw)) return null;
  const merchant = resolveMerchant(raw);
  if (merchant.known && EVERYDAY_WORD_BRANDS.has(merchant.slug) && !isPlainSpelling(alias)) return null;
  return BRAND_CATEGORY[merchant.known ? merchant.slug : brandOf(raw)?.slug ?? ''] ?? null;
};

/**
 * The brand a row belongs to, or null when it only shares the brand's word:
 * `THREE GREYHOUNDS` is a pub, not the phone network, and must not wear its logo.
 */
export const brandOf = (raw: string, directory = LOGO_DIRECTORY): MerchantVisual | null => {
  const merchant = resolveMerchant(raw, directory);
  if (!merchant.known) return null;
  if (!EVERYDAY_WORD_BRANDS.has(merchant.slug)) return merchant;
  const alias = merchantSlug(raw);
  const own = isPlainSpelling(alias, directory)
    || BY_BANK_SPELLING.some(([prefix]) => alias === prefix || alias.startsWith(`${prefix}-`))
    // `APPLE.COM/UK LONDON`: the web address names the brand, whatever town follows.
    || [...raw.toLowerCase().matchAll(/([a-z0-9]+)\.(?:com|co\.uk|eu)/g)].some(([, site]) => directory[site!]?.slug === merchant.slug);
  return own ? merchant : null;
};

/** The country a card statement ends with. Not US or IT, which also end names. */
const COUNTRY_TAIL = / (?:GB|IE|FR|DE|CH|SE|ES|NL|BE|PT|DK|MT)$/;

const shopBySpelling = new Map<string, { slug: string; label: string }>();

/**
 * The shop a payment counts under in a list of shops: one per logo, so what
 * wears the same mark is one row, and codes off first, or every order would be
 * a shop of its own. Subscriptions and saved bills group by the bank's own text
 * instead: one brand can sell several.
 */
const shopOf = (raw: string): { slug: string; label: string } => {
  let shop = shopBySpelling.get(raw);
  if (!shop) {
    const name = readableName(raw);
    const brand = brandOf(name, PICTURE_DIRECTORY);
    const place = name.replace(COUNTRY_TAIL, '');
    // No brand to fall back on: the pub Three Horseshoes is not the phone network.
    shop = brand ?? { slug: merchantSlug(place), label: canonicalMerchantName(place, {}) };
    shopBySpelling.set(raw, shop);
  }
  return shop;
};
export const shopSlugOf = (raw: string): string => shopOf(raw).slug;
export const shopLabelOf = (raw: string): string => shopOf(raw).label;

/**
 * The categories transactions are shown with: rules first, then the brand
 * list for rows still without a category, then one name for what is left, so
 * a bucket such as `Wants` never heads a spending list beside `Uncategorised`.
 * A blank stays blank: payday detection reads it as "not known". A row whose
 * shown category differs from the stored one carries the stored one in
 * `storedCategory`.
 */
export function applyReadTimeCategories<T extends MockTransaction>(
  transactions: readonly T[],
  rules: CategoryRule[],
): T[] {
  const ruled = applyCategoryRules([...transactions], rules);
  return ruled.map((tx, i) => {
    const stored = transactions[i]!;
    const category = !tx.userModified && isUncategorisedTransaction(tx)
      ? merchantCategoryFor(tx.merchant || tx.name) ?? (tx.category.trim() && UNCATEGORISED)
      : tx.category;
    // An untouched row stays the same object: saves and the stale-list check
    // recognise a row read from the database by identity.
    if (category === stored.category) return tx.name === stored.name ? stored : { ...tx, category };
    return { ...tx, category, storedCategory: stored.storedCategory ?? stored.category };
  });
}

export interface UnfiledMerchant {
  /** The words every row in the group starts with; saved as the rule's pattern. */
  pattern: string;
  label: string;
  direction: 'spend' | 'income';
  count: number;
  /** Absolute pounds across the group. */
  total: number;
  /** The newest payment's day. */
  latest: string;
  /** One bank description from the group, so a terse pattern can be recognised. */
  example: string;
}

// Bank wording and articles, dropped from the front before the pattern is
// taken: `CARD PAYMENT TO XYZ` is XYZ, `THE WHITE HART` is not `the white`.
const LEADING_WORDS = new Set([
  'the', 'to', 'from', 'card', 'payment', 'payments', 'fpo', 'fpi', 'bgc', 'dd', 'so',
  'direct', 'debit', 'internet', 'transfer', 'faster', 'received', 'thank', 'you',
]);

/** A row's words after the bank's own wording in front (`CARD PAYMENT TO`, `FPO`). */
export const wordsAfterBankWording = (raw: string): string[] => {
  const words = normaliseMerchant(raw).split(' ').filter(Boolean);
  const start = words.findIndex(word => !LEADING_WORDS.has(word));
  return start < 0 ? [] : words.slice(start);
};

// An order or terminal reference (`AMAZON.CO.UK*AB1CD2`, `SUBWAY33931`) would
// give every order its own merchant; one digit is a name (`O2`).
const isReference = (word: string): boolean => (word.match(/\d/g)?.length ?? 0) >= 2;

/** The words a merchant rule is saved with: the first two after bank wording and references, or '' when too short to be safe. */
export const merchantPatternFor = (raw: string): string => {
  const words = wordsAfterBankWording(raw);
  const start = words.findIndex(word => !isReference(word));
  if (start < 0) return '';
  const [first, second] = words.slice(start, start + 2);
  const pattern = second && !isReference(second) ? `${first} ${second}` : first!;
  return pattern.length < 4 ? '' : pattern;
};

/**
 * Rows with no category, grouped by `merchantPatternFor`, largest first.
 * Transfers are left out: they are answered by the transfer links, not by a
 * category. A row with no safe pattern (`GB`, `U P`, `PAYMENT RECEIVED`) is
 * left for filing one at a time.
 */
export function unfiledMerchants(
  transactions: readonly MockTransaction[],
  transferIds: ReadonlySet<string>,
): UnfiledMerchant[] {
  const groups = new Map<string, UnfiledMerchant>();
  for (const tx of transactions) {
    if (transferIds.has(tx.id) || !isUncategorisedTransaction(tx) || tx.amount === 0) continue;
    const raw = tx.merchant || tx.name;
    const pattern = merchantPatternFor(raw);
    if (!pattern) continue;
    const direction = tx.amount > 0 ? 'spend' : 'income';
    const key = `${direction}:${pattern}`;
    // Summed in pence, so a few thousand rows add up to the penny.
    const pence = Math.round(Math.abs(tx.amount) * 100);
    const group = groups.get(key);
    if (group) {
      group.count += 1;
      group.total += pence;
      if (tx.date > group.latest) group.latest = tx.date;
    } else {
      groups.set(key, {
        pattern,
        label: canonicalMerchantName(pattern),
        direction,
        count: 1,
        total: pence,
        latest: tx.date,
        example: raw.trim(),
      });
    }
  }
  return [...groups.values()]
    .map(group => ({ ...group, total: group.total / 100 }))
    .sort((a, b) => b.total - a.total || a.pattern.localeCompare(b.pattern));
}
