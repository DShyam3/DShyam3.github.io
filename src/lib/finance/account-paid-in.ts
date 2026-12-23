import type { MockTransaction } from './types';

/**
 * Money that reached an account from outside, as positive amounts, so
 * `summarizeAccountSpend` can total it by month and by year. Pure.
 *
 * Money moved from the owner's own accounts is left out (`ownMoves`, every leg
 * of a transfer), so what is left is pay, interest, an employer's pension
 * share. A saver filled only from the owner's current account shows nothing
 * but its interest.
 */
export const paidIn = (
  transactions: readonly MockTransaction[],
  accountId: string,
  ownMoves: ReadonlySet<string>,
): MockTransaction[] =>
  transactions
    .filter(tx => (tx.bankAccountId || tx.accountId) === accountId && tx.amount < 0 && !ownMoves.has(tx.id))
    .map(tx => ({ ...tx, amount: -tx.amount }));
