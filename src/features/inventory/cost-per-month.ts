import type { InventoryRow } from './types';

/**
 * What an owned item has cost for each month it has been owned, counted in
 * whole calendar months and never fewer than one: something bought last week
 * has cost its price so far, not four times it. Null without a price or a day
 * bought, and for anything only wished for or dated ahead.
 */
export const costPerMonth = (
  item: Pick<InventoryRow, 'price' | 'purchased_on' | 'is_wishlist'>,
  today: Date,
): { months: number; cost: number } | null => {
  const price = Number(item.price ?? 0);
  if (item.is_wishlist || !item.purchased_on || !(price > 0)) return null;
  const [year, month, day] = item.purchased_on.split('-').map(Number);
  if (new Date(year, month - 1, day) > today) return null;
  const whole = (today.getFullYear() - year) * 12 + today.getMonth() + 1 - month - (today.getDate() < day ? 1 : 0);
  const months = Math.max(1, whole);
  return { months, cost: price / months };
};
