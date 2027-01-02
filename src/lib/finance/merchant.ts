/**
 * Merchant identity: turning what a bank calls a payee into something that can
 * be keyed and drawn. Pure. What picture a row wears is decided in
 * `payee-mark.ts`, on top of this.
 */

import { bankWording, cleanPayeeName } from '../../../supabase/functions/_shared/payee-name';
export { bankWording, cleanPayeeName };
import { MERCHANT_DIRECTORY, type MerchantDirectoryEntry } from './merchant-directory';

/**
 * Payment processors that prefix the merchant they collected for: PayPal,
 * Square, SumUp, Zettle and friends all bill as `PAYPAL *SPOTIFY`. The part
 * after the star is the merchant; the part before is plumbing.
 */
const PROCESSORS = ['paypal', 'pp', 'sq', 'sqc', 'sumup', 'zettle', 'iz', 'izettle', 'stripe', 'klarna', 'wpy', 'worldpay', 'tsys'];
const PROCESSOR_PREFIX = new RegExp(`^(${PROCESSORS.join('|')})\\s*\\*+\\s*`);
/** The payment processors above, as words: `PAYPAL PAYMENT X` names X, not PayPal. */
export const PROCESSOR_WORDS: ReadonlySet<string> = new Set(PROCESSORS);

/** Words that carry no identity, so they neither key nor initial a merchant. */
export const NOISE_WORDS: ReadonlySet<string> = new Set([
  'and', 'the', 'of', 'ltd', 'limited', 'plc', 'inc', 'llc', 'co', 'uk', 'gb',
]);

const PLAIN_LETTER: Record<string, string> = { ß: 'ss', ø: 'o', æ: 'ae', œ: 'oe', ł: 'l', đ: 'd' };

/** Lower case, accents off: `München` is `munchen`. Stripped as punctuation, the ü would leave `m nchen`. */
export const unaccented = (text: string): string =>
  text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[ßøæœłđ]/g, letter => PLAIN_LETTER[letter]!);

/**
 * A merchant string reduced to the part that identifies the brand.
 *
 * Store numbers, till references and payment-processor prefixes vary between
 * two visits to the same shop, so they cannot be part of the key: `TESCO
 * STORES 2891` and `Tesco Stores` have to land on the same key, or one shop
 * reads as many.
 */
export const normaliseMerchant = (raw: string): string => tidied(unaccented(raw), /[^a-z0-9]+/g);

