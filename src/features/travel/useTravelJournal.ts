import { useCallback, useMemo } from 'react';
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import type { Database, Json } from '@/integrations/supabase/types';
import { selectAllPages } from '@/integrations/supabase/select-all-pages';
import { purposeKey } from './useTripPurposes';
import { flightsToPublish } from './journal-flights';
import type { TravelBackup } from './journal-import';
import { EMPTY_JOURNAL, type JournalDraft, type JournalRows, type JournalTable, type TravelItinerary, type TravelJournal, type TravelMemory } from './journal-types';

type PublicTables = Database['public']['Tables'];
const tables = { trips: 'travel_trips', visits: 'travel_visits', memories: 'travel_memories', itinerary: 'travel_itinerary' } as const;
const commonColumns = 'id,owner_id,created_at,updated_at,is_public';
const itineraryMetaColumns = 'carrier,service_number,vehicle_type,cabin,duration_minutes,delay_minutes,distance_km,origin_lat,origin_lon,dest_lat,dest_lon,track_points';
const columns = {
  trips: `${commonColumns},title,start_date,end_date,status,notes`,
  visits: `${commonColumns},trip_id,country_code,city_key,city_name,start_date,end_date,status,notes`,
  memories: `${commonColumns},trip_id,visit_id,country_code,city_key,city_name,kind,title,body,category,link_url,photo_path,is_cover,sort_order`,
  itinerary: `${commonColumns},trip_id,kind,title,start_date,end_date,start_time,end_time,time_zone,arrival_time_zone,origin,destination,${itineraryMetaColumns},seat,notes,source_key,source_name,status`,
} as const;
// Anonymous readers have no grant on source_key / source_name / seat, so the public list omits them.
const publicItineraryColumns = `${commonColumns},trip_id,kind,title,start_date,end_date,start_time,end_time,time_zone,arrival_time_zone,origin,destination,${itineraryMetaColumns},notes,status`;

export const travelJournalQuery = (userId: string | undefined, isAdmin: boolean) =>
  queryOptions<TravelJournal>({
    queryKey: ['travel-journal', userId ?? 'public', isAdmin] as const,
    queryFn: async ({ signal }) => {
      async function read<K extends JournalTable>(table: K): Promise<JournalRows[K][]> {
        const result = await selectAllPages<JournalRows[K]>(
          async (from, to) => {
            const { data, error, count } = await supabase
              .from(tables[table])
              .select(table === 'itinerary' && !isAdmin ? publicItineraryColumns : columns[table], { count: 'exact' })
              .order('id')
              .range(from, to)
              .abortSignal(signal);
            return { data: data as JournalRows[K][] | null, error, count };
          },
          row => row.id,
        );
        if (result.error) throw new Error('Travel journal could not be loaded.');
        if (table === 'itinerary' && !isAdmin) return result.data.map(row => ({ ...row, seat: null, source_key: null, source_name: null })) as JournalRows[K][];
        return result.data;
      }
      const [trips, visits, memories, itinerary] = await Promise.all([
        read('trips'), read('visits'), read('memories'), read('itinerary'),
      ]);
      return { trips, visits, memories, itinerary };
    },
  });

