/** What a dropped file is, and the best first guesses for a payment typed in one line. No React. */
import { parseInvestmentCsv, type InvestmentImportProvider } from '@/lib/finance/investment-import';
import { resolveMerchant } from '@/lib/finance/merchant';
import { isUncategorisedTransaction } from '@/lib/finance/review';
import { detectStatementFormat, parseStatement } from '@/lib/finance/statement-import';
import type { BankAccount, MockTransaction } from '../../finance-types';

export type FileKind = { what: 'payslip' } | { what: 'statement' } | { what: 'investment'; provider: InvestmentImportProvider };

/** A document is a payslip, and a table is a broker's only if a broker's reader finds holdings or trades in it. Null is nothing Finance reads. */
export function sortFile(name: string, text: string): FileKind | null {
  if (/\.pdf$/i.test(name)) return { what: 'payslip' };
  const format = detectStatementFormat(name, text);
  if (!format) return null;
  // Statements first: a bank's own columns also satisfy the looser broker readers.
  if (format === 'ofx' || parseStatement(name, text).transactions.length > 0) return { what: 'statement' };
  const headings = text.slice(0, text.search(/[\r\n]|$/)).toLowerCase().split(/[,;\t]/).map(cell => cell.replace(/[^a-z]/g, ''));
  // A list of holdings reads alike for both brokers. Kraken heads it "asset", and a bare balance is a bank's.
  const lister = headings.includes('asset') ? 'kraken' : ['quantity', 'shares', 'units', 'vol', 'volume'].some(h => headings.includes(h)) ? 'trading212' : null;
  for (const provider of ['kraken', 'trading212'] as const) {
    const { mode, holdings, activities } = parseInvestmentCsv(provider, text);
    if (mode === 'snapshot' && provider !== lister) continue;
    if (holdings.length + activities.length > 0) return { what: 'investment', provider };
  }
  // Its own page says what is wrong with it, which beats refusing it here.
  return { what: 'statement' };
}

const newest = (payments: readonly MockTransaction[], fits: (tx: MockTransaction) => boolean) =>
  payments.reduce<MockTransaction | null>((best, tx) => (fits(tx) && (!best || tx.date > best.date) ? tx : best), null);

/** The category this shop's last payment was filed in, or none. */
export const lastCategoryOf = (name: string, moneyIn: boolean, payments: readonly MockTransaction[]): string => {
  const { slug } = resolveMerchant(name);
  return newest(payments, tx => (tx.amount < 0) === moneyIn && !isUncategorisedTransaction(tx) && resolveMerchant(tx.merchant || tx.name).slug === slug)?.category ?? '';
};

/** Whether money goes to this name rather than comes from it: a known shop, or one paid before. */
export const isShop = (name: string, payments: readonly MockTransaction[]): boolean => {
  const { slug, known } = resolveMerchant(name);
  return known || payments.some(tx => tx.amount > 0 && resolveMerchant(tx.merchant || tx.name).slug === slug);
};

/** The account the last payment added by hand went to, while it is still open. */
export const lastAccountOf = (payments: readonly MockTransaction[], accounts: readonly BankAccount[]): string | undefined => {
  const id = newest(payments, tx => tx.id.startsWith('manual-') && Boolean(tx.bankAccountId))?.bankAccountId;
  return accounts.some(a => a.id === id && !a.closedOn) ? id : undefined;
};