/** `lower` without what varies between two visits, and with `gaps` closed to single spaces. */
const tidied = (lower: string, gaps: RegExp): string =>
  lower
    .trim()
    .replace(PROCESSOR_PREFIX, '')
    // A possessive belongs to the word before it. Left to the punctuation
    // strip below, "Sainsbury's" becomes two words and initials as "SS".
    .replace(/['’ʼ]s\b/g, 's')
    // A domain in the description ("help.uber.com", "APPLE.COM/BILL") is a
    // reference. Keep its first label and drop the suffix, rather than dropping
    // the lot -- for a merchant that *is* a domain, Booking.com say, the
    // suffix is the only part that carries nothing.
    .replace(/([\p{L}\p{N}-]+)\.(com|co\.uk|net|org|io|shop)\b/gu, ' $1 ')
    .replace(gaps, ' ')
    // `WWW.HOSTELWORLD.COM` leaves `www` in front of the brand, where it would
    // be the word the directory matches first.
    .replace(/^\s*www\s+/, '')
    // Any run of digits is a store, till or reference number. No UK high
    // street brand is identified by one, and leaving them in would give every
    // branch of the same shop its own key.
    .replace(/\b\d+\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** The normalised name as a storage-safe key: `tesco-stores`. */
export const merchantSlug = (raw: string): string =>
  normaliseMerchant(raw).replace(/ /g, '-');

/** Significant words of a merchant name, noise dropped. */
const significantWords = (raw: string): string[] => {
  const words = normaliseMerchant(raw).split(' ').filter(Boolean);
  const kept = words.filter(w => !NOISE_WORDS.has(w));
  // A name that is *entirely* noise ("The Co Ltd") still has to show
  // something, so fall back to what was actually there.
  return kept.length > 0 ? kept : words;
};

/**
 * One or two letters for the monogram.
 *
 * Two words give two letters, the way a person's initials work. One word gives
 * one: `TE` for Tesco reads as an abbreviation nobody uses, where `T` reads as
 * a mark.
 */
export const merchantInitials = (raw: string): string => {
  const words = significantWords(raw);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0][0].toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
};

/**
 * The directory entry for a slug, matching on leading whole words.
 *
 * Exact matching was not enough once descriptions replaced merchant names. A
 * real Lloyds row reads `LIDL GB WOOLSTON LIDL GB WOOLS GB`, which normalises
 * to `lidl-gb-woolston-lidl-gb-wools-gb` and equals no alias anybody would
 * think to write down. The brand is at the front, as it nearly always is --
 * what follows is the branch, the town and the country.
 *
 * So the longest leading run of whole words wins: `lidl-gb` matches, `lidl`
 * would too, and the branch noise after it is ignored. Whole words only,
 * because a raw prefix would read `bps-garage` as BP.
 */
const directoryEntryFor = (slug: string, directory: Record<string, MerchantDirectoryEntry>): MerchantDirectoryEntry | undefined => {
  const exact = directory[slug];
  if (exact) return exact;

  const words = slug.split('-').filter(Boolean);
  // Longest first: `lidl-gb` should win over `lidl` where both are listed.
  for (let take = words.length - 1; take > 0; take--) {
    const entry = directory[words.slice(0, take).join('-')];
    if (entry) return entry;
  }
  return undefined;
};

/** Everything a row needs to draw a merchant, whichever layer supplies it. */
export interface MerchantVisual {
  /**
   * Canonical, storage-safe key. Every alias of a brand resolves to the same
   * one, so the bundled mark and the cached logo agree.
   */
  slug: string;
  /** Brand-cased name where known, else the string the bank gave. */
  label: string;
  initials: string;
  /** True when the directory recognised the merchant, rather than guessing. */
  known: boolean;
}

/**
 * Brands that are also ordinary surnames. A bank prints a person as "COSTA J",
 * and none of these shops prints lone initials after its name, so that form is
 * the person. Other brands stay shops: nobody is called Waitrose.
 */
const SURNAME_THEN_INITIALS = /^(?:costa|chase|bolt)(?:\s+[a-z]){1,3}(?:\s|$)/i;

/**
 * Resolve a merchant string down to what the UI draws.
 *
 * The directory supplies a canonical slug and the brand's own spelling; when
 * it has nothing, the monogram fields still stand on their own. Nothing here
 * touches the network -- the cached-logo layer is looked up separately,
 * because it is the only part that can be absent at first paint.
 */
export const resolveMerchant = (raw: string, directory = MERCHANT_DIRECTORY): MerchantVisual => {
  const alias = merchantSlug(raw);
  const entry = SURNAME_THEN_INITIALS.test(raw.trim()) ? undefined : directoryEntryFor(alias, directory);
  const slug = entry?.slug ?? alias;
  return {
    slug,
    label: entry?.label ?? raw.trim(),
    initials: entry ? merchantInitials(entry.label) : merchantInitials(raw),
    known: entry !== undefined,
  };
};

/** UK postcode pattern at the end of a card statement description (e.g. "SW1A 1AA"). */
const UK_POSTCODE_TAIL = /\s+[a-z]{1,2}\d[a-z\d]?\s*\d[a-z]{2}\s*$/i;

/** A bank's text to read: codes off, and `PAYPAL_*SHOP` as the `PAYPAL *SHOP` it also prints. */
export const readableName = (raw: string): string => cleanPayeeName(raw.trim()).replace(/^([a-z]+)_\*/i, '$1 *');

/** What was paid, by name: the directory's brand, or the clean name. Narrower than a list of shops, where one logo is one shop. */
export const paidSlugOf = (raw: string): string => resolveMerchant(cleanPayeeName(raw)).slug;

const titleCaseWord = (word: string): string =>
  word.length === 0 ? '' : word[0]!.toUpperCase() + word.slice(1);

/**
 * Clean, human-readable merchant name for display, ML features, and dossiers.
 * Uses the curated directory label when known; otherwise strips processor
 * prefixes, domains, store numbers, and trailing UK postcodes, then Title Cases.
 */
export const canonicalMerchantName = (raw: string, directory = MERCHANT_DIRECTORY): string => {
  const trimmed = readableName(raw);
  if (!trimmed) return '';
  const resolved = resolveMerchant(trimmed, directory);
  if (resolved.known) return resolved.label;
  // Accents stay: this one is read, not matched.
  const cleaned = tidied(trimmed.replace(UK_POSTCODE_TAIL, '').toLowerCase().normalize('NFC'), /[^\p{L}\p{N}]+/gu);
  if (!cleaned) return trimmed;
  return cleaned.split(' ').map(titleCaseWord).join(' ');
};
