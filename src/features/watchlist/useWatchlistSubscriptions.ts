import { useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import type { TrackedPlatform } from './subscriptions';

const storageKey = (ownerId: string) => `watchlist-subscriptions:${ownerId}`;

function loadServices(ownerId: string | null): string[] | undefined {
  if (!ownerId) return undefined;
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey(ownerId)) ?? 'null');
    if (Array.isArray(saved) && saved.every((platform) => typeof platform === 'string')) return saved;
  } catch { /* Storage unavailable: read the owner's services online. */ }
}

function rememberServices(ownerId: string, platforms: string[]) {
  try {
    localStorage.setItem(storageKey(ownerId), JSON.stringify(platforms));
  } catch { /* Browser storage can be full without affecting an online save. */ }
}

/**
 * Owner-only streaming subscriptions backed by `public.watchlist_subscriptions`.
 * Returns `subscribedPlatforms: null` for signed-out visitors so all visitor
 * views render raw platform badges unchanged.
 */
export function useWatchlistSubscriptions() {
  const { ownerId } = useAuth();
  const queryKey = useMemo(() => ['watchlist', 'subscriptions', ownerId] as const, [ownerId]);
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const query = useQuery({
    queryKey,
    enabled: !!ownerId,
    initialData: () => loadServices(ownerId),
    initialDataUpdatedAt: 0,
    staleTime: 10 * 60 * 1000,
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await supabase
        .from('watchlist_subscriptions')
        .select('platform')
        .order('platform', { ascending: true });
      if (error) throw error;
      const platforms = (data ?? []).map((row) => row.platform);
      if (ownerId) rememberServices(ownerId, platforms);
      return platforms;
    },
  });

  const subscribedPlatforms = useMemo<ReadonlySet<string> | null>(
    () => (ownerId && query.data ? new Set(query.data) : null),
    [ownerId, query.data],
  );

  const toggleSubscription = useCallback(
    async (platform: TrackedPlatform) => {
      if (!ownerId) return;
      const previous = queryClient.getQueryData<string[]>(queryKey) ?? [];
      const currentlyActive = previous.includes(platform);
      const next = currentlyActive
        ? previous.filter((p) => p !== platform)
        : [...previous, platform];

      queryClient.setQueryData<string[]>(queryKey, next);

      const { error } = currentlyActive
        ? await supabase
            .from('watchlist_subscriptions')
            .delete()
            .eq('platform', platform)
        : await supabase
            .from('watchlist_subscriptions')
            .insert({ platform });

      if (error) {
        queryClient.setQueryData<string[]>(queryKey, previous);
        toast({
          title: 'Could not update services',
          description: error.message,
          variant: 'destructive',
        });
      } else {
        rememberServices(ownerId, next);
      }
    },
    [ownerId, queryKey, queryClient, toast],
  );

  return {
    subscribedPlatforms,
    subscriptionsLoading: !!ownerId && query.isLoading,
    toggleSubscription,
  };
}
