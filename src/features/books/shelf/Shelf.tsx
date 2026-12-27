import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { useMediaQuery } from '@/hooks/use-media-query';
import { Book3D } from './Book3D';
import { bookAt, progressOf, shapeOf, type ShelfBook } from './shelf-shape';

type Side = 'before' | 'here' | 'after';

interface ShelfProps {
  books: ShelfBook[];
  /** Read out as the name of the shelf, e.g. "Completed". */
  label: string;
  /** The book to start at, when the page was opened on one. */
  startAt?: string | null;
  onOpen: (id: string) => void;
}

/**
 * Books side by side by their spines. The one in reach turns to show its cover: under the pointer with a mouse,
 * by scrolling or a tap with a finger, by the arrow keys. A press on a cover opens the book. With reduced motion
 * nothing turns, and a press on a spine opens it.
 */
export function Shelf({ books, label, startAt, onOpen }: ShelfProps) {
  const still = useMediaQuery('(prefers-reduced-motion: reduce)');
  const scroller = useRef<HTMLDivElement>(null);
  const [reached, reach] = useState(startAt ?? null);
  const found = books.findIndex((book) => book.id === reached);
  // One book gone, deleted or moved to another shelf, leaves the place to its neighbour. Another shelf starts at its first.
  const ids = books.map((book) => book.id).join();
  const last = useRef({ at: 0, ids: '' });
  const oneGone = () => last.current.ids.split(',').filter((_, index) => index !== last.current.at).join() === ids;
  const at = found >= 0 ? found : books.length && oneGone() ? Math.min(last.current.at, books.length - 1) : 0;
  const widths = useMemo(() => books.map((book) => shapeOf(book).thick), [books]);

  // Which one is in reach is the pointer's to say with a mouse, and the scroll's otherwise.
  const mouse = useRef(false);
  // While the shelf slides to a book by itself, the ones it passes are not chosen.
  const sliding = useRef<number>();
  const letGo = useCallback(() => { window.clearTimeout(sliding.current); sliding.current = undefined; }, []);
  const hold = useCallback(() => { window.clearTimeout(sliding.current); sliding.current = window.setTimeout(letGo, 200); }, [letGo]);

  const slideTo = useCallback((index: number, behavior: ScrollBehavior) => {
    const box = scroller.current;
    if (!box) return;
    hold();
    box.scrollTo({ left: progressOf(index, widths) * (box.scrollWidth - box.clientWidth), behavior });
  }, [widths, hold]);

  const place = useRef(() => {});
  place.current = () => {
    if (books[at]) reach(books[at].id);
    slideTo(at, 'instant');
  };
  // Other books stand here now: a filter, or the first ones to arrive.
  useLayoutEffect(() => { place.current(); return letGo; }, [ids, letGo]);
  useLayoutEffect(() => { last.current = { at, ids }; });

  // A book more than a screen away is not drawn: two hundred of them made every frame of a scroll slow.
  useEffect(() => {
    const root = scroller.current;
    if (!root || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) target.toggleAttribute('data-far', !isIntersecting);
    }, { root, rootMargin: '0px 100%' });
    root.querySelectorAll('.shelf-slot').forEach((slot) => observer.observe(slot));
    return () => observer.disconnect();
  }, [ids]);

  const onScroll = () => {
    if (sliding.current !== undefined) return hold();
    const box = scroller.current;
    if (!box || mouse.current) return;
    const room = box.scrollWidth - box.clientWidth;
    if (room > 0) reach(books[bookAt(box.scrollLeft / room, widths)].id);
  };
  const pointer = (event: PointerEvent) => { mouse.current = event.pointerType === 'mouse'; };

  const onKeyDown = (event: KeyboardEvent) => {
    // With another key held it is the browser's: Alt or Command with the left arrow is Back.
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const next = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: books.length - 1 }[event.key];
    if (next === undefined || !books[next]) return;
    event.preventDefault();
    reach(books[next].id);
    slideTo(next, still ? 'instant' : 'smooth');
    scroller.current?.querySelectorAll('button')[next]?.focus({ preventScroll: true });
  };

  const press = useRef<(event: MouseEvent, index: number) => void>(() => {});
  press.current = (event, index) => {
    // A keyboard or a screen reader presses with no pointer, and means the book it has named.
    if (still || index === at || event.detail === 0) return onOpen(books[index].id);
    reach(books[index].id);
    slideTo(index, 'smooth');
  };
  const onPress = useCallback((event: MouseEvent, index: number) => press.current(event, index), []);
  // A shelf that slides by itself moves books under a mouse at rest. That is not pointing at them.
  const onPoint = useCallback((event: PointerEvent, id: string) => {
    if (event.pointerType === 'mouse' && sliding.current === undefined) reach(id);
  }, []);

  if (!books.length) return null;
  const here = books[at];
  return (
    <section aria-label={`${label}, ${books.length} ${books.length === 1 ? 'book' : 'books'}`} className="shelf">
      {!still && (
        // Each book is named by its own button; this is the same words for the eye.
        <div aria-hidden="true" className="shelf-caption">
          <p className="shelf-title line-clamp-2 sm:line-clamp-1">{here.title}</p>
          <p className="flex items-baseline justify-between gap-4 text-sm text-muted-foreground">
            <span className="truncate">{here.author}</span>
            {books.length > 1 && <span className="shrink-0 text-xs tabular-nums">[ {at + 1} / {books.length} ]</span>}
          </p>
        </div>
      )}
      <div ref={scroller} data-scroll-x className="shelf-scroll app-scroll" onScroll={onScroll} onPointerDown={pointer} onPointerCancel={letGo} onPointerMove={pointer} onWheel={letGo} onKeyDown={onKeyDown}>
        <ul className="shelf-row">
          {books.map((book, index) => (
            <Slot key={book.id} book={book} index={index} side={index < at ? 'before' : index > at ? 'after' : 'here'} still={still} onPress={onPress} onPoint={onPoint} onFocused={reach} />
          ))}
        </ul>
      </div>
    </section>
  );
}

const Slot = memo(function Slot({ book, index, side, still, onPress, onPoint, onFocused }: {
  book: ShelfBook;
  index: number;
  side: Side;
  still: boolean;
  onPress: (event: MouseEvent, index: number) => void;
  onPoint: (event: PointerEvent, id: string) => void;
  onFocused: (id: string) => void;
}) {
  return (
    <li data-record={book.id} className="shelf-slot" data-side={side} data-leans={index > 0 && shapeOf(book).leans}>
      <button
        type="button"
        // Said out loud for OpenRecord, which gives the focus back to a [role=button].
        role="button"
        className="shelf-book"
        aria-label={book.author ? `${book.title}, ${book.author}` : book.title}
        tabIndex={side === 'here' ? 0 : -1}
        onClick={(event) => onPress(event, index)}
        onPointerEnter={(event) => onPoint(event, book.id)}
        onPointerMove={(event) => onPoint(event, book.id)}
        onFocus={(event) => { if (event.target.matches(':focus-visible')) onFocused(book.id); }}
      >
        <Book3D book={book} turned={side === 'here' && !still} />
      </button>
    </li>
  );
});
