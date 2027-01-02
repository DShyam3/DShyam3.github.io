import { useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { AppIcon } from '@/components/ui/icon';
import {
  Notebook,
  Library,
  CheckCircle,
  Heart,
  Layers,
  List,
  Compass,
  Sun,
  type IconComponent,
} from '@/components/ui/icons';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { tabLink } from '@/hooks/useScrollPlace';
import { useAuth } from '@/contexts/AuthContext';
import { useStretchyIndicator } from '@/lib/motion/useStretchyIndicator';
import { cn } from '@/lib/utils';
import { SEG_BAR } from '@/components/shared/segments';

export type WatchlistView = 'today' | 'library' | 'discover' | 'diary';
export type LibrarySubView = 'active' | 'finished' | 'favourites' | 'franchises' | 'lists';

const RUBBER_DOCK_LEAD = [640, 38] as const;
const RUBBER_DOCK_TRAIL = [150, 16] as const;

const VIEWS: { view: WatchlistView; to: string; label: string; Icon: IconComponent }[] = [
  { view: 'today', to: '/watchlist', label: 'Today', Icon: Sun },
  { view: 'library', to: '/watchlist/library', label: 'Library', Icon: Library },
  { view: 'discover', to: '/watchlist/discover', label: 'Discover', Icon: Compass },
  { view: 'diary', to: '/watchlist/diary', label: 'Diary', Icon: Notebook },
];

const LIBRARY_SUB_VIEWS: {
  view: LibrarySubView;
  to: string;
  label: string;
  Icon: IconComponent;
}[] = [
  { view: 'active', to: '/watchlist/library', label: 'Active', Icon: Library },
  { view: 'finished', to: '/watchlist/finished', label: 'Finished', Icon: CheckCircle },
  { view: 'favourites', to: '/watchlist/favourites', label: 'Favourites', Icon: Heart },
  { view: 'franchises', to: '/watchlist/franchises', label: 'Franchises', Icon: Layers },
  { view: 'lists', to: '/watchlist/lists', label: 'Lists', Icon: List },
];

/**
 * The Watchlist's 4-destination sub-nav dock (`Today · Library · Discover · Diary`).
 * Uses the shared Rubber Dock stretchy springs (`lead: 640/38`, `trail: 150/16`)
 * plus tactile icon pop on the active tab.
 */
export function WatchlistNav({ current, className }: { current: WatchlistView; className?: string }) {
  const navRef = useRef<HTMLElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const { pathname } = useLocation();

  useStretchyIndicator(navRef, pillRef, {
    axis: 'x',
    lead: RUBBER_DOCK_LEAD,
    trail: RUBBER_DOCK_TRAIL,
    activeSelector: '[aria-current="page"]',
    activeKey: current,
  });

  return (
    <nav
      ref={navRef}
      aria-label="Watchlist"
      className={cn('relative isolate flex w-full flex-wrap items-center gap-1 sm:w-auto', className)}
    >
      <span
        ref={pillRef}
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 -z-10 rounded-full bg-ribbon opacity-0 will-change-transform"
      />
      {VIEWS.map(({ view, to, label, Icon }) => {
        const active = view === current;
        return (
          <Button
            key={view}
            asChild
            variant="ghost"
            className={cn(
              // On a phone the four share one row, without their icons.
              't-press relative z-10 flex-auto gap-2 rounded-full px-1 sm:flex-none sm:px-4',
              active && 'text-ribbon-foreground hover:bg-transparent hover:text-ribbon-foreground',
            )}
          >
            <Link
              // The tab already lit gives the plain page, also from a view inside it.
              {...tabLink(to, pathname, active)}
              aria-current={active ? 'page' : undefined}
            >
              <span data-active={active ? 'true' : 'false'} className="t-pop-on-active hidden sm:inline-flex">
                <AppIcon icon={Icon} className="h-4 w-4" />
              </span>
              <DotMatrixText text={label} size="ui" wrap={false} />
            </Link>
          </Button>
        );
      })}
    </nav>
  );
}

/**
 * 1-click view switcher inside Library (`Active · Finished · Favourites · Franchises`),
 * and the owner's `Lists`, which nobody else can read.
 * Keeps each view's dedicated URL working while keeping the top nav to four hubs.
 */
export function LibrarySubNav({ current, className }: { current: LibrarySubView; className?: string }) {
  const { pathname } = useLocation();
  const { isAdmin } = useAuth();
  return (
    <nav
      aria-label="Library views"
      className={cn(
        SEG_BAR,
        'w-full flex-wrap items-center rounded-3xl sm:inline-flex sm:w-auto',
        className,
      )}
    >
      {LIBRARY_SUB_VIEWS.filter(({ view }) => view !== 'lists' || isAdmin).map(({ view, to, label, Icon }) => {
        const active = view === current;
        return (
          <Link
            key={view}
            {...tabLink(to, pathname)}
            aria-current={active ? 'page' : undefined}
            className={cn(
              't-press inline-flex min-h-9 [@media(pointer:coarse)]:min-h-11 flex-auto items-center justify-center gap-2 rounded-full px-0 text-xs min-[360px]:px-1 sm:flex-none sm:px-3 font-medium transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1',
              active
                ? 'bg-muted text-foreground'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <AppIcon icon={Icon} className={cn('hidden h-3.5 w-3.5 sm:block', view === 'favourites' && active && 'fill-current')} />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
