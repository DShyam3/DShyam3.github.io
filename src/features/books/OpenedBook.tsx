import { useState } from 'react';
import type { BookRow } from './books';
import { Book3D } from './shelf/Book3D';
import { onShelf } from './shelf-book';

/** The book beside its details. Whoever can replace a cover that has stopped loading is told so. */
export function OpenedBook({ book, canEdit }: { book: BookRow; canEdit: boolean }) {
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <>
      <span className="book-stand book-stand-open"><Book3D book={onShelf(book)} turned onCoverError={() => setBroken(book.cover_url)} /></span>
      {canEdit && broken && broken === book.cover_url && <p className="text-center text-xs text-destructive">Cover no longer loads. Edit to replace it.</p>}
    </>
  );
}
