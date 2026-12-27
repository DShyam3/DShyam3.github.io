import type { CollectionRow } from '@/collections/types';
import type { Tables } from '@/integrations/supabase/types';

/** What only the owner may read about an item: inventory_private. */
export type PrivateRow = Tables<'inventory_private'>;

export interface InventoryRow extends CollectionRow {
  name: string;
  brand: string | null;
  category: string;
  subcategory: string | null;
  image: string | null;
  link: string | null;
  is_new: boolean | null;
  is_wishlist: boolean | null;
  description: string | null;
  specs: string | null;
  created_at: string;
  is_edc?: boolean | null;
  edc_slot?: string | null;
  edc_order?: number | null;
  /** Set together once it is no longer owned (GONE_REASONS). */
  gone_on?: string | null;
  gone_reason?: string | null;
  /** From inventory_private, and only for the signed-in owner (private-details.ts). */
  forOwner?: boolean;
  price?: number | null;
  purchased_on?: string | null;
  warranty_ends_on?: string | null;
  bought_from?: string | null;
  notes?: string | null;
}
