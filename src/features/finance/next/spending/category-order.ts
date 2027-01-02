/** Which categories to offer first for a payment: what this shop was filed as before, then what is used most. */

import { isCashbackTransaction } from '@/lib/finance/cashback';
import { merchantPatternFor } from '@/lib/finance/merchant-category';
import { isUncategorisedTransaction } from '@/lib/finance/review';
import type { MockTransaction } from '../../finance-types';
import { CASHBACK, type CategoryOption } from './categories';

/** The payment, or the shop, being filed. */
export interface FiledLike {
  text: string;
  moneyIn: boolean;
  /** The classifier's guess, or the category wording points to. */
  guess?: string;
}

/** Times each category was used: by shop, and by which way the money went. */
type CategoryUse = Map<string, Map<string, number>>;

const wayOf = (moneyIn: boolean) => (moneyIn ? 'in' : 'out');
const shopOf = (text: string, moneyIn: boolean) => `${wayOf(moneyIn)}:${merchantPatternFor(text)}`;

function countUse(transactions: readonly MockTransaction[]): CategoryUse {
  const use: CategoryUse = new Map();
  const add = (key: string, category: string) => {
    const tally = use.get(key) ?? new Map<string, number>();
    use.set(key, tally.set(category, (tally.get(category) ?? 0) + 1));
  };
  for (const tx of transactions) {
    if (isUncategorisedTransaction(tx) || tx.amount === 0) continue;
    add(wayOf(tx.amount < 0), tx.category);
    add(shopOf(tx.merchant || tx.name, tx.amount < 0), tx.category);
  }
  return use;
}

// A list of shops asks once a row, all of the same payments.
const counted = new WeakMap<readonly MockTransaction[], CategoryUse>();

export function likeliestFirst(options: readonly CategoryOption[], transactions: readonly MockTransaction[], like: FiledLike): CategoryOption[] {
  let use = counted.get(transactions);
  if (!use) counted.set(transactions, use = countUse(transactions));
  const shop = use.get(shopOf(like.text, like.moneyIn));
  const all = use.get(wayOf(like.moneyIn));
  const cashback = !like.guess && like.moneyIn && isCashbackTransaction({ name: like.text, amount: -1 }) ? CASHBACK : undefined;
  const rank = ({ name }: CategoryOption) => [
    Number(name === like.guess),
    shop?.get(name) ?? 0,
    Number(name === cashback),
    all?.get(name) ?? 0,
  ];
  // The sort is stable, so what was never used keeps the budget's order.
  return options
    .map(option => ({ option, rank: rank(option) }))
    .sort((a, b) => b.rank[0]! - a.rank[0]! || b.rank[1]! - a.rank[1]! || b.rank[2]! - a.rank[2]! || b.rank[3]! - a.rank[3]!)
    .map(({ option }) => option);
}