export function useTravelJournal() {
  const { session, isAdmin, isAuthLoading } = useAuth();
  const userId = session?.user.id;
  const client = useQueryClient();
  const query = useQuery({
    ...travelJournalQuery(userId, isAdmin),
    enabled: !isAuthLoading,
  });
  // Kept between renders: a new key made a new journal, and an open city's detail then docked itself without end.
  const queryKey = useMemo(() => travelJournalQuery(userId, isAdmin).queryKey, [userId, isAdmin]);
  const refresh = useCallback(() => client.invalidateQueries({ queryKey: ['travel-journal'] }), [client]);
  const refreshPlanner = useCallback(() => Promise.all([
    client.invalidateQueries({ queryKey: ['travel-plan', userId] }),
    client.invalidateQueries({ queryKey: purposeKey(userId) }),
  ]), [client, userId]);
  const patchCache = useCallback(
    (updater: (prev: TravelJournal) => TravelJournal) => {
      client.setQueryData<TravelJournal>(queryKey, (prev) => (prev ? updater(prev) : prev));
    },
    [client, queryKey],
  );
  const mutation = useMutation({
    mutationFn: async (action: () => Promise<boolean | void>) => {
      if (!userId || !isAdmin) throw new Error('Sign in as the owner to edit travel.');
      return action();
    },
    onSuccess: (needsRefresh) => {
      if (needsRefresh !== false) void refresh();
    },
  });
  const { mutateAsync } = mutation;

  const save = useCallback(async <K extends JournalTable>(table: K, draft: JournalDraft<JournalRows[K]>, existing?: JournalRows[K]) => {
    let savedId = '';
    await mutateAsync(async () => {
      if (!userId) throw new Error('Sign in as the owner to edit travel.');
      const runSave = async (tableName: keyof Pick<PublicTables, 'travel_trips' | 'travel_visits' | 'travel_memories' | 'travel_itinerary'>) => {
        if (tableName === 'travel_trips') {
          const values: PublicTables['travel_trips']['Insert'] = { ...(draft as JournalDraft<JournalRows['trips']>), owner_id: userId };
          return existing
            ? supabase.from('travel_trips').update(values).eq('id', existing.id).eq('owner_id', userId).eq('updated_at', existing.updated_at).select('*').single()
            : supabase.from('travel_trips').insert(values).select('*').single();
        }
        if (tableName === 'travel_visits') {
          const values: PublicTables['travel_visits']['Insert'] = { ...(draft as JournalDraft<JournalRows['visits']>), owner_id: userId };
          return existing
            ? supabase.from('travel_visits').update(values).eq('id', existing.id).eq('owner_id', userId).eq('updated_at', existing.updated_at).select('*').single()
            : supabase.from('travel_visits').insert(values).select('*').single();
        }
        if (tableName === 'travel_memories') {
          const values: PublicTables['travel_memories']['Insert'] = { ...(draft as JournalDraft<JournalRows['memories']>), owner_id: userId };
          return existing
            ? supabase.from('travel_memories').update(values).eq('id', existing.id).eq('owner_id', userId).eq('updated_at', existing.updated_at).select('*').single()
            : supabase.from('travel_memories').insert(values).select('*').single();
        }
        const values: PublicTables['travel_itinerary']['Insert'] = { ...(draft as JournalDraft<JournalRows['itinerary']>), owner_id: userId };
        return existing
          ? supabase.from('travel_itinerary').update(values).eq('id', existing.id).eq('owner_id', userId).eq('updated_at', existing.updated_at).select('*').single()
          : supabase.from('travel_itinerary').insert(values).select('*').single();
      };
      const result = await runSave(tables[table]);
      if (result.error || !result.data) throw new Error('Could not save. Refresh if this record changed in another tab.');
      const saved = result.data as unknown as JournalRows[K];
      savedId = saved.id;
      patchCache((prev) => {
        const list = prev[table] as JournalRows[K][];
        let nextList = existing
          ? list.map((item) => (item.id === saved.id ? saved : item))
          : [...list, saved];
        // Mirror travel_choose_city_cover() trigger so at most one cover exists per city.
        if (table === 'memories') {
          const mem = saved as unknown as TravelMemory;
          if (mem.is_cover) {
            nextList = (nextList as unknown as TravelMemory[]).map((m) =>
              m.id !== mem.id && m.city_key === mem.city_key && m.is_cover ? { ...m, is_cover: false } : m,
            ) as unknown as JournalRows[K][];
          }
        }
        return { ...prev, [table]: nextList };
      });
      // The trigger also touched the previous cover, whose old timestamp would refuse its next edit.
      if ('is_cover' in saved && saved.is_cover) await refresh();
      return false;
    });
    return savedId;
  }, [mutateAsync, patchCache, refresh, userId]);

  const remove = useCallback(async <K extends JournalTable>(table: K, row: JournalRows[K]) => {
    await mutateAsync(async () => {
      if (!userId) throw new Error('Sign in as the owner to edit travel.');
      const runDelete = async (tableName: keyof Pick<PublicTables, 'travel_trips' | 'travel_visits' | 'travel_memories' | 'travel_itinerary'>) => {
        if (tableName === 'travel_trips') return supabase.from('travel_trips').delete().eq('id', row.id).eq('owner_id', userId).eq('updated_at', row.updated_at).select('id').single();
        if (tableName === 'travel_visits') return supabase.from('travel_visits').delete().eq('id', row.id).eq('owner_id', userId).eq('updated_at', row.updated_at).select('id').single();
        if (tableName === 'travel_memories') return supabase.from('travel_memories').delete().eq('id', row.id).eq('owner_id', userId).eq('updated_at', row.updated_at).select('id').single();
        return supabase.from('travel_itinerary').delete().eq('id', row.id).eq('owner_id', userId).eq('updated_at', row.updated_at).select('id').single();
      };
      const { data, error } = await runDelete(tables[table]);
      if (error || !data) throw new Error('Could not remove. Unlink dependent records first, or refresh if the record changed.');
      patchCache((prev) => ({
        ...prev,
        [table]: (prev[table] as JournalRows[K][]).filter((item) => item.id !== row.id),
      }));
      // Deleting a trip also deletes its packing list and private purpose.
      if (table === 'trips') await refreshPlanner();
      return false;
    });
  }, [mutateAsync, patchCache, refreshPlanner, userId]);

  const importItinerary = useCallback(async (rows: JournalDraft<TravelItinerary>[], leftOut: ImportLeftOut = NOTHING_LEFT_OUT) => {
    if (rows.length > 2000 || leftOut.decline.length > 2000 || (!rows.length && !leftOut.decline.length)) throw new Error('Choose between 1 and 2,000 rows.');
    try {
      await mutateAsync(async () => {
        if (!userId) throw new Error('Sign in as the owner to edit travel.');
        // Written before the journeys, so a retry after a failed insert still knows what was left out.
        if (leftOut.decline.length) {
          const { error } = await supabase
            .from('travel_import_declined')
            .upsert(leftOut.decline.map(source_key => ({ owner_id: userId, source_key })), { onConflict: 'owner_id,source_key', ignoreDuplicates: true });
          if (error) throw new Error('Import was not saved. Try again.');
        }
        // One key per request, six at a time: a CSV key holds commas, which an `in` list would split.
        for (let at = 0; at < leftOut.undecline.length; at += 6) {
          const results = await Promise.all(leftOut.undecline.slice(at, at + 6).map(key => supabase
            .from('travel_import_declined')
            .delete()
            .eq('owner_id', userId)
            .eq('source_key', key)));
          if (results.some(({ error }) => error)) throw new Error('Import was not saved. Try again.');
        }
        if (!rows.length) return false;
        // One statement: either the entire reviewed batch saves, or none does.
        const { error } = await supabase
          .from('travel_itinerary')
          .insert(rows.map(row => ({ ...row, owner_id: userId, is_public: false })));
        if (error) throw new Error('Import was not saved. Refresh and check for duplicate journeys before retrying.');
      });
    } finally {
      void client.invalidateQueries({ queryKey: ['travel-import-declined'] });
    }
  }, [mutateAsync, userId, client]);

  const enrichItinerary = useCallback(async (updates: { id: string; updated_at: string; patch: Partial<TravelItinerary> }[]) => {
    if (updates.length > 2000) throw new Error('Too many journeys.');
    const confirmedIds = new Set<string>();
    await mutateAsync(async () => {
      if (!userId) throw new Error('Sign in as the owner to edit travel.');
      let cursor = 0;
      let stopped = false;
      await Promise.all(
        Array.from({ length: Math.min(8, updates.length) }, async () => {
          while (cursor < updates.length && !stopped) {
            const { id, updated_at, patch } = updates[cursor++];
            const { data, error } = await supabase
              .from('travel_itinerary')
              .update(patch)
              .eq('id', id)
              .eq('owner_id', userId)
              .eq('updated_at', updated_at)
              .select('id').maybeSingle();
            if (error) stopped = true;
            else if (data) confirmedIds.add(data.id);
          }
        }),
      );
      // Recompute the preview from fresh timestamps before enabling a retry.
      await refresh();
      return false;
    });
    return {
      confirmedIds: [...confirmedIds],
      failedIds: updates.map(row => row.id).filter(id => !confirmedIds.has(id)),
    };
  }, [mutateAsync, userId, refresh]);

  const saveTrack = useCallback(async (row: TravelItinerary, track: { points: [number, number][]; distanceKm: number } | null) => {
    await mutateAsync(async () => {
      if (!userId) throw new Error('Sign in as the owner to edit travel.');
      const patch: PublicTables['travel_itinerary']['Update'] = {
        track_points: (track?.points ?? null) as unknown as Json | null,
        // The stored distance was the track's own, so it goes with it.
        distance_km: track?.distanceKm ?? null,
      };
      const { data, error } = await supabase
        .from('travel_itinerary')
        .update(patch)
        .eq('id', row.id)
        .eq('owner_id', userId)
        .eq('updated_at', row.updated_at)
        .select('*')
        .single();
      if (error || !data) throw new Error('Could not save track. Refresh if this record changed in another tab.');
      const saved = data as unknown as TravelItinerary;
      patchCache((prev) => ({
        ...prev,
        itinerary: prev.itinerary.map((item) => (item.id === saved.id ? saved : item)),
      }));
      return false;
    });
  }, [mutateAsync, patchCache, userId]);

  /** Publishes these flights and returns the ids that went public; `complete` is false if some could not. */
  const publishFlights = useCallback(async (flights: TravelItinerary[]) => {
    const published: string[] = [];
    let complete = true;
    await mutateAsync(async () => {
      if (!userId) throw new Error('Sign in as the owner to edit travel.');
      // Notes, a title or a trip may have changed in another tab since the button was drawn.
      const fresh = await client.fetchQuery({ ...travelJournalQuery(userId, isAdmin), staleTime: 0 });
      const wanted = new Set(flights.map(flight => flight.id));
      const ids = flightsToPublish(fresh.itinerary, fresh.trips).ready.map(flight => flight.id).filter(id => wanted.has(id));
      // A hundred at a time: the ids travel in the address, which has a length limit.
      for (let at = 0; at < ids.length && complete; at += 100) {
        const { data, error } = await supabase
          .from('travel_itinerary')
          .update({ is_public: true })
          .eq('owner_id', userId)
          .eq('kind', 'flight')
          .eq('status', 'completed')
          .in('id', ids.slice(at, at + 100))
          .select('id');
        if (error) complete = false;
        else published.push(...data.map(row => row.id));
      }
      // Each row has a new timestamp, and the old one would refuse its next edit.
      await refresh();
      return false;
    });
    return { published, complete };
  }, [client, isAdmin, mutateAsync, refresh, userId]);

  /** Makes completed flights private: all of them, or only those in `ids`. */
  const unpublishFlights = useCallback(async (ids?: string[]) => {
    await mutateAsync(async () => {
      if (!userId) throw new Error('Sign in as the owner to edit travel.');
      try {
        for (let at = 0; at < (ids?.length ?? 1); at += 100) {
          const update = supabase
            .from('travel_itinerary')
            .update({ is_public: false })
            .eq('owner_id', userId)
            .eq('kind', 'flight')
            .eq('is_public', true);
          const { error } = await (ids ? update.in('id', ids.slice(at, at + 100)) : update);
          if (error) throw new Error('Could not make every flight private. Try again.');
        }
      } finally {
        await refresh();
      }
      return false;
    });
  }, [mutateAsync, refresh, userId]);

  const restore = useCallback(async (backup: TravelBackup) => {
    await mutateAsync(async () => {
      const { error } = await supabase.rpc(backup.spots ? 'travel_restore_plan' : 'travel_restore', { payload: backup as unknown as Json });
      if (error) throw new Error('Restore was not saved. Existing records or missing photo files may conflict with this backup.');
    });
    if (backup.spots) await refreshPlanner();
  }, [mutateAsync, refreshPlanner]);

  // Read since the page opened. Rows kept from before, or a failed read, cannot say a record is missing.
  const checked = !isAuthLoading && query.isSuccess && query.isFetchedAfterMount && !query.isFetching;
  const { refetch } = query;
  const recheck = useCallback(() => { if (!isAuthLoading) void refetch({ cancelRefetch: false }); }, [isAuthLoading, refetch]);

  return useMemo(() => ({ checked, recheck, data: isAuthLoading ? EMPTY_JOURNAL : query.data ?? EMPTY_JOURNAL, loading: isAuthLoading || query.isLoading,
    error: query.error, busy: mutation.isPending, refresh, save, remove, importItinerary, enrichItinerary, saveTrack, publishFlights, unpublishFlights, restore }),
  [checked, recheck, isAuthLoading, query.data, query.isLoading, query.error, mutation.isPending, refresh, save, remove, importItinerary, enrichItinerary, saveTrack, publishFlights, unpublishFlights, restore]);
}

