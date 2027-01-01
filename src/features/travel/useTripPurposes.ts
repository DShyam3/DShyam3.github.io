import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { selectAllPages } from '@/integrations/supabase/select-all-pages';
import type { Tables } from '@/integrations/supabase/types';

type PurposeRow = Tables<'travel_trip_purposes'>;
export const purposeKey = (owner: string | null | undefined) => ['travel-trip-purposes', owner] as const;

export function useTripPurposes(owner: string | null, enabled: boolean) {
  return useQuery({
    queryKey: purposeKey(owner), enabled: !!owner && enabled,
    queryFn: async ({ signal }) => {
      const result = await selectAllPages<PurposeRow>((from, to) => supabase.from('travel_trip_purposes')
        .select('trip_id,owner_id,purpose', { count: 'exact' }).eq('owner_id', owner!)
        .order('trip_id').range(from, to).abortSignal(signal), row => row.trip_id);
      if (result.error) throw new Error('Could not load trip purposes.');
      return result.data;
    },
  });
}

export function useSetPurpose(owner: string | null) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ tripId, purpose }: { tripId: string; purpose: string }) => {
      if (!owner) throw new Error('Sign in to label a trip.');
      const table = supabase.from('travel_trip_purposes');
      const request = purpose ? table.upsert({ owner_id: owner, trip_id: tripId, purpose })
        : table.delete().eq('owner_id', owner).eq('trip_id', tripId);
      const result = await request.select('trip_id').single();
      if (result.error) throw new Error('Could not update trip purpose.');
    },
    onSettled: () => client.invalidateQueries({ queryKey: purposeKey(owner) }),
  });
}
