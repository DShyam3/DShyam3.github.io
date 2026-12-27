import { supabase } from '@/integrations/supabase/client';
import type { BookRow } from './books';
import type { ShelfBook } from './shelf/shelf-shape';

/** Our own copy of the cover first: it is small, close by, and does not move. */
const coversOf = ({ cover_path, cover_url }: BookRow) => [
  ...(cover_path ? [supabase.storage.from('book-covers').getPublicUrl(cover_path).data.publicUrl] : []),
  ...(cover_url ? [cover_url] : []),
];

export const onShelf = (book: BookRow): ShelfBook => ({
  id: book.id, title: book.title, author: book.author, covers: coversOf(book), pages: book.page_count,
});
