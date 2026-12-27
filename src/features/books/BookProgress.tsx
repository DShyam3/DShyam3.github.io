import { useId, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toISODate } from '@/lib/finance/dates';
import type { BookRow } from './books';
import { pageError, readingDates, readPercent } from './progress';

export function ReadBar({ book }: { book: Pick<BookRow, 'current_page' | 'page_count'> }) {
  const percent = readPercent(book);
  if (percent === null) return null;
  return (
    <div role="progressbar" aria-label="Read" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={`Page ${book.current_page} of ${book.page_count}`} className="h-2 w-full overflow-hidden rounded-full bg-muted">
      <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
    </div>
  );
}

/** Where the reader is in an opened book, and for the owner the one next step: start it, move the page, finish it. */
export function BookProgress({ book, onUpdate }: {
  book: BookRow;
  onUpdate?: (updates: Partial<BookRow>) => unknown;
}) {
  const id = useId();
  const saved = book.current_page?.toString() ?? '';
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const page = typed ?? saved;
  const dates = readingDates(book);
  const reading = book.category === 'reading';

  const save = async (updates: Partial<BookRow>) => {
    if (saving) return;
    setSaving(true);
    try {
      await onUpdate?.(updates);
      setTyped(null);
    } catch {
      // The table's own hook has said so; what was typed stays.
    } finally {
      setSaving(false);
    }
  };
  const savePage = (event: FormEvent) => {
    event.preventDefault();
    // Enter in a box nobody changed: this tab may be old, and its page behind the saved one.
    if (page === saved) return;
    const wrong = pageError(page, book.page_count);
    setError(wrong);
    if (!wrong) void save({ current_page: Number(page) });
  };
  const today = () => toISODate(new Date());

  if (!reading) {
    const waiting = book.category === 'future' || book.category === 'wishlist';
    if (onUpdate && waiting) {
      // Started before and put back: the day it was started stays.
      return book.started_on
        ? <Button type="button" size="sm" disabled={saving} onClick={() => void save({ category: 'reading' })}>Carry on reading</Button>
        : <Button type="button" size="sm" disabled={saving} onClick={() => void save({ category: 'reading', started_on: today() })}>Start today</Button>;
    }
    return dates ? <p className="text-sm text-muted-foreground">{dates}</p> : null;
  }

  return (
    <div className="space-y-2">
      <ReadBar book={book} />
      {onUpdate ? (
        <form onSubmit={savePage} noValidate className="flex flex-wrap items-center gap-2">
          <Label htmlFor={id}>Page</Label>
          <Input
            id={id}
            inputMode="numeric"
            autoComplete="off"
            value={page}
            onChange={(event) => { setTyped(event.target.value); setError(null); }}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${id}-error` : undefined}
            className="w-20 text-center tabular-nums"
          />
          {book.page_count && <span className="text-sm text-muted-foreground">of {book.page_count}</span>}
          {page !== saved && <Button type="submit" size="sm" disabled={saving}>Save</Button>}
          <Button type="button" variant="outline" size="sm" className="ml-auto" disabled={saving} onClick={() => void save({ category: 'completed', finished_on: today() })}>Finished today</Button>
          {error && <p id={`${id}-error`} role="alert" className="w-full text-xs text-destructive">{error}</p>}
        </form>
      ) : book.current_page !== null && (
        <p className="text-sm">Page {book.current_page}{book.page_count && ` of ${book.page_count}`}</p>
      )}
      {dates && <p className="text-sm text-muted-foreground">{dates}</p>}
    </div>
  );
}
