import type { ReactNode } from 'react';
import { Globe } from '@/components/ui/icons';
import { formatDayMonth } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { asWritten, CERTAINTY, certaintyLabel, type BeliefRow } from './belief';

/** The commonplace book: one ruled page, the wording on the left and its notes in the margin. */
export function BeliefBook({ children }: { children: ReactNode }) {
  return <ul className="mx-auto my-4 w-full max-w-4xl divide-y divide-border overflow-hidden rounded-2xl bg-card shadow-card">{children}</ul>;
}

/** A rule under each line of writing, whatever the text size. */
const RULED = 'bg-[linear-gradient(transparent_calc(1lh_-_1px),hsl(var(--border))_0)] [background-size:100%_1lh]';

/** How sure, as filled dots beside the word. */
function Certainty({ value }: { value: string | null }) {
  const step = CERTAINTY.findIndex((option) => option.key === value);
  if (step < 0) return null;
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden="true" className="inline-flex gap-1">
        {CERTAINTY.map((option, i) => (
          <span key={option.key} className={cn('size-2 rounded-full border border-primary', i <= step && 'bg-primary')} />
        ))}
      </span>
      {certaintyLabel(value)}
    </span>
  );
}

type Entry = Pick<BeliefRow, 'quote' | 'author' | 'why' | 'certainty'> & Partial<Pick<BeliefRow, 'worded_at' | 'is_public' | 'retired_at'>>;

/** One entry. Spans throughout: the owner's is the inside of a button. */
export function BeliefEntry({ belief, shortWhy }: { belief: Entry; shortWhy?: boolean }) {
  const { author, why, certainty, worded_at, is_public, retired_at } = belief;
  const date = retired_at ?? worded_at;
  return (
    <span className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_15rem]">
      <span className="block min-w-0 px-4 pt-4 sm:px-6 md:py-6">
        <span className={cn('block whitespace-pre-wrap font-serif text-lg leading-8 [overflow-wrap:anywhere]', RULED, retired_at && 'text-muted-foreground line-through')}>
          {asWritten(belief)}
        </span>
        {author && <span className="mt-2 block text-sm text-muted-foreground [overflow-wrap:anywhere]">— {author}</span>}
      </span>
      <span className="flex min-w-0 flex-col gap-2 px-4 pb-4 pt-2 text-sm text-muted-foreground md:border-l md:border-[hsl(var(--section-colour))] md:py-6">
        {(certainty || date || is_public) && (
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs leading-6">
            <Certainty value={certainty} />
            {date && <span>{retired_at ? 'Until ' : ''}{formatDayMonth(date, { withYear: true })}</span>}
            {is_public && <span className="inline-flex items-center gap-1"><Globe className="h-3.5 w-3.5" aria-hidden="true" />Public</span>}
          </span>
        )}
        {why && <span className={cn('block whitespace-pre-wrap leading-6 [overflow-wrap:anywhere]', shortWhy && 'line-clamp-3')}>{why}</span>}
      </span>
    </span>
  );
}
