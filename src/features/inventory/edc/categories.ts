import type { InventoryRow } from '@/features/inventory/types';

/**
 * Everyday carry is what is carried, so an item not owned, yet or any longer,
 * never counts as EDC even with `is_edc` set on it.
 */
export function isInEdc(item: InventoryRow): boolean {
  return Boolean(item.is_edc) && !item.is_wishlist && !item.gone_on;
}

/** Display the inventory's existing categories consistently in the EDC view and editor. */
export function edcCategoryLabel(item: InventoryRow): string {
  if (item.category === 'wardrobe' && item.subcategory === 'jewellery') return 'Jewellery';
  const labels: Record<string, string> = {
    tech: 'Tech',
    wardrobe: 'Wardrobe',
    hygiene: 'Toiletries',
    homelab: 'HomeLab',
    'sports-gear': 'Sports Gear',
    edc: 'Essentials',
  };
  return labels[item.category] ?? (item.category || 'Uncategorised')
    .replace(/[-_]/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}
