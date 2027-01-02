export interface CategoryOption {
  name: string;
  /** The budget group an item belongs to. */
  group?: string;
  /** Shown in place of the name. */
  label?: string;
}

/** Money to and from people. What a friend pays back still nets off what it was for, on the People page. */
export const FRIENDS = 'Friends';

/** Card and bank cashback payouts and rebates. */
export const CASHBACK = 'Cashback';

/** Not a category: files payments as money moved between the owner's own accounts. */
export const OWN_MONEY = 'own-money';
