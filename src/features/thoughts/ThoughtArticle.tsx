import { useState, type ReactNode } from 'react';
import { PageImage, Paragraphs, RecordHeading } from '@/collections/components/record-page-parts';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatDateLong } from '@/lib/format-date';
import { publication } from '@/lib/published';
import type { ThoughtRow } from './thoughts';

/** A thought on its own page, set for reading. */
export function ThoughtArticle({ thought, category, onUpdate }: {
  thought: ThoughtRow;
  category: ReactNode;
  onUpdate?: (updates: Partial<ThoughtRow>) => Promise<unknown>;
}) {
  const [publishing, setPublishing] = useState(false);
  const state = publication(thought.published_at);
  const publish = async () => {
    setPublishing(true);
    try {
      await onUpdate?.({ published_at: new Date().toISOString() });
      // The button goes with the draft, so the focus goes to the name.
      document.querySelector<HTMLElement>('[data-record-heading]')?.focus({ preventScroll: true });
    } catch {
      // The save reports its own failure, and the button stays for another try.
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="mx-auto max-w-prose space-y-4 text-base">
      <header className="space-y-4">
        <RecordHeading>{thought.title}</RecordHeading>
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          {state !== 'published' && <Badge variant="secondary">{state === 'draft' ? 'Draft' : 'Scheduled'}</Badge>}
          {thought.published_at && <time dateTime={thought.published_at}>{formatDateLong(thought.published_at)}</time>}
          {thought.published_at && <span aria-hidden="true">·</span>}
          {category}
        </div>
        {onUpdate && state !== 'published' && (
          <Button className="min-h-11" disabled={publishing} onClick={() => void publish()}>Publish</Button>
        )}
      </header>
      {thought.image_url && <PageImage src={thought.image_url} alt="" canEdit={Boolean(onUpdate)} />}
      {/* With nothing written yet, the card's line is the piece. */}
      {(thought.body || thought.excerpt) && <Paragraphs text={thought.body || thought.excerpt!} />}
    </div>
  );
}
