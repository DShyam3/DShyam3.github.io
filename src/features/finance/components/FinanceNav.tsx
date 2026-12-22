import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Briefcase, Landmark, LayoutDashboard, Plus, Receipt, Target } from 'lucide-react';
import { useStretchyIndicator } from '@/lib/motion/useStretchyIndicator';
import { cn } from '@/lib/utils';
import { SEG_BAR, SEG_OFF } from '../next/ui';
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

/** The five sections as one pill across the top, on wide screens. The black pill slides to the open one. */
export function FinanceTopNav({ active }: { active: SurfaceKey }) {
  const row = useRef<HTMLElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  useStretchyIndicator(row, pill, { axis: 'x', activeSelector: '[aria-current="page"]', activeKey: active });

  return (
    <nav ref={row} aria-label="Finance" className={cn(SEG_BAR, 'relative isolate')}>
      <span ref={pill} aria-hidden="true" className="pointer-events-none absolute left-0 top-0 -z-10 rounded-full bg-primary opacity-0 will-change-transform" />
      {SURFACES.map(surface => {
        const current = surface.key === active;
        return (
          <Link
            key={surface.key}
            to={pathForTab(surface.tabs[0])}
            onPointerEnter={() => sectionChunks[surface.tabs[0]]()}
            aria-current={current ? 'page' : undefined}
            className={cn(
              'inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-4 text-sm font-medium transition-colors duration-150',
              FOCUS,
              current ? 'text-primary-foreground' : SEG_OFF,
            )}
          >
            {surface.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** The same five along the bottom, where the top pill does not fit, with Add under the thumb above them. */
export function FinanceBottomNav({ active, onAdd }: { active: SurfaceKey; onAdd?: () => void }) {
  return (
    <div className="relative">
    {onAdd && (
      <button type="button" aria-label="Add" onClick={onAdd} className={cn('absolute bottom-full right-4 mb-4 grid size-14 place-items-center rounded-full bg-primary text-primary-foreground shadow-raised', FOCUS, 'focus-visible:ring-offset-2 focus-visible:ring-offset-background')}>
        <Plus className="size-6" aria-hidden="true" />
      </button>
    )}
    <nav aria-label="Finance" className="grid grid-cols-5 bg-card shadow-card">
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
              current ? 'font-medium text-foreground' : 'text-muted-foreground',
            )}
          >
            <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
            {surface.key === 'income' ? 'Income' : surface.label}
          </Link>
        );
      })}
    </nav>
    </div>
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
    // 12px is the strip's own padding, there so the chosen pill's shadow is not cut off.
    if (left - 12 < nav.scrollLeft) nav.scrollLeft = left - 12;
    else if (right + 12 > nav.scrollLeft + nav.clientWidth) nav.scrollLeft = right + 12 - nav.clientWidth;
  }, [activeKey]);

  return (
    <nav ref={row} aria-label={label} className="scrollbar-hide -mx-3 -my-3 flex gap-1 overflow-x-auto px-3 py-4">
      {tabs.map(tab => (
        <Link
          key={tab.key}
          to={tab.to}
          onPointerEnter={tab.onPointerEnter}
          aria-current={tab.active ? 'page' : undefined}
          className={cn(
            'inline-flex min-h-11 shrink-0 items-center rounded-full px-4 text-sm font-medium transition-colors duration-150',
            FOCUS,
            tab.active ? 'bg-card text-foreground shadow-card' : SEG_OFF,
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
