import { useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ALL } from '@/collections/facets';
import { openRecord, recordIn } from '@/collections/record-address';
import type { CollectionViewContext } from '@/collections/types';
import { Skeleton } from '@/components/ui/skeleton';
import { booksCollection, type BookRow } from './books';
import { ReadingNow } from './ReadingNow';
import { Shelf } from './shelf/Shelf';
import { onShelf } from './shelf-book';

/** The Books page as a shelf: the book being read, then the spines the filters leave standing. */
export function BooksShelf({ items, allItems, loading, filters, setFilter, search }: CollectionViewContext<BookRow>) {
  const navigate = useNavigate();
  const { search: address } = useLocation();
  const asked = recordIn(address);
  const books = useMemo(() => items.map(onShelf), [items]);
  const open = (id: string) => openRecord(navigate, id);

  if (loading) {
    return <div className="space-y-8 py-4"><Skeleton className="h-52 rounded-2xl" /><Skeleton className="h-80 rounded-2xl" /></div>;
  }
  // While somebody looks for a book, or it stands on the shelf below, it is not shown up here as well.
  const looking = Boolean(search.trim()) || filters.genre !== ALL;
  const reading = looking || filters.category === 'reading' || filters.category === ALL ? [] : allItems.filter((book) => book.category === 'reading');
  const status = booksCollection.facets[0].options.find((option) => option.key === filters.category);
  return (
    <div className="space-y-4 py-2 lg:space-y-6">
      <ReadingNow books={reading} onOpen={open} onShowAll={() => setFilter('category', 'reading')} />
      {books.length
        // Another order starts at its first book, not wherever the last one in reach now stands.
        ? <Shelf key={new URLSearchParams(address).get('sort')} books={books} label={status?.label ?? 'All books'} startAt={asked} onOpen={open} />
        : <p className="py-12 text-center text-muted-foreground">{looking ? 'No books found. Try a different search or filter.' : 'No books on this shelf yet.'}</p>}
    </div>
  );
}
