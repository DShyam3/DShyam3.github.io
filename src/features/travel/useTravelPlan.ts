import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { selectAllPages } from '@/integrations/supabase/select-all-pages';
import type { Tables } from '@/integrations/supabase/types';
import type { SpotDraft } from './plan';

export type Spot = Tables<'travel_spots'>;
type Packing = Tables<'travel_packing'>;
type Change =
  | { spots: SpotDraft[] }
  | { assign: string[]; tripId: string }
  | { spot: Spot; patch: Partial<SpotDraft> | null }
  | { pack: Pick<Packing, 'trip_id' | 'label' | 'inventory_id'> }
  | { item: Packing; packed: boolean | null };

export function useTravelPlan(owner: string | null, enabled: boolean) {
  const client = useQueryClient();
  const key = ['travel-plan', owner] as const;
  const query = useQuery({
    queryKey: key, enabled: !!owner && enabled,
    queryFn: async ({ signal }) => {
      const [spots, packing] = await Promise.all([
        selectAllPages<Spot>(async (from, to) => supabase.from('travel_spots')
          .select('id,owner_id,name,city,category,lat,lon,link_url,trip_id,planned_date,visited,created_at,updated_at', { count: 'exact' })
          .eq('owner_id', owner!).order('id').range(from, to).abortSignal(signal), row => row.id),
        selectAllPages<Packing>(async (from, to) => supabase.from('travel_packing')
          .select('id,owner_id,trip_id,inventory_id,label,packed,created_at,updated_at', { count: 'exact' })
          .eq('owner_id', owner!).order('id').range(from, to).abortSignal(signal), row => row.id),
      ]);
      if (spots.error || packing.error) throw new Error('Planner unavailable.');
      return { spots: spots.data, packing: packing.data };
    },
  });
  const change = useMutation({
    mutationFn: async (action: Change) => {
      if (!owner) throw new Error('Sign in to plan a trip.');
      const spots = supabase.from('travel_spots');
      if ('assign' in action) {
        const { data, error } = await spots.update({ trip_id: action.tripId })
          .eq('owner_id', owner).is('trip_id', null).in('id', action.assign).select('id');
        if (error) throw new Error('Could not assign places.');
        return data.length;
      }
      const packing = supabase.from('travel_packing');
      const result = 'spots' in action
        ? await spots.insert(action.spots.map(row => ({ ...row, owner_id: owner }))).select('id')
        : 'spot' in action
          ? await (action.patch ? spots.update(action.patch) : spots.delete())
            .eq('id', action.spot.id).eq('owner_id', owner).eq('updated_at', action.spot.updated_at).select('id')
          : 'pack' in action
            ? await packing.insert({ ...action.pack, owner_id: owner }).select('id')
            : await (action.packed === null ? packing.delete() : packing.update({ packed: action.packed }))
              .eq('id', action.item.id).eq('owner_id', owner).eq('updated_at', action.item.updated_at).select('id');
      if (result.error || result.data.length !== ('spots' in action ? action.spots.length : 1)) {
        throw new Error('Could not save the change. Refresh and try again.');
      }
    },
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  });
  return { owner, query, change, spots: query.data?.spots ?? [], packing: query.data?.packing ?? [] };
}
export type TravelPlan = ReturnType<typeof useTravelPlan>;

export function usePackingInventory(owner: string | null) {
  return useQuery({
    queryKey: ['travel-packing-inventory', owner],
    queryFn: async ({ signal }) => {
      const result = await selectAllPages<{ id: string; name: string }>(async (from, to) =>
        supabase.from('inventory_items').select('id,name', { count: 'exact' }).or('is_wishlist.is.null,is_wishlist.eq.false').is('gone_on', null)
          .order('name').order('id').range(from, to).abortSignal(signal), item => item.id);
      if (result.error) throw new Error('Inventory unavailable.');
      return result.data;
    },
  });
}
