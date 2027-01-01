import { useRef, useState } from 'react';
import { Star } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { toISODate } from '@/lib/finance/dates';
import { pressedTooSoon } from '@/lib/pressed-too-soon';
import { cn } from '@/lib/utils';
import type { ArticleRow } from './articles';
import { finishedLabel } from './reading';

/** When an opened article was finished, and for the owner the next step and the star. */
export function ArticleReading({ article, onUpdate }: {
  article: ArticleRow;
  onUpdate?: (updates: Partial<ArticleRow>) => unknown;
}) {
  const [saving, setSaving] = useState(false);
  const buttons = useRef<HTMLDivElement>(null);
  const finished = finishedLabel(article);

  const save = async (updates: Partial<ArticleRow>) => {
    if (saving) return;
    setSaving(true);
    try {
      await onUpdate?.(updates);
    } catch {
      // The table's own hook has said so.
    } finally {
      setSaving(false);
    }
  };
  /** The button pressed goes with its step, so its group keeps the focus. */
  const step = async (updates: Partial<ArticleRow>) => {
    if (pressedTooSoon()) return;
    await save(updates);
    buttons.current?.focus({ preventScroll: true });
  };
  const finish = () => void step({ status: 'finished', finished_on: toISODate(new Date()) });

  return (
    <>
      {finished && <p className="text-sm text-muted-foreground">{finished}</p>}
      {onUpdate && (
        <div ref={buttons} role="group" aria-label="Reading" tabIndex={-1} className="flex flex-wrap items-center gap-2 outline-none">
          {article.status === 'unread' && (
            <>
              <Button type="button" disabled={saving} onClick={() => void step({ status: 'reading' })}>Start reading</Button>
              <Button type="button" variant="outline" disabled={saving} onClick={finish}>Finished today</Button>
            </>
          )}
          {article.status === 'reading' && <Button type="button" disabled={saving} onClick={finish}>Finished today</Button>}
          <Button type="button" variant="ghost" aria-pressed={article.starred} aria-disabled={saving} className="aria-disabled:opacity-50" onClick={() => void save({ starred: !article.starred })}>
            <Star aria-hidden="true" className={cn(article.starred && 'fill-current text-primary')} />
            Star
          </Button>
        </div>
      )}
    </>
  );
}
