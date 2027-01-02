import { queryOptions } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { stripTrailingYear, type OrderEntryInput } from './franchise';
import { tmdbIdsOf } from './title-ref';
import type { WatchlistItem } from './watchlist-types';

/** An entry as stored: the pure `OrderEntryInput` plus its row id. */
export interface StoredEntry extends OrderEntryInput {
  entryId: number;
}

/** A franchise's watch order, or one of the owner's own lists. */
export type OrderKind = 'order' | 'list';

export interface StoredOrder {
  id: number;
  kind: OrderKind;
  name: string;
  description: string | null;
  tmdbCollectionId: number | null;
  entries: StoredEntry[];
}

export const VIEWING_ORDERS_SELECT =
  'id, name, description, tmdb_collection_id, entries:viewing_order_entries(id, media_type, tmdb_id, title, release_date, poster, note, position)';

const readOrders = async (kind: OrderKind): Promise<StoredOrder[]> => {
  const { data, error } = await supabase
    .from('viewing_orders')
    .select(VIEWING_ORDERS_SELECT)
    .eq('kind', kind)
    .order('created_at', { ascending: true })
    .order('position', { referencedTable: 'viewing_order_entries', ascending: true })
    .order('id', { referencedTable: 'viewing_order_entries', ascending: true });
  if (error) throw error;
  return (data ?? []).map((order) => ({
    id: order.id,
    kind,
    name: order.name,
    description: order.description,
    tmdbCollectionId: order.tmdb_collection_id,
    entries: (order.entries ?? []).map((e) => ({
      entryId: e.id,
      key: `${e.media_type}:${e.tmdb_id}`,
      mediaType: e.media_type === 'tv' ? 'tv' : 'movie',
      tmdbId: e.tmdb_id,
      title: e.title,
      releaseDate: e.release_date,
      poster: e.poster,
      note: e.note,
    })),
  }));
};

export const viewingOrdersQueryOptions = queryOptions({
  queryKey: ['watchlist', 'viewing-orders'],
  queryFn: () => readOrders('order'),
  retry: false,
});

/** Owner only: enable it for the admin alone. The key is not one that is kept on the device. */
export const listsQuery = queryOptions({
  queryKey: ['watchlist', 'lists'],
  queryFn: () => readOrders('list'),
  retry: false,
});

/** A library title as an entry of a list, or null for one TMDB does not know. */
export function entryForItem(item: WatchlistItem): OrderEntryInput | null {
  if (item.tmdb_id == null || (item.category !== 'Movies' && item.category !== 'TV Shows')) return null;
  const mediaType = item.category === 'TV Shows' ? 'tv' : 'movie';
  return {
    key: `${mediaType}:${item.tmdb_id}`,
    mediaType,
    tmdbId: item.tmdb_id,
    // The library writes the year into the name; an entry has its own date.
    title: stripTrailingYear(item.title).slice(0, 300),
    releaseDate: item.release_date?.slice(0, 10) || null,
    poster: item.image_url || null,
  };
}

/** The entries a list holds for a library title: one for each of the shows joined to it that is there. */
export function entriesHolding(list: StoredOrder, item: WatchlistItem): StoredEntry[] {
  const mediaType = item.category === 'TV Shows' ? 'tv' : 'movie';
  const ids = tmdbIdsOf(item);
  return list.entries.filter((entry) => entry.mediaType === mediaType && ids.includes(entry.tmdbId));
}

const entryRow = (orderId: number, entry: OrderEntryInput, position: number) => ({
  order_id: orderId,
  position,
  media_type: entry.mediaType,
  tmdb_id: entry.tmdbId,
  title: entry.title,
  release_date: entry.releaseDate,
  poster: entry.poster,
  note: entry.note?.trim() || null,
});

export async function createOrder(input: {
  name: string;
  kind?: OrderKind;
  description?: string;
  tmdbCollectionId?: number;
  entries?: OrderEntryInput[];
}): Promise<number> {
  const { data, error } = await supabase
    .from('viewing_orders')
    .insert({
      name: input.name.trim(),
      kind: input.kind ?? 'order',
      description: input.description?.trim() || null,
      tmdb_collection_id: input.tmdbCollectionId ?? null,
    })
    .select('id')
    .single();
  if (error) throw error;
  const entries = input.entries ?? [];
  if (entries.length > 0) {
    const { error: entriesError } = await supabase
      .from('viewing_order_entries')
      .insert(entries.map((entry, i) => entryRow(data.id, entry, i + 1)));
    if (entriesError) {
      // Do not leave an empty order behind a half-saved series.
      const { error: rollbackError } = await supabase.from('viewing_orders').delete().eq('id', data.id);
      if (rollbackError) {
        throw new Error(`${entriesError.message}; the empty order could not be removed: ${rollbackError.message}`);
      }
      throw entriesError;
    }
  }
  return data.id;
}

export async function renameOrder(orderId: number, name: string) {
  const { error } = await supabase
    .from('viewing_orders')
    .update({ name: name.trim() })
    .eq('id', orderId);
  if (error) throw error;
}

export async function deleteOrder(orderId: number) {
  const { error } = await supabase.from('viewing_orders').delete().eq('id', orderId);
  if (error) throw error;
}

export async function addEntry(orderId: number, entry: OrderEntryInput) {
  const { data: last, error: readError } = await supabase
    .from('viewing_order_entries')
    .select('position')
    .eq('order_id', orderId)
    .order('position', { ascending: false })
    .limit(1);
  if (readError) throw readError;
  const position = (last?.[0]?.position ?? 0) + 1;
  const { error } = await supabase
    .from('viewing_order_entries')
    .insert(entryRow(orderId, entry, position));
  if (error) throw error;
}

export async function removeEntry(...entryIds: number[]) {
  const { error } = await supabase.from('viewing_order_entries').delete().in('id', entryIds);
  if (error) throw error;
}

export async function updateEntryNote(entryId: number, note: string) {
  const { error } = await supabase
    .from('viewing_order_entries')
    .update({ note: note.trim() || null })
    .eq('id', entryId);
  if (error) throw error;
}

/** The ids with the one at `from` moved to `to`; the input is not changed. */
export function reorderedIds(entryIds: number[], from: number, to: number): number[] {
  const next = [...entryIds];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/** `entryIds` is the order's full current id list, in position order. */
export async function moveEntry(orderId: number, entryIds: number[], from: number, to: number) {
  if (from === to || from < 0 || to < 0 || from >= entryIds.length || to >= entryIds.length) return;
  const { error } = await supabase.rpc('reorder_viewing_order', {
    p_order_id: orderId,
    p_entry_ids: reorderedIds(entryIds, from, to),
  });
  if (error) throw error;
}
