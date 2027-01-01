import { useState, type CSSProperties } from 'react';
import { safeImageSrc } from '@/lib/safe-url';
import { shapeOf, surnameOf, type ShelfBook } from './shelf-shape';
import './shelf.css';

/** One book as an object: a spine cut from its own cover, the cover, and the page tops. Drawn only; what holds it names it. */
export function Book3D({ book, turned, onCoverError }: { book: ShelfBook; turned: boolean; onCoverError?: () => void }) {
  const { thick, tall, cloth, label, face, lines } = shapeOf(book);
  // By address, so a cover that is replaced is tried afresh.
  const [failed, setFailed] = useState<string[]>([]);
  const sources = (book.covers ?? []).flatMap((address) => safeImageSrc(address.replace(/^http:/, 'https:')) ?? []);
  const cover = sources.find((source) => !failed.includes(source));
  const picture = cover && { src: cover, alt: '', loading: 'lazy' as const, decoding: 'async' as const, draggable: false, onError: () => {
    setFailed((before) => [...before, cover]);
    if (cover === sources.at(-1)) onCoverError?.();
  } };

  return (
    <span
      aria-hidden="true"
      className="book"
      data-turned={turned}
      data-cloth={cloth}
      data-face={face}
      data-color={book.color}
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
