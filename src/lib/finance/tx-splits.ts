/**
 * One bank payment split across several categories.
 *
 * The payment stays one row; category figures count each part under its own
 * category. Positive = money spent, negative = money in. Only money out can be
 * split.
 *
 * Pure: rows in, checks and a split ledger out. Raw rows are never mutated.
 */

export interface SplitPart {
  category: string;
  /** Pounds, > 0. */
  amount: number;
}

export interface StoredSplitPart extends SplitPart {
  transactionId: string;
  position: number;
}

export const MIN_SPLIT_PARTS = 2;
export const MAX_SPLIT_PARTS = 20;

/** A missing or broken figure counts as nothing. */
export const toPence = (amount: number): number => (Number.isFinite(amount) ? Math.round(amount * 100) : 0);

const gbp = (pence: number): string =>
  `£${(pence / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const sumPence = (parts: readonly Pick<SplitPart, 'amount'>[]): number =>
  parts.reduce((sum, part) => sum + toPence(part.amount), 0);

/** Pounds not yet given to a part; negative when the parts come to too much. */
export const splitLeftOver = (total: number, parts: readonly Pick<SplitPart, 'amount'>[]): number =>
  (toPence(total) - sumPence(parts)) / 100;

const isPartAmount = (amount: number): boolean =>
  toPence(amount) > 0 && Math.abs(amount * 100 - toPence(amount)) < 1e-6;

/** Why a split cannot be saved, in plain words, or null when it can. */
export const splitProblem = (total: number, parts: readonly SplitPart[]): string | null => {
  if (toPence(total) <= 0) return 'Only money out can be split.';
  if (parts.length < MIN_SPLIT_PARTS) return 'Add at least two parts.';
  if (parts.length > MAX_SPLIT_PARTS) return `Use ${MAX_SPLIT_PARTS} parts or fewer.`;
  if (parts.some(part => !part.category.trim())) return 'Pick a category for every part.';
  if (!parts.every(part => isPartAmount(part.amount))) return 'Give every part an amount.';
  const leftOver = toPence(total) - sumPence(parts);
  if (leftOver > 0) return `${gbp(leftOver)} is left over.`;
  if (leftOver < 0) return `The parts are ${gbp(-leftOver)} too much.`;
  return null;
};

/** The total in `count` parts, to the penny; earlier parts take the odd pennies. */
export const splitEvenly = (total: number, count: number): number[] => {
  if (!Number.isInteger(count) || count < 1) return [];
  const pence = toPence(total);
  const base = Math.floor(pence / count);
  const extra = pence - base * count;
  return Array.from({ length: count }, (_, i) => (base + (i < extra ? 1 : 0)) / 100);
};

/**
 * Each payment's parts, in order, for the payments whose parts still add up to
 * the bank amount to the penny. A payment whose amount changed since it was split
 * is left out, so its own category counts instead of a wrong sum.
 */
export const liveSplits = (
  transactions: readonly { id: string; amount: number }[],
  stored: readonly StoredSplitPart[],
): Map<string, SplitPart[]> => {
  const storedById = new Map<string, StoredSplitPart[]>();
  for (const part of stored) {
    const list = storedById.get(part.transactionId);
    if (list) list.push(part);
    else storedById.set(part.transactionId, [part]);
  }

  const result = new Map<string, SplitPart[]>();
  for (const tx of transactions) {
    const parts = storedById.get(tx.id);
    const pence = toPence(tx.amount);
    if (!parts || parts.length < MIN_SPLIT_PARTS || pence <= 0) continue;
    if (!parts.every(part => toPence(part.amount) > 0 && part.category.trim())) continue;
    if (sumPence(parts) !== pence) continue;
    result.set(
      tx.id,
      [...parts]
        .sort((a, b) => a.position - b.position)
        .map(({ category, amount }) => ({ category, amount })),
    );
  }
  return result;
};

/** `pence` shared in proportion to `weights`, by largest remainder; ties go to the earlier one. */
export const sharePence = (pence: number, weights: readonly number[]): number[] => {
  const whole = BigInt(weights.reduce((sum, weight) => sum + weight, 0));
  // BigInt: pence times weight passes Number's exact range on large payments.
  const products = weights.map(weight => BigInt(pence) * BigInt(weight));
  const shares = products.map(product => Number(product / whole));
  const remainders = products.map(product => Number(product % whole));
  const short = pence - shares.reduce((sum, share) => sum + share, 0);
  remainders
    .map((remainder, i) => ({ remainder, i }))
    .sort((a, b) => b.remainder - a.remainder || a.i - b.i)
    .slice(0, short)
    .forEach(({ i }) => { shares[i]! += 1; });
  return shares;
};

/**
 * The ledger with each split payment replaced by its parts.
 *
 * A row may be lower than the bank amount because refunds were already taken
 * off, so what is left is shared over the parts in proportion. A part that comes
 * to 0p is dropped; the others keep their numbers.
 */
export const applyTransactionSplits = <T extends { id: string; amount: number; category: string; chargedAmount?: number; bankAmount?: number }>(
  ledger: readonly T[],
  splits: ReadonlyMap<string, readonly SplitPart[]>,
): (T & { partOf?: string })[] => {
  if (splits.size === 0) return [...ledger];

  return ledger.flatMap((tx): (T & { partOf?: string })[] => {
    const parts = splits.get(tx.id);
    const pence = toPence(tx.amount);
    if (!parts?.length || pence <= 0) return [tx];
    const shares = sharePence(pence, parts.map(part => toPence(part.amount)));
    return parts.flatMap((part, i) => (
      shares[i]
        ? [{ ...tx, chargedAmount: undefined, bankAmount: tx.bankAmount ?? tx.amount, id: `${tx.id}#${i + 1}`, partOf: tx.id, category: part.category, amount: shares[i]! / 100 }]
        : []
    ));
  });
};
