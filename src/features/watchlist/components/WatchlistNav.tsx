import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { AppIcon } from '@/components/ui/icon';
import {
  SFBookClosedFill,
  SFBooksVerticalFill,
  SFCheckmarkCircleFill,
  SFHeart,
  SFHeartFill,
  SFListNumber,
  SFNewspaperFill,
  SFSparkles,
  type SFSymbolComponent,
} from '@/components/ui/sf-symbols';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { useStretchyIndicator } from '@/lib/motion/useStretchyIndicator';
import { cn } from '@/lib/utils';

export type WatchlistView = 'news' | 'library' | 'favourites' | 'finished' | 'diary' | 'franchises' | 'facts';

const RUBBER_DOCK_LEAD = [640, 38] as const;
const RUBBER_DOCK_TRAIL = [150, 16] as const;

const VIEWS: { view: WatchlistView; to: string; label: string; Icon: SFSymbolComponent }[] = [
  { view: 'news', to: '/watchlist', label: 'News', Icon: SFNewspaperFill },
  { view: 'library', to: '/watchlist/library', label: 'Library', Icon: SFBooksVerticalFill },
  { view: 'favourites', to: '/watchlist/favourites', label: 'Favourites', Icon: SFHeartFill },
  { view: 'finished', to: '/watchlist/finished', label: 'Finished', Icon: SFCheckmarkCircleFill },
  { view: 'diary', to: '/watchlist/diary', label: 'Diary', Icon: SFBookClosedFill },
  { view: 'franchises', to: '/watchlist/franchises', label: 'Franchises', Icon: SFListNumber },
  { view: 'facts', to: '/watchlist/facts', label: 'Cool facts', Icon: SFSparkles },
];

/**
 * The Watchlist's sub-nav dock. Uses the shared Rubber Dock stretchy springs
 * (`lead: 640/38`, `trail: 150/16`) plus tactile icon pop on the active tab.
 */
export function WatchlistNav({ current, className }: { current: WatchlistView; className?: string }) {
  const navRef = useRef<HTMLElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);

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
      className={cn('relative isolate flex flex-wrap items-center gap-1', className)}
    >
      <span
        ref={pillRef}
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 -z-10 rounded-full bg-secondary border border-border/60 opacity-0 will-change-transform"
      />
      {VIEWS.map(({ view, to, label, Icon }) => {
        const active = view === current;
        const ResolvedIcon = view === 'favourites' && !active ? SFHeart : Icon;
        return (
          <Button
            key={view}
            asChild
            variant="ghost"
            className={cn(
              't-press relative z-10 gap-2 rounded-full',
              active && 'text-secondary-foreground hover:bg-transparent',
            )}
          >
            <Link to={to} aria-current={active ? 'page' : undefined}>
              <span data-active={active ? 'true' : 'false'} className="t-pop-on-active inline-flex">
                <AppIcon icon={ResolvedIcon} active={active} className="h-4 w-4" />
              </span>
              <DotMatrixText text={label} size="ui" wrap={false} />
            </Link>
          </Button>
        );
      })}
    </nav>
  );
}