export type JournalController = ReturnType<typeof useTravelJournal>;

export interface ImportLeftOut { decline: string[]; undecline: string[] }
const NOTHING_LEFT_OUT: ImportLeftOut = { decline: [], undecline: [] };

/** Source keys the owner left out of an earlier import; read only while the import window is open. */
export function useTravelImportDeclined(enabled: boolean) {
  const { session, isAdmin } = useAuth();
  const userId = session?.user.id;
  const query = useQuery({
    queryKey: ['travel-import-declined', userId ?? 'none'] as const,
    enabled: enabled && !!userId && isAdmin,
    queryFn: async ({ signal }) => {
      const result = await selectAllPages<{ source_key: string }>(
        async (from, to) => {
          const { data, error, count } = await supabase
            .from('travel_import_declined')
            .select('source_key', { count: 'exact' })
            .order('source_key')
            .range(from, to)
            .abortSignal(signal);
          return { data, error, count };
        },
        row => row.source_key,
      );
      if (result.error) throw new Error('Flights left out before could not be loaded.');
      return new Set(result.data.map(row => row.source_key));
    },
  });
  const { refetch } = query;
  const retry = useCallback(() => { void refetch(); }, [refetch]);
  // While a retry runs, show the check as under way rather than still failed.
  return { keys: query.data, failed: query.isError && !query.isFetching, retry };
}
