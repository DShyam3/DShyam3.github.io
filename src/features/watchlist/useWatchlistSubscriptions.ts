import { useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import type { TrackedPlatform } from './subscriptions';

export const WATCHLIST_SUBSCRIPTIONS_QUERY_KEY = ['watchlist', 'subscriptions'] as const;

/**
 * Owner-only streaming subscriptions backed by `public.watchlist_subscriptions`.
 * Returns `subscribedPlatforms: null` for signed-out visitors so all visitor
 * views render raw platform badges unchanged.
 */
export function useWatchlistSubscriptions() {
  const { isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const query = useQuery({
    queryKey: WATCHLIST_SUBSCRIPTIONS_QUERY_KEY,
    enabled: isAdmin,
    staleTime: 10 * 60 * 1000,
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await supabase
        .from('watchlist_subscriptions')
        .select('platform')
        .order('platform', { ascending: true });
      if (error) throw error;
      return (data ?? []).map((row) => row.platform);
    },
  });

  const subscribedPlatforms = useMemo<ReadonlySet<string> | null>(
    () => (isAdmin && query.data ? new Set(query.data) : null),
    [isAdmin, query.data],
  );

  const toggleSubscription = useCallback(
    async (platform: TrackedPlatform) => {
      if (!isAdmin) return;
      const previous = queryClient.getQueryData<string[]>(WATCHLIST_SUBSCRIPTIONS_QUERY_KEY) ?? [];
      const currentlyActive = previous.includes(platform);
      const next = currentlyActive
        ? previous.filter((p) => p !== platform)
        : [...previous, platform];

      queryClient.setQueryData<string[]>(WATCHLIST_SUBSCRIPTIONS_QUERY_KEY, next);

      const { error } = currentlyActive
        ? await supabase
            .from('watchlist_subscriptions')
            .delete()
            .eq('platform', platform)
        : await supabase
            .from('watchlist_subscriptions')
            .insert({ platform });

      if (error) {
        queryClient.setQueryData<string[]>(WATCHLIST_SUBSCRIPTIONS_QUERY_KEY, previous);
        toast({
          title: 'Could not update services',
          description: error.message,
          variant: 'destructive',
        });
      }
    },
    [isAdmin, queryClient, toast],
  );

  return {
    subscribedPlatforms,
    subscriptionsLoading: isAdmin && query.isLoading,
    toggleSubscription,
  };
}
