import { Fragment, useLayoutEffect, useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import { formatRuntime } from '@/features/watchlist/watchlist-utils';
import { PersonFilmographyDialog } from '@/features/watchlist/components/PersonFilmographyDialog';
import type { WatchlistItem } from '@/features/watchlist/useWatchlist';

/**
 * Fragments the detail dialog renders twice -- once in its mobile layout and
 * once in its desktop one. They were copy-pasted, differing only in padding
 * and margin, so each was a place a fix could be applied to one half.
 */

/**
 * Neutral like the status pills in watchlist-utils, and for the same reason:
 * a green "Returning Series" next to a green "Watched" next to an amber
 * countdown read as three unrelated signals. Only a cancellation is coloured,
 * and it uses the theme's destructive token rather than a raw Tailwind red.
 */
const SERIES_STATUS_COLOURS: Record<string, string> = {
  'Returning Series': 'bg-secondary text-muted-foreground',
  'In Production':
    'bg-transparent text-muted-foreground ring-1 ring-inset ring-border',
  Ended: 'bg-secondary text-muted-foreground',
  // TMDB returns the US spelling; the British one is kept for rows stored
  // before that was noticed. Both layouts previously only matched
  // 'Cancelled', so a show TMDB had marked 'Canceled' rendered with no
  // colour at all.
  Canceled: 'bg-destructive/10 text-destructive',
  Cancelled: 'bg-destructive/10 text-destructive',
};

export function SeriesStatusPill({
  status,
  className,
}: {
  status: NonNullable<WatchlistItem['series_status']>;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full text-xs font-medium',
        SERIES_STATUS_COLOURS[status],
        className,
      )}
    >
      {status}
    </span>
  );
}

export function RuntimeRow({
  runtime,
  className,
  iconClassName,
}: {
  runtime: number;
  className?: string;
  iconClassName?: string;
}) {
  return (
    <div className={cn('flex items-center gap-2 text-sm', className)}>
      <Clock className={cn('h-4 w-4', iconClassName)} />
      <span>{formatRuntime(runtime)}</span>
    </div>
  );
}

/**
 * A synopsis held to four lines in a box that is four lines tall from the
 * first paint, loading or not, so a season's longer synopsis or a late load
 * never moves the controls below it. `Read more` sits over the last line;
 * only the reader's own click changes the height. Sized in `em`, so the box
 * grows with the text when it is enlarged.
 */
export function DetailSynopsis({ text, loading }: { text?: string; loading: boolean }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [clipped, setClipped] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || expanded) return;
    const measure = () => setClipped(el.scrollHeight > el.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [text, expanded]);

  if (loading && !text) {
    return (
      <div aria-hidden="true" className="flex min-h-[6.5em] flex-col justify-around py-[0.3em]">
        {['w-full', 'w-full', 'w-11/12', 'w-2/3'].map((width, index) => (
          <Skeleton key={index} className={cn('h-[0.75em]', width)} />
        ))}
      </div>
    );
  }
  return (
    <div className="relative">
      <p
        ref={ref}
        className={cn('min-h-[6.5em] leading-relaxed text-muted-foreground', !expanded && 'line-clamp-4')}
      >
        {text}
      </p>
      {clipped || expanded ? (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((open) => !open)}
          className={cn(
            "cursor-pointer rounded font-medium text-foreground underline decoration-border underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(hover:hover)_and_(pointer:fine)]:hover:decoration-foreground [@media(pointer:coarse)]:before:absolute [@media(pointer:coarse)]:before:-inset-y-3 [@media(pointer:coarse)]:before:-inset-x-2 [@media(pointer:coarse)]:before:content-['']",
            expanded
              ? 'relative mt-1 leading-relaxed'
              : 'absolute bottom-0 right-0 bg-popover pl-1 leading-relaxed shadow-[-1.5em_0_1em_hsl(var(--popover))]',
          )}
        >
          {expanded ? 'Show less' : 'Read more'}
        </button>
      ) : null}
    </div>
  );
}

