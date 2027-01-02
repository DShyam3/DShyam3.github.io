import { queryOptions } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { selectAllPages } from '@/integrations/supabase/select-all-pages';

/** What the box takes. The table allows more, so that two joined shows can keep both. */
export const NOTE_MAX = 140;

/** A film and a series can share an id, so the kind goes in front. */
export const noteKey = (kind: 'movie' | 'show', titleId: string | number) => `${kind}:${titleId}`;

/** Owner only: enable it for the admin alone. The key is not one that is kept on the device. */
export const notesQuery = queryOptions({
  queryKey: ['watchlist', 'notes'],
  queryFn: async (): Promise<Record<string, string>> => {
    const read = await selectAllPages((from, to) => supabase
      .from('watchlist_notes')
      .select('id, movie_id, tv_show_id, note', { count: 'exact' })
      .order('id', { ascending: true })
      .range(from, to), (row) => String(row.id));
    if (read.error) throw read.error;
    return Object.fromEntries(read.data.map((row) => [
      row.movie_id === null ? noteKey('show', row.tv_show_id!) : noteKey('movie', row.movie_id),
      row.note,
    ]));
  },
});

/** One line whatever was pasted; nothing typed takes the note away. */
export const cleanNote = (typed: string): string | null => typed.replace(/\s+/g, ' ').trim() || null;

export async function saveNote(kind: 'movie' | 'show', titleId: string, note: string | null): Promise<void> {
  const column = kind === 'movie' ? 'movie_id' : 'tv_show_id';
  const { error } = note === null
    ? await supabase.from('watchlist_notes').delete().eq(column, Number(titleId))
    : await supabase.from('watchlist_notes').upsert(
      { ...(kind === 'movie' ? { movie_id: Number(titleId) } : { tv_show_id: Number(titleId) }), note, updated_at: new Date().toISOString() },
      { onConflict: column },
    );
  if (error) throw error;
}
