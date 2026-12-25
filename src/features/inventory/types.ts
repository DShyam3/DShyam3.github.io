import type { CollectionRow } from '@/collections/types';

export interface InventoryRow extends CollectionRow {
  name: string;
  brand: string | null;
  category: string;
  subcategory: string | null;
  price: number | null;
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
}
