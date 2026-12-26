import type { BookRow } from './books';
import type { ShelfBook } from './shelf/shelf-shape';

export const onShelf = (book: BookRow): ShelfBook => ({
  id: book.id, title: book.title, author: book.author, cover: book.cover_url ?? undefined, pages: book.page_count,
});
