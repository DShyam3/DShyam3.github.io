/**
 * A bank's wording without the codes it prints around the name: order and
 * payment references, phone and card numbers, a branch run into the brand.
 *
 * Saved as a payment's `name`; its `merchant` keeps the bank's own text, which
 * saved bills and rules are matched on. Pure, and used by the site and the
 * functions alike. The same patterns in SQL cleaned the rows saved before this.
 */

/** Each match becomes its second half. In order: a later one may rely on an earlier one. */
const CODES: readonly (readonly [RegExp, string])[] = [
  // An old card statement's own prefix: INT'L 0012345678
  [/^INT'L\s+[0-9]{6,}\s+/gi, ''],
  // A masked card, often run into a time: @13:43123456XXXXXX1234
  [/[a-z]{0,2}[0-9]{4,6}[x*]{4,}[0-9]{4,5}/gi, ' '],
  // A phone number in groups: 0800 123 4567. Not Trading 212 1234567.
  [/(^|[\s,])(\+[0-9]{1,3}[ -]?|0)[0-9]{2,4}[ -][0-9]{3}[ -]?[0-9]{3,4}(?=$|[\s,])/gi, '$1'],
  // A reference in muddled capitals: 123xYzAbCd. Not 360Example.
  [/[\s,]+[0-9]{3,}(?!([A-Z]+|[A-Z]?[a-z]+)($|[\s,]))[A-Za-z]{4,}(?=$|[\s,])/g, ' '],
  // A number run in front of a word: 123456789ACME, 123456EXAMPLE ST
  [/(^|[\s,])[0-9]{6,}-?(?=[a-z]{4,}($|[\s,]))/gi, '$1'],
  // A phone number run on behind: SHOP01234567890
  [/([a-z]{2,})[0-9]{10,}(?=$|[\s,])/gi, '$1'],
  // A branch run into the brand: SUBWAY12345-0, PAYPAL *SHOPNAME12345
  [/(^|\*\s*)([a-z]{4,})[0-9]{4,}(-[0-9]+)?(?=$|[\s,])/gi, '$1$2'],
  // A long number: 0001234567, AB-12345678, 123456-12345678
  [/[\s,*/-]+([a-z]{1,3}-)?\+?[0-9]{6,}([-_][a-z0-9]+)*(?=$|[\s,])/gi, ' '],
  // Letters and digits mixed, seven or more, three or more of them digits. Not a word and a short number
  // (Trading212UK, 360Example), nor a date (JAN2026, 18JUN23).
  [/(^|[\s,*/-]+)(?=[a-z]*[0-9][a-z]*[0-9][a-z]*[0-9])(?![a-z]{4,}[0-9]{1,3}[a-z]{0,3}($|[\s,]))(?![0-9]{1,5}[a-z]{4,}($|[\s,]))(?![0-9]{0,2}(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[0-9]{2,4}($|[\s,]))(?=[0-9]*[a-z])[a-z0-9]{7,}(?=$|[\s,])/gi, ' '],
];

/** What a removed code leaves hanging: `O2 -`, `Shop , , Town`. */
const GAPS: typeof CODES = [
  [/(\s*,)+/g, ','],
  [/\s+/g, ' '],
  [/^[\s,/-]+|[\s,*/-]+$/g, ''],
];

/** The owner's own account, `123456 12345678 INTERNET TRANSFER`: the number is what it names. */
const OWN_ACCOUNT = /^[0-9]{6} [0-9]{8}($|\s)/;

/** What names nobody by itself: `TO 12345678` stays whole. */
const NO_NAME = /^((to|from|card|cash|internet|payment|transfer|ref|dd|so|fpo|bgc|gb|uk)( |$))+$/i;

/** The name without its codes, or exactly what the bank sent when that would leave no name. */
export const cleanPayeeName = (raw: string): string => {
  if (OWN_ACCOUNT.test(raw)) return raw;
  const without = (text: string, patterns: typeof CODES) => patterns.reduce((left, [code, kept]) => left.replace(code, kept), text);
  const uncoded = without(raw, CODES);
  if (uncoded === raw) return raw;
  const cleaned = without(uncoded, GAPS);
  return cleaned.length > 1 && /\p{L}/u.test(cleaned) && !NO_NAME.test(cleaned) ? cleaned : raw;
};

/**
 * The bank's own wording of a payment, for a rule that reads it: who was paid,
 * the owner's own money, cashback. A name the owner or a rule gave it wins.
 */
export const bankWording = (tx: { name: string; merchant?: string | null }): string =>
  tx.merchant && tx.name !== tx.merchant && tx.name === cleanPayeeName(tx.merchant) ? tx.merchant : tx.name;
