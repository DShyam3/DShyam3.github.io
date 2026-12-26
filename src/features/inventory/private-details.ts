import type { InventoryRow, PrivateRow } from './types';

/** Form fields only the owner may read. They are stored in inventory_private, never in the public table. */
const PRIVATE_FIELDS = ['price', 'purchased_on', 'warranty_ends_on', 'bought_from', 'notes'] as const;
/** Public texts whose lines may end in a price: the owner's copy keeps it, the public one does not. */
const PRICED_TEXTS = ['specs', 'description'] as const;

/** "(£100.00)" or "($42)" at the end of a line. */
export const TRAILING_PRICE = /\s*\(\s*([£$€]\s*[\d,]+(?:\.\d+)?)\s*\)\s*$/;

const LINE_PRICES = /(\s*\(\s*[£$€]\s*[\d,]+(?:\.\d+)?\s*\))+\s*$/;

/**
 * The text without the price at the end of each line: what a visitor may read.
 * The database holds the public texts to the same rule (inventory_without_prices).
 */
export const withoutPrices = (text: string) =>
  text.split('\n').map((line) => line.replace(LINE_PRICES, '')).join('\n').trim();

/** An amount of money left in a text once its line prices are out, or null. */
export const priceLeftIn = (text: string) => withoutPrices(text).match(/[£$€]\s*\d[\d,.]*\d|[£$€]\s*\d/)?.[0] ?? null;

type Values = Record<string, unknown>;

/** Form values as the two tables they go to. `details` is null when none of them is private. */
export function splitDetails(values: Values): { item: Values; details: Values | null } {
  const item = { ...values };
  const details: Values = {};
  for (const field of PRIVATE_FIELDS) {
    if (!(field in item)) continue;
    details[field] = item[field] ?? null;
    delete item[field];
  }
  for (const field of PRICED_TEXTS) {
    if (!(field in item)) continue;
    const text = item[field];
    details[field] = null;
    if (typeof text !== 'string') continue;
    const open = withoutPrices(text);
    if (open === text.trim()) continue;
    details[field] = text;
    item[field] = open || null;
  }
  return { item, details: Object.keys(details).length ? details : null };
}

/** The rows as the owner sees them, each with its private details. */
export function withDetails(rows: InventoryRow[], details: readonly PrivateRow[]): InventoryRow[] {
  const byItem = new Map(details.map((row) => [row.item_id, row]));
  return rows.map((row) => {
    const own = byItem.get(row.id);
    return {
      ...row,
      ...Object.fromEntries(PRIVATE_FIELDS.map((field) => [field, own?.[field] ?? null])),
      specs: own?.specs ?? row.specs,
      description: own?.description ?? row.description,
      forOwner: true,
    };
  });
}

/** The details as they stand after a save, whose values are still the form's text. */
export function withSaved(rows: PrivateRow[], id: string, details: Values | null): PrivateRow[] {
  const blank = { item_id: id, price: null, purchased_on: null, warranty_ends_on: null, bought_from: null, notes: null, specs: null, description: null };
  const saved: PrivateRow = { ...(rows.find((row) => row.item_id === id) ?? blank), ...details };
  return [...rows.filter((row) => row.item_id !== id), { ...saved, price: saved.price === null ? null : Number(saved.price) }];
}
