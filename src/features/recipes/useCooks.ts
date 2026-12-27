import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { selectAllPages } from '@/integrations/supabase/select-all-pages';
import { toISODate } from '@/lib/finance/dates';
import type { Cook } from './made-it';

/**
 * The owner's cooks of one recipe, newest first. The key is not on the list
 * query-cache-persistence.ts keeps, so none of it is saved to the device.
 */
export function useCooks(recipeId: string, owner: boolean) {
  const { isAdmin, confirmedAdmin, ownerId } = useAuth();
  const client = useQueryClient();
  const key = ['recipe_cooks', ownerId, recipeId];
  // To anyone else the table reads as empty, which would pass for never made.
  const enabled = owner && isAdmin && confirmedAdmin;
  const { data } = useQuery({
    queryKey: key,
    enabled,
    queryFn: async () => {
      const read = await selectAllPages<Cook>(
        (from, to) => supabase.from('recipe_cooks').select('id, made_on, rating, next_time', { count: 'exact' })
          .eq('recipe_id', recipeId)
          .order('made_on', { ascending: false }).order('created_at', { ascending: false }).order('id')
          .range(from, to),
        (row) => row.id,
      );
      if (read.error) throw read.error;
      return read.data;
    },
  });

  /** True once the database has said yes; a failure is told here. */
  const write = async (request: PromiseLike<{ error: unknown }>, failed: string) => {
    let error: unknown;
    try {
      ({ error } = await request);
    } catch (thrown) {
      error = thrown;
    }
    if (error) toast({ title: failed, variant: 'destructive' });
    // After a failure too: the change may have landed and only the reply been lost.
    await client.invalidateQueries({ queryKey: key });
    return !error;
  };

  return {
    /** Undefined until read, and for anyone but the owner. */
    list: enabled ? data : undefined,
    /** Tried again with the same id, a cook that did land is not added twice. */
    add: (id: string) => write(supabase.from('recipe_cooks').upsert({ id, recipe_id: recipeId, made_on: toISODate(new Date()) }, { onConflict: 'id', ignoreDuplicates: true }), "Couldn't save that"),
    // `single` fails a change that reached no row.
    update: (id: string, changes: Partial<Omit<Cook, 'id'>>) =>
      write(supabase.from('recipe_cooks').update(changes).eq('id', id).select('id').single(), "Couldn't save that"),
    remove: (id: string) => write(supabase.from('recipe_cooks').delete().eq('id', id).select('id').single(), "Couldn't delete that"),
  };
}
