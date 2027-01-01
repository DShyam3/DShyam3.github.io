import { type QueryClient, type QueryKey, hashKey, queryOptions, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { selectAllPages } from '@/integrations/supabase/select-all-pages';
import { flushPublicQueryPersistence } from '@/lib/query-cache-persistence';
import { useToast } from '@/hooks/use-toast';

/** A value a PostgREST `.eq()` filter can be compared against. */
export type FilterValue = string | number | boolean | null;

/** A row on its way into the database, before the table is known. */
export type TableRowInput = Record<string, unknown>;

// The table name only exists as a string at runtime, so the generated
// per-table types cannot narrow anything in this hook. Drop to the untyped
// client once, here, rather than casting at every call site below.
const db = supabase as unknown as SupabaseClient;

/** Which rows of a table to read, and in what order. */
export interface TableReadOptions {
  /** PostgREST select list. Defaults to every column. */
  columns?: string;
  filter?: { column: string; value: FilterValue };
  orderBy?: { column: string; ascending?: boolean };
  /** At most this many rows, after ordering. */
  limit?: number;
  /** Full collections have an id and created_at, with no server-side filter or limit. */
  collection?: boolean;
}

/**
 * The read behind `useSupabaseTable`, as plain query options.
 *
 * Split out so a page's rows can be fetched before the page mounts
 * (`useSiteWarmup`) under exactly the key the page will read: built from the
 * same function, the two cannot disagree about the key and leave the warm-up
 * filling a cache entry nothing reads.
 */
export function supabaseTableQuery<T>(tableName: string, options?: TableReadOptions) {
  const columns = options?.columns ?? '*';

  return queryOptions({
    queryKey: [tableName, columns, options?.filter, options?.orderBy, options?.limit, options?.collection],
    queryFn: async () => {
      if (options?.collection && !options.limit && !options.filter) {
        const { data, error } = await selectAllPages<CollectionRecord>(
          (from, to) => db.from(tableName).select(columns, { count: 'exact' })
            .order(options.orderBy?.column ?? 'created_at', { ascending: options.orderBy?.ascending ?? false })
            .order('id').range(from, to)
            .overrideTypes<CollectionRecord[], { merge: false }>(),
          row => row.id,
        );
        if (error) throw error;
        return data as T[];
      }

      let q = db.from(tableName).select(columns);

      if (options?.filter) {
        q = q.eq(options.filter.column, options.filter.value);
      }

      // Every table this hook is pointed at has created_at, so it is the
      // default order. A caller that wants a different one says so.
      q = q.order(options?.orderBy?.column ?? 'created_at', {
        ascending: options?.orderBy?.ascending ?? false,
      });

      if (options?.limit) q = q.limit(options.limit);

      const { data, error } = await q;

      // No sort-error fallback. It used to catch 42703 and silently re-run the
      // whole query unordered, which turned a wrong sort column into a second
      // round trip and a quietly unsorted list instead of a visible failure.
      // Sort columns are declared per collection now, so a bad one is a bug to
      // surface, not to paper over.
      if (error) throw error;
      return data as T[];
    },
  });
}

type CollectionRecord = { id: string; created_at: string };

/** The list as a save starts, to hand to `patchCollection` when it lands. */
export const heldList = (client: QueryClient, queryKey: QueryKey) => client.getQueryCache().find({ queryKey, exact: true });

/**
 * Only complete, newest-first lists can be patched without guessing membership or rank. Signing out throws the
 * list away, so a save that lands after that reads again: patching would show a visitor the owner's row, draft or not.
 */
export async function patchCollection(
  client: QueryClient, queryKey: QueryKey, id: string, saved?: CollectionRecord, before = heldList(client, queryKey),
) {
  const exact = { queryKey, exact: true };
  const table = { queryKey: [queryKey[0]] };
  if (!client.getQueryData(queryKey) || before !== heldList(client, queryKey)) return client.invalidateQueries(table);
  await client.cancelQueries(exact);
  const updatedAt = client.getQueryState(queryKey)?.dataUpdatedAt;
  client.setQueryData<CollectionRecord[]>(queryKey, current => {
    if (!current) return;
    const rows = current.filter(row => row.id !== id);
    if (saved) {
      const index = rows.findIndex(row => row.created_at < saved.created_at ||
        (row.created_at === saved.created_at && row.id > id));
      rows.splice(index < 0 ? rows.length : index, 0, saved);
    }
    return rows;
  }, { updatedAt });
  const patched = hashKey(queryKey);
  await client.invalidateQueries({ ...table, predicate: query => query.queryHash !== patched });
}

export function useSupabaseTable<T>(
  tableName: string,
  options?: TableReadOptions & { primaryKey?: string },
) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const pk = options?.primaryKey || 'id';

  const read = supabaseTableQuery<T>(tableName, options);
  const query = useQuery(read);
  const held = () => heldList(queryClient, read.queryKey);
  const commit = async (before: ReturnType<typeof held>, id: string | number, row?: T) => {
    if (options?.collection && !options.filter && !options.limit && !options.orderBy) {
      await patchCollection(queryClient, read.queryKey, String(id), row as CollectionRecord | undefined, before);
    } else {
      await queryClient.invalidateQueries({ queryKey: options?.filter ? read.queryKey : [tableName] });
    }
    // Before the save counts as done: a reload before the next batch would show the old list as fresh.
    await flushPublicQueryPersistence(queryClient);
  };

  const addMutation = useMutation({
    mutationFn: async (newItem: TableRowInput) => {
      const { data, error } = await db
        .from(tableName)
        .insert(newItem)
        .select(options?.columns)
        .single();

      if (error || !data) throw error ?? new Error('Insert was not confirmed.');
      return data as T;
    },
    onMutate: held,
    onSuccess: async (row, _, before) => {
      await commit(before, (row as Record<string, string>)[pk], row);
      toast({ title: `${tableName.replace(/_/g, ' ')} updated!` });
    },
    onError: (error) => {
      console.error(error);
      toast({ title: 'Error adding item', variant: 'destructive' });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, updates }: { id: string | number; updates: Partial<T> }) => {
      const { data, error } = await db
        .from(tableName)
        .update(updates)
        .eq(pk, id)
        .select(options?.columns)
        .single();

      if (error || !data) throw error ?? new Error('Change was not confirmed.');
      return data as T;
    },
    onMutate: held,
    onSuccess: async (row, { id }, before) => {
      await commit(before, id, row);
      toast({ title: 'Item updated!' });
    },
    onError: (error) => {
      console.error(error);
      toast({ title: 'Error updating item', variant: 'destructive' });
    },
  });

  const removeMutation = useMutation({
    mutationFn: async (id: string | number) => {
      const { data, error } = await db
        .from(tableName)
        .delete()
        .eq(pk, id)
        .select(pk)
        .single();

      if (error || !data) throw error ?? new Error('Change was not confirmed.');
    },
    onMutate: held,
    onSuccess: async (_, id, before) => {
      await commit(before, id);
      toast({ title: 'Item removed' });
    },
    onError: (error) => {
      console.error(error);
      toast({ title: 'Error removing item', variant: 'destructive' });
    },
  });

  return {
    data: query.data || [],
    loading: query.isPending,
    error: query.error,
    addItem: addMutation.mutateAsync,
    updateItem: updateMutation.mutateAsync,
    removeItem: removeMutation.mutateAsync,
    refresh: () => queryClient.invalidateQueries({ queryKey: [tableName] }),
  };
}