function ClickableNameList({
  names,
  onSelect,
  max = 3,
}: {
  names: string[];
  onSelect: (name: string) => void;
  max?: number;
}) {
  const shown = names.slice(0, max);
  const remaining = names.length - shown.length;

  return (
    <>
      {shown.map((name, index) => {
        const isLastShown = index === shown.length - 1;
        const separator =
          index === 0
            ? ''
            : isLastShown && remaining === 0
              ? ' and '
              : ', ';
        return (
          <Fragment key={name}>
            {separator}
            <button
              type="button"
              onClick={() => onSelect(name)}
              className="underline decoration-border underline-offset-4 hover:decoration-foreground transition-colors text-left"
            >
              {name}
            </button>
          </Fragment>
        );
      })}
      {remaining > 0 ? ` and ${remaining} more` : null}
    </>
  );
}

/** CreditsList's column layout while its names load: the same two blocks, no text. */
export function CreditsPlaceholder({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn('space-y-3', className)}>
      <div className="space-y-1">
        <Skeleton className="h-2.5 w-16" />
        <Skeleton className="h-3 w-28" />
      </div>
      <div className="space-y-1">
        <Skeleton className="h-2.5 w-14" />
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-3 w-28" />
        <Skeleton className="h-3 w-20" />
      </div>
    </div>
  );
}

/** "Directed by" / "Created by" and "Starring" rows. Renders nothing when both lists are empty. */
export function CreditsList({
  kind,
  leads,
  cast,
  layout = 'inline',
  className,
}: {
  kind: 'movie' | 'tv';
  leads?: string[];
  cast?: string[];
  layout?: 'inline' | 'column';
  className?: string;
}) {
  const [selectedPerson, setSelectedPerson] = useState<string | null>(null);
  const hasLeads = !!leads?.length;
  const hasCast = !!cast?.length;
  if (!hasLeads && !hasCast) return null;
  return (
    <>
      {layout === 'column' ? (
        <div className={cn('space-y-3 text-xs', className)}>
          {hasLeads && leads ? (
            <div className="space-y-1">
              <div className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                {kind === 'tv' ? 'Created by' : 'Directed by'}
              </div>
              <ul className="space-y-1">
                {leads.slice(0, 3).map((name) => (
                  <li key={name}>
                    <button
                      type="button"
                      onClick={() => setSelectedPerson(name)}
                      className="cursor-pointer text-left leading-snug text-foreground underline decoration-border/70 underline-offset-4 transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {name}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {hasCast && cast ? (
            <div className="space-y-1">
              <div className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                Starring
              </div>
              <ul className="space-y-1">
                {/* Three, as the library stores: a season's longer cast
                    swapping in must not add a line. */}
                {cast.slice(0, 3).map((name) => (
                  <li key={name}>
                    <button
                      type="button"
                      onClick={() => setSelectedPerson(name)}
                      className="cursor-pointer text-left leading-snug text-foreground underline decoration-border/70 underline-offset-4 transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {name}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : (
        <dl className={cn('grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm', className)}>
          {hasLeads && leads ? (
            <>
              <dt className="text-muted-foreground">{kind === 'tv' ? 'Created by' : 'Directed by'}</dt>
              <dd className="text-foreground">
                <ClickableNameList names={leads} onSelect={setSelectedPerson} />
              </dd>
            </>
          ) : null}
          {hasCast && cast ? (
            <>
              <dt className="text-muted-foreground">Starring</dt>
              <dd className="text-foreground">
                <ClickableNameList names={cast} onSelect={setSelectedPerson} />
              </dd>
            </>
          ) : null}
        </dl>
      )}
      <PersonFilmographyDialog
        name={selectedPerson}
        open={selectedPerson !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedPerson(null);
        }}
      />
    </>
  );
}
