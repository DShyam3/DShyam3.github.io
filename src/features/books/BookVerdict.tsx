import { useState, type FormEvent, type MouseEvent } from 'react';
import { Star } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { TAKEAWAY_MAX } from './book-form';
import type { BookRow } from './books';

const STARS = [1, 2, 3, 4, 5];
const starClass = (on: boolean) => cn(on ? 'fill-current text-primary' : 'text-muted-foreground');

/** What the reader made of a finished book: stars out of five and a few lines, both optional. */
export function BookVerdict({ book, onUpdate }: {
  book: BookRow;
  onUpdate?: (updates: Partial<BookRow>) => unknown;
}) {
  /** The takeaway being written, or null while the box is closed. */
  const [typed, setTyped] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { rating, takeaway } = book;

  if (book.category !== 'completed') return null;

  const text = takeaway && <p className="whitespace-pre-wrap break-words text-sm">{takeaway}</p>;

  if (!onUpdate) {
    if (!rating && !takeaway) return null;
    return (
      <div className="space-y-2">
        {rating && (
          <div role="img" aria-label={`Rated ${rating} of 5`} className="flex gap-1">
            {STARS.map((star) => <Star key={star} aria-hidden="true" className={cn('h-5 w-5', starClass(star <= rating))} />)}
          </div>
        )}
        {text}
      </div>
    );
  }

  const save = async (updates: Partial<BookRow>) => {
    if (saving) return false;
    setSaving(true);
    try {
      await onUpdate(updates);
      return true;
    } catch {
      // The table's own hook has said so; what was typed stays.
      return false;
    } finally {
      setSaving(false);
    }
  };

  const rate = (event: MouseEvent, star: number) => {
    // The second click of a double click would clear what the first one set.
    if (event.detail > 1) return;
    void save({ rating: rating === star ? null : star });
  };
  const saveTakeaway = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget.parentElement;
    const next = typed?.trim() || null;
    if (next !== takeaway && !(await save({ takeaway: next }))) return;
    setTyped(null);
    // The box goes, so what holds it keeps the focus.
    form?.focus({ preventScroll: true });
  };

  return (
    <div tabIndex={-1} className="space-y-2 outline-none">
      <div role="group" aria-label="Rating" aria-busy={saving} className="-ml-3 flex">
        {STARS.map((star) => (
          <Button
            key={star}
            type="button"
            variant="ghost"
            size="icon"
            aria-pressed={rating === star}
            aria-label={`${star} of 5`}
            className="[&_svg]:size-5 motion-reduce:transition-none motion-reduce:active:scale-100"
            onClick={(event) => rate(event, star)}
          >
            <Star aria-hidden="true" className={starClass(star <= (rating ?? 0))} />
          </Button>
        ))}
      </div>
      {typed !== null ? (
        <form onSubmit={saveTakeaway} className="space-y-2">
          <Textarea
            aria-label="Takeaway"
            autoFocus
            rows={3}
            maxLength={TAKEAWAY_MAX}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
          <Button type="submit" disabled={saving}>Save</Button>
        </form>
      ) : (
        <>
          {text}
          <Button type="button" variant="ghost" className="-ml-4 text-muted-foreground" aria-label={takeaway ? 'Edit takeaway' : undefined} onClick={() => setTyped(takeaway ?? '')}>
            {takeaway ? 'Edit' : 'Add a takeaway'}
          </Button>
        </>
      )}
    </div>
  );
}
