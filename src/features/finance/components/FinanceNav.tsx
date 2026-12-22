import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Briefcase, Landmark, LayoutDashboard, Receipt, Target } from 'lucide-react';
import { cn } from '@/lib/utils';
import { sectionChunks } from '../section-chunks';
import { pathForTab, SURFACES, type SurfaceKey } from '../surfaces';

const ICON: Record<SurfaceKey, typeof LayoutDashboard> = {
  home: LayoutDashboard,
  spending: Receipt,
  income: Briefcase,
  wealth: Landmark,
  plan: Target,
};

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** The five sections as a column, on wide screens. */
export function FinanceSideNav({ active }: { active: SurfaceKey }) {
  return (
    <nav aria-label="Finance" className="flex flex-col gap-1">
      {SURFACES.map(surface => {
        const Icon = ICON[surface.key];
        const current = surface.key === active;
        return (
          <Link
            key={surface.key}
            to={pathForTab(surface.tabs[0])}
            onPointerEnter={() => sectionChunks[surface.tabs[0]]()}
            aria-current={current ? 'page' : undefined}
            className={cn(
              'flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm transition-colors',
              FOCUS,
              current ? 'bg-primary/10 font-bold text-primary' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            {surface.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** The same five along the bottom, where the sidebar does not fit. */
export function FinanceBottomNav({ active }: { active: SurfaceKey }) {
  return (
    <nav aria-label="Finance" className="grid grid-cols-5 border-t border-border bg-card">
      {SURFACES.map(surface => {
        const Icon = ICON[surface.key];
        const current = surface.key === active;
        return (
          <Link
            key={surface.key}
            to={pathForTab(surface.tabs[0])}
            aria-current={current ? 'page' : undefined}
            className={cn(
              'flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 text-xs tracking-tight transition-colors',
              FOCUS,
              'focus-visible:ring-inset',
              current ? 'font-bold text-primary' : 'text-muted-foreground',
            )}
          >
            <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
            {surface.key === 'income' ? 'Income' : surface.label}
          </Link>
        );
      })}
    </nav>
  );
}

export interface SubTab {
  key: string;
  label: string;
  to: string;
  active: boolean;
  onPointerEnter?: () => void;
}

/** The sub tabs under a section's title. One scrolling row on a phone. */
export function FinanceSubNav({ label, tabs }: { label: string; tabs: readonly SubTab[] }) {
  const row = useRef<HTMLElement>(null);
  const activeKey = tabs.find(t => t.active)?.key;
  // A tab opened from a link elsewhere can sit past the edge of the row.
  useEffect(() => {
    const nav = row.current;
    const tab = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !tab) return;
    const [left, right] = [tab.offsetLeft - nav.offsetLeft, tab.offsetLeft - nav.offsetLeft + tab.offsetWidth];
    if (left < nav.scrollLeft) nav.scrollLeft = left;
    else if (right > nav.scrollLeft + nav.clientWidth) nav.scrollLeft = right - nav.clientWidth;
  }, [activeKey]);

  return (
    <nav ref={row} aria-label={label} className="-mx-1 flex gap-1 overflow-x-auto border-b border-border">
      {tabs.map(tab => (
        <Link
          key={tab.key}
          to={tab.to}
          onPointerEnter={tab.onPointerEnter}
          aria-current={tab.active ? 'page' : undefined}
          className={cn(
            '-mb-px inline-flex min-h-11 shrink-0 items-center border-b-2 px-2 text-sm sm:px-3 transition-colors',
            FOCUS,
            'focus-visible:ring-inset',
            tab.active ? 'border-primary font-bold text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
