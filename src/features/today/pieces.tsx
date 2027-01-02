import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AppIcon, getSectionIcon } from '@/components/ui/icon';
import { ChevronRight } from '@/components/ui/icons';
import { cn } from '@/lib/utils';

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** One part of the day, wearing the colour and sign of the app it comes from. Its heading opens that page. */
export function TodayCard({ app, title, to, aside, className, children }: {
  /** The app's id in `src/apps/manifests.ts`. */
  app: string;
  title: string;
  to?: string;
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className={cn('flex min-w-0 flex-col gap-2 rounded-2xl bg-card p-4 shadow-card sm:p-6', className)}>
      <div className="flex min-h-11 items-center justify-between gap-2">
        <h2 data-section={app} className="flex min-w-0 items-center gap-3 text-base font-bold">
          <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-xl bg-[hsl(var(--section-ink))] text-card"><AppIcon icon={getSectionIcon(`/${app}`)} className="size-5" /></span>
          {to ? (
            <Link to={to} className={cn('inline-flex min-h-11 items-center gap-1 rounded-lg', FOCUS)}>
              {title}
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
          ) : title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export const TodayList = ({ children }: { children: ReactNode }) => <ul role="list" className="-mx-2 space-y-1">{children}</ul>;

export function TodayRow({ to, state, title, detail, end, alert }: {
  to: string;
  state?: unknown;
  title: string;
  detail?: string;
  end?: string;
  /** Late, or wrong now: said in the words too. */
  alert?: boolean;
}) {
  return (
    <li>
      <Link to={to} state={state} className={cn('flex min-h-11 items-center justify-between gap-3 rounded-lg px-2 py-2 transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted', FOCUS)}>
        <span className="min-w-0">
          <span className="block text-sm font-medium [overflow-wrap:anywhere]">{title}</span>
          {detail && <span className={cn('block text-xs [overflow-wrap:anywhere]', alert ? 'text-destructive' : 'text-muted-foreground')}>{detail}</span>}
        </span>
        {end && <span className="shrink-0 text-sm font-medium tabular-nums">{end}</span>}
      </Link>
    </li>
  );
}
