import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { selectAllPages } from '@/integrations/supabase/select-all-pages';
import type { BookEntry, RecipeBook } from './cookbook-wall';

const BOOKS = ['recipe_books'];
const ENTRIES = ['recipe_book_entries'];

/** The books of the cookbook wall and what is in them. Public to read; only the owner's writes get through. */
export function useRecipeBooks() {
  const client = useQueryClient();
  const books = useQuery({
    queryKey: BOOKS,
    // One try more, then the wall says so.
    retry: 1,
    queryFn: async () => {
      const read = await selectAllPages<RecipeBook & { books: { title: string } | null }>(
        (from, to) => supabase.from('recipe_books').select('id, name, color, book_id, books(title)', { count: 'exact' })
          .order('created_at').order('id').range(from, to),
        (row) => row.id,
      );
      if (read.error) throw read.error;
      // A real book is called what Books calls it now, not what it was called when it was added.
      return read.data.map(({ books: record, ...book }): RecipeBook => ({ ...book, name: record?.title ?? book.name }));
    },
  });
  const entries = useQuery({
    queryKey: ENTRIES,
    retry: 1,
    queryFn: async () => {
      const read = await selectAllPages<BookEntry>(
        (from, to) => supabase.from('recipe_book_entries').select('recipe_id, recipe_book_id', { count: 'exact' })
          .order('recipe_book_id').order('recipe_id').range(from, to),
        (row) => `${row.recipe_book_id}/${row.recipe_id}`,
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
    await Promise.all([BOOKS, ENTRIES].map((queryKey) => client.invalidateQueries({ queryKey })));
    return !error;
  };

  return {
    books: books.data ?? [],
    entries: entries.data ?? [],
    // Not `isPending`, which stays true offline and would hide the recipes already here.
    loading: books.isLoading || entries.isLoading,
    /** False when either table could not be read, so nothing is offered for changing. */
    ready: !!books.data && !!entries.data,
    failed: (books.isError && !books.data) || (entries.isError && !entries.data),
    retry: () => Promise.all([books.refetch(), entries.refetch()]),
    /** Tried again with the same id, a book that did land is not added twice. */
    add: (book: RecipeBook) => write(supabase.from('recipe_books').upsert(book, { onConflict: 'id', ignoreDuplicates: true }), "Couldn't add the book"),
    // `single` fails a change that reached no row.
    update: (id: string, changes: Partial<Pick<RecipeBook, 'name' | 'color'>>) =>
      write(supabase.from('recipe_books').update(changes).eq('id', id).select('id').single(), "Couldn't save that"),
    remove: (id: string) => write(supabase.from('recipe_books').delete().eq('id', id).select('id').single(), "Couldn't delete the book"),
    put: (entry: BookEntry) =>
      write(supabase.from('recipe_book_entries').upsert(entry, { onConflict: 'recipe_id,recipe_book_id', ignoreDuplicates: true }), "Couldn't save that"),
    takeOut: ({ recipe_id, recipe_book_id }: BookEntry) =>
      write(supabase.from('recipe_book_entries').delete().eq('recipe_id', recipe_id).eq('recipe_book_id', recipe_book_id).select('recipe_id').single(), "Couldn't save that"),
  };
}
