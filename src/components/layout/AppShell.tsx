import { useEffect, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import { WorkspaceRail } from '@/components/layout/WorkspaceRail';
import { WorkspaceInspector } from '@/components/layout/WorkspaceInspector';
import { CommandDock } from '@/components/layout/CommandDock';
import { useAuth } from '@/contexts/AuthContext';
import { useDisplayMode } from '@/contexts/DisplayModeContext';
import { useScrollPlace } from '@/hooks/useScrollPlace';
import { useActiveApp } from '@/apps/useActiveApp';
import { mayKeep, rememberAddress } from '@/lib/last-address';
import { cn } from '@/lib/utils';

/** The largest share of the middle card a pinned toolbar may take. */
const PIN_MAX_SHARE = 0.25;

interface AppShellProps {
  /** Omitted on the About page, which uses Header's own defaults. */
  title?: string;
  subtitle?: string;
  children: ReactNode;
  /**
   * `content` (the default): the middle card is the one vertical scroller.
   * `workspace`: where both width and height allow, the card stops scrolling
   * and the page's own panes scroll instead -- Travel's map beside its list.
   * Below that size a workspace falls back to content, so a stacked layout
   * always has somewhere to scroll.
   * `contained`: the card never scrolls at any viewport size; the toolbar
   * stays fixed above a single inner scroller owned by the page (Library).
   */
  layout?: 'content' | 'workspace' | 'contained';
  /**
   * Section controls, e.g. a filter bar. They open the middle card and pin to
   * its top where there is room for them; elsewhere they scroll away with it.
   */
  toolbar?: ReactNode;
  /** An app's own section bar, along the bottom below 1024px, where it takes the footer's place. */
  bottomBar?: ReactNode;
}

/**
 * The suite's frame: header and footer stay put, and every app's content
 * sits in one middle card between them that owns the scrolling.
 */
export function AppShell({
  title,
  subtitle,
  children,
  layout = 'content',
  toolbar,
  bottomBar,
}: AppShellProps) {
  const { pathname, search } = useLocation();
  const { isAdmin } = useAuth();
  const activeApp = useActiveApp();
  const section = activeApp?.id ?? (pathname.split('/')[1] || 'about');
  const { railCollapsed, railCompact } = useDisplayMode();
  const mainRef = useRef<HTMLElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const hasToolbar = Boolean(toolbar);
  const accentStyle = activeApp?.accentHsl
    ? ({ '--section-colour': activeApp.accentHsl } as CSSProperties)
    : undefined;

  const keep = mayKeep(pathname, isAdmin);
  useEffect(() => {
    if (keep) rememberAddress(pathname, search);
  }, [keep, pathname, search]);
  useScrollPlace(mainRef, keep);

  // Whether the toolbar pins depends on how its controls wrap, which CSS
  // cannot read: four rows of filters on a tablet would take a third of the
  // card. Pin it only from 768px and only while it takes at most a quarter of
  // the card, and publish both heights so sticky panes and scroll padding
  // clear the band instead of guessing at it.
  useLayoutEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    const toolbarEl = toolbarRef.current;
    const wide = window.matchMedia?.('(min-width: 768px)');
    const publish = () => {
      const toolbarHeight = toolbarEl?.offsetHeight ?? 0;
      const pinned =
        layout !== 'contained' &&
        Boolean(toolbarEl && wide?.matches && toolbarHeight > 0 && toolbarHeight <= main.clientHeight * PIN_MAX_SHARE);
      main.dataset.toolbarPin = pinned ? 'on' : 'off';
      main.style.setProperty('--frame-h', `${main.clientHeight}px`);
      main.style.setProperty('--toolbar-h', `${pinned ? toolbarHeight : 0}px`);
    };
    publish();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(publish);
    observer.observe(main);
    if (toolbarEl) observer.observe(toolbarEl);
    return () => observer.disconnect();
  }, [hasToolbar, layout]);

  return (
    <div
      data-section={section}
      style={accentStyle}
      className="app-shell h-[100dvh] flex flex-col bg-background overflow-clip"
    >
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-3 focus:rounded focus:bg-background focus:px-4 focus:py-2 focus:text-sm focus:ring-2 focus:ring-foreground"
      >
        Skip to content
      </a>

      <div className="shrink-0 wide-container relative z-40 bg-background">
        <Header title={title} subtitle={subtitle} />
      </div>

      {/* Inspector details open in a centered popup dialog on desktop/tablet
          and a bottom drawer on phones, so the centre workspace always keeps
          its full width without reflowing. */}
      <div
        data-inspector="closed"
        data-rail={railCollapsed ? 'collapsed' : railCompact ? 'compact' : 'open'}
        className="app-frame-slot workspace-shell-grid flex-1 min-h-0"
      >
        <WorkspaceRail />

        <main
          ref={mainRef}
          id="main"
          tabIndex={-1}
          data-layout={layout}
          className="app-frame app-scroll flex-1 min-h-0 min-w-0 overflow-y-auto"
        >
          {toolbar ? <div ref={toolbarRef} className="app-toolbar">{toolbar}</div> : null}
          {/* Skip to content lands here, past the section's own controls. */}
          <span id="content" tabIndex={-1} className="block outline-none" />
          {children}
        </main>

        <WorkspaceInspector />
      </div>

      <CommandDock />

      {bottomBar ? (
        <div className="lg:hidden shrink-0 relative z-30 bg-card pb-[env(safe-area-inset-bottom)]">{bottomBar}</div>
      ) : null}

      <div className={cn('shrink-0 wide-container relative z-30 bg-background', bottomBar && 'hidden lg:block')}>
        <Footer />
      </div>
    </div>
  );
}
