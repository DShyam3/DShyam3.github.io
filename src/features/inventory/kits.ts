import type { CollectionConfig } from '@/collections/types';
import type { InventoryRow } from './types';

/** A named set of items: inventory_kits with its inventory_kit_items. */
export interface Kit {
  id: string;
  name: string;
  items: string[];
}

const byName = (a: Kit, b: Kit) => a.name.localeCompare(b.name);

export const toKits = (kits: { id: string; name: string }[], rows: { kit_id: string; item_id: string }[]): Kit[] =>
  kits
    .map(({ id, name }) => ({ id, name, items: rows.filter((row) => row.kit_id === id).map((row) => row.item_id) }))
    .sort(byName);

export const withKit = (kits: Kit[], saved: Kit): Kit[] => [...kits.filter((kit) => kit.id !== saved.id), saved].sort(byName);

/** Not owned, yet or any longer: never added to a kit, and not shown in one. */
const isHeld = (item: InventoryRow) => !item.is_wishlist && !item.gone_on;

export const inKit = (kit: Kit, item: InventoryRow) => isHeld(item) && kit.items.includes(item.id);

export const kitsOf = (kits: Kit[], item: InventoryRow) => kits.filter((kit) => inKit(kit, item));

/** The kit on screen. Kits are part of EDC, and a search covers everything. An unknown id is no kit. */
export const kitInAddress = (kits: Kit[], search: string): Kit | undefined => {
  const params = new URLSearchParams(search);
  if ((params.get('category') ?? 'edc') !== 'edc' || params.get('q')) return undefined;
  return kits.find((kit) => kit.id === params.get('kit'));
};

/** What the editor lists: what is owned, and what the kit already holds, so that it can be taken out. */
export const kitCandidates = (items: InventoryRow[], held: string[]) =>
  items
    .filter((item) => isHeld(item) || held.includes(item.id))
    .sort((a, b) => Number(isHeld(a)) - Number(isHeld(b)) || a.name.localeCompare(b.name));

/** The set to save. An item deleted since it was ticked is left out. */
export const kitItemsToSave = (candidates: InventoryRow[], ticked: ReadonlySet<string>) =>
  candidates.filter((item) => ticked.has(item.id)).map((item) => item.id);

/** The table's check constraint holds the same line. */
export const kitNameError = (name: string): string | null => {
  const length = [...name.trim()].length;
  if (!length) return 'Give the kit a name.';
  return length > 80 ? 'Keep the name to 80 characters.' : null;
};

/**
 * Inventory as it is while a kit is on screen: EDC means the kit's items, so the count and an opened
 * item follow it, and no price, total or warranty is drawn.
 */
export const kitView = (config: CollectionConfig<InventoryRow>, kit: Kit): CollectionConfig<InventoryRow> => ({
  ...config,
  summary: undefined,
  footer: undefined,
  card: { ...config.card, meta: undefined },
  facets: config.facets.map((facet) =>
    facet.key === 'category'
      ? {
          ...facet,
          // Named as what is on screen, as the count beside it is the kit's.
          options: facet.options.map((option) => (option.key === 'edc' ? { ...option, label: kit.name } : option)),
          match: (item, value) => (value === 'edc' ? inKit(kit, item) : Boolean(facet.match?.(item, value))),
        }
      : facet,
  ),
});
