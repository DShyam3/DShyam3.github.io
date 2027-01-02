/**
 * What picture stands beside a bank row. Pure.
 *
 * A brand wears its logo. Money that went to no shop -- moved between the
 * owner's own accounts, interest, a card paid off -- wears the logo of the bank
 * it involves, and a plain sign when no bank is known. Everyone else gets quiet
 * initials.
 */

import { cleanPayeeName } from '../../../supabase/functions/_shared/payee-name';
import { merchantInitials, normaliseMerchant, type MerchantVisual } from './merchant';
import { brandOf, merchantPatternFor, wordsAfterBankWording } from './merchant-category';
import { PICTURE_DIRECTORY } from './merchant-directory';
import type { ConfirmedTransferLink } from './transfer-detection';

export type PayeeMark =
  | { kind: 'brand'; slug: string; label: string; initials: string }
  | { kind: 'transfer' | 'savings' | 'interest' | 'cash' | 'card' }
  | { kind: 'initials'; label: string; initials: string };

const REFUND = /^\(?refund\)?[\s:-]*/i;
/** Bank wording in front of a name: `To Jane Doe` is JD, not TJ. */
const DIRECTION = /^(?:payment\s+)?(?:from|to)\s+/i;

// On normalised text, in order: `From Savings` is savings before it is a transfer.
const MONEY: readonly (readonly [RegExp, 'transfer' | 'savings' | 'interest' | 'cash' | 'card'])[] = [
  [/^(?:interest|gross interest)\b/, 'interest'],
  [/^cash\b/, 'cash'],
  [/^(?:payment received|direct debit payment|payment by direct debit)\b/, 'card'],
  [/^round up\b/, 'savings'],
  [/^(?:to|from) (?:(?:chase )?saver|savings|round up|rewards|boosted account)\b/, 'savings'],
  [/^(?:to|from) (?:\S+ )?account\b/, 'transfer'],
  [/^(?:to|from) credit card\b/, 'card'],
  [/^internet transfer\b/, 'transfer'],
];

/**
 * A bank's own mark. The normaliser drops digits, so the issuer `Trading 212`
 * arrives as `trading`. Mapped here, for banks only: as a directory alias it
 * would put the broker's mark on every merchant starting with "Trading".
 */
export const bankMark = (issuer: string): PayeeMark =>
  payeeMark(/^trading 212\b/i.test(issuer.trim()) ? 'trading212' : issuer);

export const payeeMark = (raw: string, ownMoney = false): PayeeMark => {
  const text = cleanPayeeName(raw.trim().replace(REFUND, ''));
  const brand: MerchantVisual | null = brandOf(text, PICTURE_DIRECTORY);
  if (brand) return { kind: 'brand', slug: brand.slug, label: brand.label, initials: brand.initials };
  const words = normaliseMerchant(text);
  const money = MONEY.find(([pattern]) => pattern.test(words));
  if (money) return { kind: money[1] };
  if (ownMoney) return { kind: 'transfer' };
  const name = text.replace(DIRECTION, '');
  return { kind: 'initials', label: name, initials: merchantInitials(name) };
};

/** Two words ending in one of these name nobody yet: `University of`, `Caffe di`. */
const JOINING = /^(?:st|saint) | (?:of|di|de|du|da|la|le|the|and|in|at|on|for|n)$/;

/**
 * The logo index key for a mark: a brand's own slug, or `shop:` and the two
 * words a category rule would use, three where two are not yet a name. The
 * prefix keeps the pub Three Greyhounds away from the phone network's logo.
 * Empty when the text names nobody clearly.
 */
export const logoKey = (mark: PayeeMark): string => {
  if (mark.kind === 'brand') return mark.slug;
  if (mark.kind !== 'initials' || /^(?:sent from|sent to|bill payment)\b/i.test(mark.label)) return '';
  const two = merchantPatternFor(mark.label);
  const words = wordsAfterBankWording(mark.label);
  const shop = JOINING.test(two) ? [two, words[words.indexOf(two.split(' ')[1]!) + 1]].filter(Boolean).join(' ') : two;
  return shop && `shop:${shop.replace(/ /g, '-')}`;
};

interface BankRow { id: string; name: string; merchant?: string; accountId?: string; bankAccountId?: string }

/**
 * The bank a money row involves: the account at the other end when the move is
 * paired, else one of the owner's banks the row names (`Sent from Revolut`),
 * else the bank whose statement the row is on.
 */
export const paymentBanks = (
  transactions: readonly BankRow[],
  accounts: readonly { id: string; name: string; issuer?: string }[],
  pairs: readonly ConfirmedTransferLink[],
): ((tx: BankRow) => string | undefined) => {
  // Only a bank with a logo: an account with no issuer is called `Savings` or `Everyday`, which is no bank.
  const issuers = new Map(accounts
    .map(account => [account.id, account.issuer?.trim() || account.name] as const)
    .filter(([, issuer]) => bankMark(issuer).kind === 'brand'));
  const accountOf = new Map(transactions.map(tx => [tx.id, tx.bankAccountId || tx.accountId || '']));
  const otherEnd = new Map(pairs.flatMap(pair => [
    [pair.outflowTransactionId, pair.inflowTransactionId],
    [pair.inflowTransactionId, pair.outflowTransactionId],
  ] as const));
  // One word names a bank in a reference: `lloyds`, `santander`, `trading`.
  const named = [...new Set(issuers.values())].map(issuer => [normaliseMerchant(issuer).split(' ')[0]!, issuer] as const).filter(([word]) => word.length > 3);
  return tx => {
    const paired = issuers.get(accountOf.get(otherEnd.get(tx.id) ?? '') ?? '');
    if (paired) return paired;
    const words = new Set(normaliseMerchant(tx.merchant || tx.name).split(' '));
    return named.find(([word]) => words.has(word))?.[1] ?? issuers.get(tx.bankAccountId || tx.accountId || '');
  };
};
