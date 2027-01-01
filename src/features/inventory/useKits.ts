import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { selectAllPages } from '@/integrations/supabase/select-all-pages';
import { flushPublicQueryPersistence } from '@/lib/query-cache-persistence';
import { kitInAddress, toKits, withKit, type Kit } from './kits';

const KEY = ['inventory_kits'];

/** Public tables only, and saved to the device like the other public lists. */
export const kitsQuery = {
  queryKey: KEY,
  queryFn: async () => {
    const [kits, items] = await Promise.all([
      selectAllPages<{ id: string; name: string }>(
        (from, to) => supabase.from('inventory_kits').select('id, name', { count: 'exact' }).order('id').range(from, to),
        (row) => row.id,
      ),
      selectAllPages<{ kit_id: string; item_id: string }>(
        (from, to) => supabase.from('inventory_kit_items').select('kit_id, item_id', { count: 'exact' }).order('kit_id').order('item_id').range(from, to),
        (row) => `${row.kit_id}:${row.item_id}`,
      ),
    ]);
    if (kits.error) throw kits.error;
    if (items.error) throw items.error;
    return toKits(kits.data, items.data);
  },
};

const NONE: Kit[] = [];

export function useKits() {
  const { search } = useLocation();
  const client = useQueryClient();
  const { data = NONE, isLoading } = useQuery(kitsQuery);
  const kit = kitInAddress(data, search);

  /** Puts what the database has confirmed on screen, then reads again. */
  const settle = async (change: (kits: Kit[]) => Kit[]) => {
    await client.cancelQueries({ queryKey: KEY });
    client.setQueryData<Kit[]>(KEY, (kits) => kits && change(kits));
    void client.invalidateQueries({ queryKey: KEY });
    await flushPublicQueryPersistence(client);
  };

  return {
    kits: data,
    kit,
    /** The address may name a kit that is still on its way. */
    waiting: isLoading && new URLSearchParams(search).has('kit'),
    save: async (saved: Kit) => {
      const { error } = await supabase.rpc('save_inventory_kit', { p_id: saved.id, p_name: saved.name, p_items: saved.items });
      if (error) throw error;
      await settle((kits) => withKit(kits, saved));
    },
    remove: async (id: string) => {
      // A delete the database refuses matches no row, and reports no error.
      const { data: gone, error } = await supabase.from('inventory_kits').delete().eq('id', id).select('id');
      if (error || !gone?.length) throw error ?? new Error('Delete was not confirmed.');
      await settle((kits) => kits.filter((other) => other.id !== id));
    },
  };
}
