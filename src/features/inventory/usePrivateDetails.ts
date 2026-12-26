import { useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { OwnerDetails } from '@/collections/types';
import { collectionQuery } from '@/collections/useCollection';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { selectAllPages } from '@/integrations/supabase/select-all-pages';
import type { Json } from '@/integrations/supabase/types';
import { patchCollection } from '@/hooks/useSupabaseTable';
import { flushPublicQueryPersistence } from '@/lib/query-cache-persistence';
import { inventoryCollection } from './inventory';
import { splitDetails, withDetails, withSaved } from './private-details';
import type { InventoryRow, PrivateRow } from './types';

const COLUMNS = 'item_id, price, purchased_on, warranty_ends_on, bought_from, notes, specs, description';

/**
 * What the owner paid and noted, read from their own table and laid over the
 * public rows. Never saved to the device: the key is not on the list
 * query-cache-persistence.ts keeps.
 */
export function usePrivateDetails(): OwnerDetails<InventoryRow> {
  const { isAdmin, confirmedAdmin, ownerId } = useAuth();
  const client = useQueryClient();
  const key = useMemo(() => ['inventory_private', ownerId], [ownerId]);
  // Only once the database has said yes: to anyone else the table reads as
  // empty, which would pass for an owner who has noted nothing.
  const enabled = isAdmin && confirmedAdmin;
  const { data, isError, refetch } = useQuery({
    queryKey: key,
    enabled,
    queryFn: async () => {
      const read = await selectAllPages<PrivateRow>(
        (from, to) => supabase.from('inventory_private').select(COLUMNS, { count: 'exact' }).order('item_id').range(from, to),
        (row) => row.item_id,
      );
      if (read.error) throw read.error;
      return read.data;
    },
  });
  const ready = enabled && data !== undefined;

  /** Both halves in one step of the database: together, or not at all. */
  const save = async (id: string, values: Record<string, unknown>, done: string, failed: string) => {
    const { item, details } = splitDetails(values);
    const { data: saved, error } = await supabase
      .rpc('save_inventory_item', { p_id: id, p_item: item as Json, p_details: (details ?? {}) as Json })
      .select(inventoryCollection.columns!)
      .single()
      .overrideTypes<InventoryRow, { merge: false }>();
    if (error || !saved) {
      toast.error(failed, { description: 'Nothing was saved.' });
      throw error ?? new Error('Save was not confirmed.');
    }
    // An older read still on its way would bring back the old price, and the
    // next edit would save it.
    await client.cancelQueries({ queryKey: key });
    client.setQueryData<PrivateRow[]>(key, (rows) => rows && withSaved(rows, id, details));
    void client.invalidateQueries({ queryKey: key });
    await patchCollection(client, collectionQuery(inventoryCollection).queryKey, id, saved);
    await flushPublicQueryPersistence(client);
    toast.success(done);
    return saved;
  };

  return {
    ready,
    failed: enabled && isError && !ready,
    retry: () => void refetch(),
    attach: useCallback((rows) => (ready ? withDetails(rows, data) : rows), [ready, data]),
    add: (values) => save(crypto.randomUUID(), values, 'Item added', 'Error adding item'),
    // A change to the public row alone, such as an EDC pick, is saved as in any other list.
    update: (id, updates, saveItem) =>
      splitDetails(updates).details ? save(id, updates, 'Item updated!', 'Error updating item') : saveItem(updates),
  };
}
