import { Fragment, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, Clock } from '@/components/ui/icons';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import { formatMoneyCompact, languageAndCountryLabel } from '@/features/watchlist/detail-facts';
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

/** Clears the end of the fourth line for `Read more`. A mask, because a patch of colour would show on glass. */
const LAST_LINE_FADE = '[mask:linear-gradient(#000_0_0)_no-repeat_top/100%_calc(100%-1.7em),linear-gradient(90deg,#000_calc(100%-9em),transparent_calc(100%-6.5em))_no-repeat_bottom/100%_1.75em]';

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
        className={cn('min-h-[6.5em] leading-relaxed text-muted-foreground', !expanded && 'line-clamp-4', clipped && !expanded && LAST_LINE_FADE)}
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
              : 'absolute bottom-0 right-0 pl-1 leading-relaxed',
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
    <div aria-hidden="true" className={cn('space-y-4', className)}>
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

/** Three names across on a phone, where a 44px line each left most of the width
    empty; a fixed three, so another season's cast never adds a line. */
const NAME_ROW = 'grid grid-cols-3 gap-x-3 sm:block sm:space-y-1';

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
        <div className={cn('space-y-4 text-xs', className)}>
          {hasLeads && leads ? (
            <div className="space-y-1">
              <div className="font-mono text-[10px] text-muted-foreground">
                {kind === 'tv' ? 'Created by' : 'Directed by'}
              </div>
              <ul className={NAME_ROW}>
                {leads.slice(0, 3).map((name) => (
                  <li key={name} className="min-w-0">
                    <button
                      type="button"
                      onClick={() => setSelectedPerson(name)}
                      className="max-w-full cursor-pointer break-words text-left leading-snug text-foreground underline decoration-border/70 underline-offset-4 transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
              <div className="font-mono text-[10px] text-muted-foreground">
                Starring
              </div>
              <ul className={NAME_ROW}>
                {/* Three, as the library stores: a season's longer cast
                    swapping in must not add a line. */}
                {cast.slice(0, 3).map((name) => (
                  <li key={name} className="min-w-0">
                    <button
                      type="button"
                      onClick={() => setSelectedPerson(name)}
                      className="max-w-full cursor-pointer break-words text-left leading-snug text-foreground underline decoration-border/70 underline-offset-4 transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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

const ukDate = new Intl.DateTimeFormat('en-GB', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });

/**
 * Compact cinema & TV metadata strip rendered below controls: language/origin,
 * network/studio, budget & box office, writers/music, UK rent/buy providers,
 * collection link, and an expandable full-cast disclosure with character names.
 */
export function TitleFactsStrip({
  kind,
  originalLanguage,
  originCountry,
  collectionName,
  studios,
  budget,
  revenue,
  writers,
  composers,
  cinemaDate,
  digitalDate,
  rentProviders,
  buyProviders,
  extendedCast,
}: {
  kind: 'movie' | 'tv';
  originalLanguage?: string | null;
  originCountry?: readonly string[] | null;
  collectionName?: string | null;
  studios?: readonly string[];
  budget?: number | null;
  revenue?: number | null;
  writers?: readonly string[];
  composers?: readonly string[];
  cinemaDate?: string | null;
  digitalDate?: string | null;
  rentProviders?: readonly string[];
  buyProviders?: readonly string[];
  extendedCast?: readonly { name: string; character: string | null }[];
}) {
  const [selectedPerson, setSelectedPerson] = useState<string | null>(null);
  const [castOpen, setCastOpen] = useState(false);

  const originLabel = languageAndCountryLabel(originalLanguage, originCountry);
  const budgetLabel = formatMoneyCompact(budget);
  const revenueLabel = formatMoneyCompact(revenue);
  const financeLabel = [
    budgetLabel ? `${budgetLabel} budget` : null,
    revenueLabel ? `${revenueLabel} box office` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const ukDetails = [
    ['UK cinema release', cinemaDate && ukDate.format(new Date(cinemaDate))],
    ['UK digital release', digitalDate && ukDate.format(new Date(digitalDate))],
    ['Rent in the UK', rentProviders?.join(', ')],
    ['Buy in the UK', buyProviders?.join(', ')],
  ].filter((row) => row[1]);
  const hasAny =
    Boolean(originLabel) ||
    Boolean(collectionName) ||
    Boolean(studios?.length) ||
    Boolean(financeLabel) ||
    Boolean(writers?.length) ||
    Boolean(composers?.length) ||
    ukDetails.length > 0 ||
    (extendedCast?.length ?? 0) > 3;

  if (!hasAny) return null;

  return (
    <div className="space-y-2 rounded-lg border border-border/50 bg-secondary/20 p-3 text-xs">
      <dl className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2">
        {originLabel ? (
          <div className="min-w-0">
            <dt className="font-mono text-[10px] text-muted-foreground">Origin</dt>
            <dd className="truncate text-foreground">{originLabel}</dd>
          </div>
        ) : null}
        {studios && studios.length > 0 ? (
          <div className="min-w-0">
            <dt className="font-mono text-[10px] text-muted-foreground">
              {kind === 'tv' ? 'Network' : 'Studio'}
            </dt>
            <dd className="truncate text-foreground">{studios.join(', ')}</dd>
          </div>
        ) : null}
        {financeLabel ? (
          <div className="min-w-0">
            <dt className="font-mono text-[10px] text-muted-foreground">Box office</dt>
            <dd className="truncate font-mono text-[11px] tabular-nums text-foreground">{financeLabel}</dd>
          </div>
        ) : null}
        {collectionName ? (
          <div className="min-w-0">
            <dt className="font-mono text-[10px] text-muted-foreground">Collection</dt>
            <dd className="truncate">
              <Link
                to="/watchlist/franchises"
                className="text-foreground underline decoration-border underline-offset-4 transition-colors hover:decoration-foreground"
              >
                {collectionName}
              </Link>
            </dd>
          </div>
        ) : null}
        {writers && writers.length > 0 ? (
          <div className="min-w-0">
            <dt className="font-mono text-[10px] text-muted-foreground">Written by</dt>
            <dd className="text-foreground">
              <ClickableNameList names={[...writers]} onSelect={setSelectedPerson} />
            </dd>
          </div>
        ) : null}
        {composers && composers.length > 0 ? (
          <div className="min-w-0">
            <dt className="font-mono text-[10px] text-muted-foreground">Music</dt>
            <dd className="text-foreground">
              <ClickableNameList names={[...composers]} onSelect={setSelectedPerson} max={2} />
            </dd>
          </div>
        ) : null}
        {ukDetails.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="font-mono text-[10px] text-muted-foreground">{label}</dt>
            <dd className="break-words text-foreground">{value}</dd>
          </div>
        ))}
      </dl>

      {extendedCast && extendedCast.length > 3 ? (
        <div className="border-t border-border/50 pt-2">
          <button
            type="button"
            aria-expanded={castOpen}
            onClick={() => setCastOpen((open) => !open)}
            className="inline-flex min-h-8 items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
          >
            <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', castOpen && 'rotate-180')} aria-hidden="true" />
            <span>{castOpen ? 'Hide full cast' : `Full cast (${extendedCast.length})`}</span>
          </button>
          {castOpen ? (
            <ul className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
              {extendedCast.map((member) => (
                <li key={`${member.name}-${member.character ?? ''}`} className="flex min-w-0 items-baseline justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedPerson(member.name)}
                    className="truncate text-left font-medium text-foreground underline decoration-border/70 underline-offset-4 transition-colors hover:decoration-foreground"
                  >
                    {member.name}
                  </button>
                  {member.character ? (
                    <span className="truncate text-[11px] text-muted-foreground">{member.character}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <PersonFilmographyDialog
        name={selectedPerson}
        open={selectedPerson !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedPerson(null);
        }}
      />
    </div>
  );
}
