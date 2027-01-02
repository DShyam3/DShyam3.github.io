import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { isRunning, readProgress, type Progress } from './backfill';
import type { ScheduledJob } from './jobs';
import { DATABASE_LIMIT_BYTES, FILES_LIMIT_BYTES, summariseStorage } from './storage-usage';

/** `live` asks again each minute: for the page that watches the jobs, not for one that only counts them. */
export function useJobs(enabled: boolean, live = true) {
  return useQuery({
    enabled,
    queryKey: ['dev', 'jobs'],
    staleTime: 30_000,
    refetchInterval: live && 60_000,
    queryFn: async (): Promise<ScheduledJob[] | null> => {
      const { data, error } = await supabase.rpc('get_scheduled_jobs');
      if (error?.code === 'PGRST202') return null;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useRoom(enabled: boolean) {
  const usage = useQuery({
    enabled,
    queryKey: ['dev', 'storage-usage'],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_storage_usage');
      if (error?.code === 'PGRST202') return null;
      if (error) throw error;
      return summariseStorage(data ?? []);
    },
  });

  const fullest = usage.data ? Math.max(usage.data.databaseBytes / DATABASE_LIMIT_BYTES, usage.data.fileBytes / FILES_LIMIT_BYTES) : 0;
  return { usage, fullest };
}

const key = ['dev', 'backfill'] as const;
type Reading = Progress & { measured: number };

// The light poll reads five latest runs. Recount on completion, explicit refresh or after five minutes.
export function useBackfill(enabled: boolean) {
  const client = useQueryClient();
  return useQuery({
    queryKey: key, enabled, staleTime: 10_000, retry: 1,
    refetchInterval: query => query.state.data?.runs.some(r => isRunning(r, Date.now())) ? 5_000 : 30_000,
    queryFn: async (): Promise<Reading | null> => {
      const prev = client.getQueryState<Reading | null>(key);
      const cached = prev?.data;
      if (cached && !prev.isInvalidated && Date.now() - cached.measured < 300_000) {
        const { data, error } = await supabase.rpc('get_backfill_progress', { p_live_only: true });
        if (error) throw error;
        const live = readProgress(data, cached);
        if (!live.runs.some(r => r.finished_at && !cached.runs.some(old => old.job === r.job && old.finished_at === r.finished_at))) {
          return { ...live, measured: cached.measured };
        }
      }
      const { data, error } = await supabase.rpc('get_backfill_progress');
      if (error?.code === 'PGRST202') return null;
      if (error) throw error;
      return { ...readProgress(data), measured: Date.now() };
    },
  });
}
