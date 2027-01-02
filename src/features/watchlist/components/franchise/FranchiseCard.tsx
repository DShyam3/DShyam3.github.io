import { useId, useState, type ReactNode } from 'react';
import { BarChart3, Check, ChevronDown, Play } from '@/components/ui/icons';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { Poster } from './EntryList';

export interface StripItem {
  key: string;
  title?: string;
  poster: string | null;
  mediaType: 'movie' | 'tv';
  watched: boolean;
  inProgress?: boolean;
}

const MAX_VISIBLE_STRIP = 8;

/**
 * One card for a saved order or a series from the library: ambient poster wash,
 * title-first header with tabular progress, progress bar, poster strip, quiet
 * next-up line, and a full-width disclosure body beneath.
 */
export function FranchiseCard({
  name,
  summary,
  watchedCount,
  totalCount,
  nextUp,
  nextUpYear,
  strip,
  open,
  onToggle,
  onOpenRatings,
  children,
}: {
  name: string;
  /** Retained for caller compatibility; section headings already identify the kind. */
  kindLabel?: string;
  summary: string;
  watchedCount?: number;
  totalCount?: number;
  nextUp?: string | null;
  nextUpYear?: string | null;
  strip: StripItem[];
  open: boolean;
  onToggle: () => void;
  onOpenRatings?: () => void;
  children: ReactNode;
}) {
  const bodyId = useId();
  const [hasOpened, setHasOpened] = useState(open);
  if (open && !hasOpened) {
    setHasOpened(true);
  }
  const hasCounts =
    typeof watchedCount === 'number' &&
    typeof totalCount === 'number' &&
    totalCount > 0;
  const pct = hasCounts
    ? Math.max(0, Math.min(100, Math.round((watchedCount / totalCount) * 100)))
    : 0;
  const isComplete = hasCounts && watchedCount >= totalCount;
  const visibleLimit = open ? 14 : MAX_VISIBLE_STRIP;
  const visibleStrip = strip.slice(0, visibleLimit);
  const overflowCount = Math.max(0, strip.length - visibleStrip.length);
  const backdropPoster = strip.find((item) => item.poster)?.poster ?? null;

  return (
    <Card
      data-franchise={name}
      className={cn(
        'surface-card relative min-w-0 overflow-hidden transition-colors',
        open && 'border-primary/45 lg:col-span-2',
      )}
    >
      <div className="relative flex items-start">
        {backdropPoster ? (
          <img
            src={backdropPoster}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 h-full w-2/5 scale-110 object-cover opacity-15 blur-md [mask-image:linear-gradient(to_left,black,transparent)] dark:opacity-25"
          />
        ) : null}

        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={bodyId}
          className="t-press group relative flex min-w-0 flex-1 items-start justify-between gap-4 p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:p-6"
        >
          <span className="min-w-0 flex-1 space-y-4">
            {/* Title-first header with crisp tabular completion readout */}
            <span className={cn('flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 max-sm:min-h-8', onOpenRatings ? 'max-sm:pr-24' : 'max-sm:pr-10')}>
              <span className="min-w-0 [overflow-wrap:anywhere] text-base font-semibold leading-snug tracking-tight text-foreground sm:text-lg">
                {name}
              </span>

              <span className={cn('flex items-center gap-2 font-mono text-xs tabular-nums', hasCounts && 'shrink-0')}>
                {hasCounts ? (
                  <>
                    <span className="text-muted-foreground">
                      {watchedCount}/{totalCount}
                    </span>
                    {isComplete ? (
                      <span className="inline-flex min-h-5 items-center gap-1 rounded-full border border-positive/35 bg-positive/10 px-2 font-medium text-positive">
                        <Check className="h-3 w-3" aria-hidden="true" />
                        Complete
                      </span>
                    ) : (
                      <span className="font-semibold text-foreground">{pct}%</span>
                    )}
                  </>
                ) : (
                  <span className="text-muted-foreground">{summary}</span>
                )}
              </span>
            </span>

            {hasCounts ? (
              <span
                aria-hidden="true"
                className="block h-1.5 w-full overflow-hidden bar-track"
              >
                <span
                  className={cn(
                    'block h-full transition-[width] duration-200 motion-reduce:transition-none',
                    isComplete ? 'bg-positive' : 'bg-chart-1',
                  )}
                  style={{ width: `${pct}%` }}
                />
              </span>
            ) : null}

            {visibleStrip.length > 0 ? (
              <span className="flex items-center gap-2 overflow-hidden" aria-hidden="true">
                {visibleStrip.map((item) => (
                  <span
                    key={item.key}
                    title={item.title}
                    className={cn(
                      'relative shrink-0 overflow-hidden rounded-sm border transition-opacity',
                      item.watched
                        ? 'border-primary/40 opacity-100'
                        : item.inProgress
                          ? 'border-primary opacity-100'
                          : 'border-border/60 opacity-85 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100',
                    )}
                  >
                    <Poster src={item.poster} mediaType={item.mediaType} className="w-10 sm:w-11" />
                    {item.watched ? (
                      <span className="absolute bottom-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-ribbon text-ribbon-foreground">
                        <Check className="h-2.5 w-2.5" />
                      </span>
                    ) : null}
                  </span>
                ))}
                {overflowCount > 0 ? (
                  <span className="flex aspect-[2/3] w-10 shrink-0 items-center justify-center rounded-sm border border-dashed border-border bg-muted/40 font-mono text-xs font-medium tabular-nums text-muted-foreground sm:w-11">
                    +{overflowCount}
                  </span>
                ) : null}
              </span>
            ) : null}

            {nextUp ? (
              <span className="flex min-w-0 items-center gap-2 text-xs">
                <Play className="h-3 w-3 shrink-0 fill-primary text-primary" aria-hidden="true" />
                <span className="shrink-0 font-mono text-muted-foreground">Up next</span>
                <span className="truncate font-medium text-foreground">
                  {nextUp}
                  {nextUpYear ? ` (${nextUpYear})` : ''}
                </span>
              </span>
            ) : null}
          </span>

          <span className="absolute right-4 top-4 flex h-8 w-8 shrink-0 items-center sm:static justify-center rounded-full border border-border/60 bg-background/70 text-muted-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:group-hover:border-border [@media(hover:hover)_and_(pointer:fine)]:group-hover:text-foreground">
            <ChevronDown
              data-open={open}
              className="t-chevron-flip h-4 w-4 shrink-0"
              aria-hidden="true"
            />
          </span>
        </button>

        {onOpenRatings && (
          <div className="absolute right-14 top-4 flex h-8 items-center sm:relative sm:right-auto sm:top-auto sm:block sm:h-auto sm:shrink-0 sm:pr-6 sm:pt-6">
            <button
              type="button"
              onClick={onOpenRatings}
              aria-label={`View ${name} ratings`}
              title="Ratings heatmap"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-border/60 bg-background/70 text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(hover:hover)_and_(pointer:fine)]:hover:border-border [@media(hover:hover)_and_(pointer:fine)]:hover:bg-secondary [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground"
            >
              <BarChart3 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      <div
        id={bodyId}
        data-open={open}
        aria-hidden={!open}
        ref={(node) => { if (node) node.toggleAttribute('inert', !open); }}
        className={cn(
          't-disclosure-body bg-background/30',
          open && 'border-t border-border/50',
        )}
      >
        <div className="t-disclosure-inner">
          {hasOpened ? (
            <div className="space-y-4 p-4 sm:px-6 sm:pb-6">
              {children}
            </div>
          ) : null}
        </div>
      </div>
    </Card>
  );
}
