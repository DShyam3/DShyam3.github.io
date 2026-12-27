import type { InventoryRow } from './types';

/** A warranty is "ending" from this many days before its last day. */
const ENDING_WITHIN = 60;

/**
 * Calendar days from today, in local time, to a `YYYY-MM-DD` date. Both are
 * counted as UTC days so a clock change cannot add or drop one.
 */
export const daysUntil = (day: string, today: Date) => {
  const [year, month, date] = day.split('-').map(Number);
  return (Date.UTC(year, month - 1, date) - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / 86_400_000;
};

export const isEnding = (days: number) => days >= 0 && days <= ENDING_WITHIN;

export const daysLeft = (days: number) => (days === 0 ? 'today' : `${days} ${days === 1 ? 'day' : 'days'} left`);

/** Owned items whose warranty is ending, soonest first. */
export const endingWarranties = (items: InventoryRow[], today: Date) =>
  items
    .flatMap((item) => {
      if (item.is_wishlist || item.gone_on || !item.warranty_ends_on) return [];
      const days = daysUntil(item.warranty_ends_on, today);
      return isEnding(days) ? [{ item, days }] : [];
    })
    .sort((a, b) => a.days - b.days);
