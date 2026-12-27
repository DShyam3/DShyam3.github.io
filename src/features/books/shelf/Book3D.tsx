import { useState, type CSSProperties } from 'react';
import { safeImageSrc } from '@/lib/safe-url';
import { shapeOf, surnameOf, type ShelfBook } from './shelf-shape';
import './shelf.css';

/** One book as an object: a spine cut from its own cover, the cover, and the page tops. Drawn only; what holds it names it. */
export function Book3D({ book, turned, onCoverError }: { book: ShelfBook; turned: boolean; onCoverError?: (cover?: string) => void }) {
  const { thick, tall, cloth, label, face, lines } = shapeOf(book);
  // By address, so a cover that is replaced is tried afresh.
  const [failed, setFailed] = useState<string>();
  const source = safeImageSrc(book.cover?.replace(/^http:/, 'https:'));
  const cover = source === failed ? undefined : source;
  const picture = cover && { src: cover, alt: '', loading: 'lazy' as const, decoding: 'async' as const, draggable: false, onError: () => { setFailed(cover); onCoverError?.(book.cover); } };

  return (
    <span
      aria-hidden="true"
      className="book"
      data-turned={turned}
      data-cloth={cloth}
      data-face={face}
      style={{ '--thick': `${thick}rem`, '--tall': tall } as CSSProperties}
    >
      <span className="book-spine" data-label={cover ? label : undefined}>
        {picture && <img {...picture} />}
        <span className="book-words">
          <span className="book-title" data-lines={lines}>{book.title}</span>
          <span className="book-surname">{surnameOf(book.author)}</span>
        </span>
      </span>
      <span className="book-cover">
        {picture ? <img {...picture} /> : (
          <span className="book-printed">
            <span className="line-clamp-4">{book.title}</span>
            <span className="book-printed-author line-clamp-2">{book.author}</span>
          </span>
        )}
      </span>
      <span className="book-tops" />
    </span>
  );
}
