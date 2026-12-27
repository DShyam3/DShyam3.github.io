import { Button } from '@/components/ui/button';
import { ReadBar } from './BookProgress';
import type { BookRow } from './books';
import { Book3D } from './shelf/Book3D';
import { onShelf } from './shelf-book';

/** The book being read, before the shelf: the one started last, or added last. Others are a press away. */
export function ReadingNow({ books, onOpen, onShowAll }: { books: BookRow[]; onOpen: (id: string) => void; onShowAll: () => void }) {
  const [book, ...others] = [...books].sort((a, b) => (b.started_on ?? '').localeCompare(a.started_on ?? '') || b.created_at.localeCompare(a.created_at));
  if (!book) return null;
  return (
    <section aria-label="Reading now" className="space-y-2">
      <div data-record={book.id}>
        <button type="button" role="button" onClick={() => onOpen(book.id)} aria-label={[book.title, book.author, book.current_page !== null && `page ${book.current_page}${book.page_count ? ` of ${book.page_count}` : ''}`].filter(Boolean).join(', ')} className="reading-now t-press">
          <span className="book-stand"><Book3D book={onShelf(book)} turned /></span>
          <span className="min-w-0 space-y-2">
            <span className="readout-label block">Reading now</span>
            <span className="shelf-title line-clamp-3 !min-h-0 sm:line-clamp-2">{book.title}</span>
            <span className="line-clamp-2 text-sm text-muted-foreground">{book.author}</span>
            <ReadBar book={book} />
            {book.current_page !== null && (
              <span className="block text-sm tabular-nums">Page {book.current_page}{book.page_count && ` of ${book.page_count}`}</span>
            )}
          </span>
        </button>
      </div>
      {others.length > 0 && <Button variant="ghost" size="sm" onClick={onShowAll}>{others.length} more being read</Button>}
    </section>
  );
}
