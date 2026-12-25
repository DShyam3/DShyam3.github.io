import { useRef, type CSSProperties } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useSiteNavLinks, type SiteNavLink } from './navLinks';
import { useAuth } from '@/contexts/AuthContext';
import { useWorkspaceInspector } from '@/contexts/WorkspaceInspectorContext';
import { useDisplayMode } from '@/contexts/DisplayModeContext';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { AppIcon, getSectionIcon } from '@/components/ui/icon';
import { ThinkingSphere } from '@/components/ui/thinking-sphere';
import {
  SFAppleTerminalFill,
  SFArrowLeft,
  SFDisplay,
  SFRectangleSplit3x1,
  SFTextformatSize,
  SFWaveformPathEcg,
} from '@/components/ui/sf-symbols';
import { startAfresh } from '@/hooks/useScrollPlace';
import { appAddress } from '@/lib/last-address';
import { useStretchyIndicator } from '@/lib/motion/useStretchyIndicator';
import { cn } from '@/lib/utils';

const SIDE_NAV_LEAD = [560, 34] as const;
const SIDE_NAV_TRAIL = [220, 21] as const;

export function WorkspaceRail() {
  const links = useSiteNavLinks();
  const { isAdmin } = useAuth();
  const location = useLocation();
  const { setCommandOpen } = useWorkspaceInspector();
  const { largerDisplay, toggleDisplaySize, wideMode, toggleWideMode, railCompact, toggleRailCompact } = useDisplayMode();
  const devActive = location.pathname === '/dev' || location.pathname.startsWith('/dev/');

  const navRef = useRef<HTMLElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);

  useStretchyIndicator(navRef, pillRef, {
    axis: 'y',
    lead: SIDE_NAV_LEAD,
    trail: SIDE_NAV_TRAIL,
    activeSelector: '[aria-current="page"]',
    activeKey: `${location.pathname}:${railCompact ? 'c' : 'e'}`,
  });

  const renderLink = (link: SiteNavLink, idx: number) => {
    const active =
      location.pathname === link.to ||
      (link.to !== '/' && location.pathname.startsWith(`${link.to}/`));
    const SectionIcon = getSectionIcon(link.to);
    const accentStyle = link.accentHsl
      ? ({ '--section-colour': link.accentHsl } as CSSProperties)
      : undefined;

    return (
      <Link
        key={link.to}
        to={appAddress(link.to, location.pathname)}
        onClick={press => startAfresh(link.to, location.pathname, press)}
        data-section={link.id}
        style={accentStyle}
        title={railCompact ? link.label : undefined}
        aria-label={railCompact ? link.label : undefined}
        aria-current={active ? 'page' : undefined}
        className={cn(
          't-press group relative z-10 flex items-center rounded-xl border border-transparent h-8 [@media(pointer:coarse)]:h-11 text-xs transition-colors',
          railCompact ? 'justify-center px-0' : 'justify-between gap-2 px-3',
          active
            ? 'text-foreground font-medium'
            : 'text-muted-foreground hover:bg-secondary/50 hover:text-foreground',
        )}
      >
        <span className={cn('flex items-center min-w-0', railCompact ? 'justify-center' : 'gap-2')}>
          <AppIcon
            icon={SectionIcon}
            active={active}
            className={cn(
              'h-3.5 w-3.5 shrink-0',
              active
                ? 'text-primary'
                : 'text-[hsl(var(--section-colour))] opacity-80 group-hover:opacity-100',
            )}
          />
          {!railCompact && (
            <span
              className="min-w-0 truncate transition-opacity duration-200"
              style={{ transitionDelay: `${Math.min(idx, 10) * 35}ms` }}
            >
              <DotMatrixText text={link.label} size="ui" wrap={false} />
            </span>
          )}
        </span>
        {active && !railCompact ? (
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 rounded-full bg-primary shrink-0"
          />
        ) : null}
      </Link>
    );
  };

  return (
    <aside
      aria-label="App switcher"
      data-compact={railCompact ? 'true' : 'false'}
      className="workspace-left-rail flex-col rounded-2xl border border-border/60 bg-card/65 overflow-hidden min-h-0"
    >
      <div className={cn('flex-1 min-h-0 overflow-y-auto app-scroll flex flex-col justify-between', railCompact ? 'p-2' : 'p-3')}>
        <div className="space-y-1">
          <div className={cn('flex items-center pb-1', railCompact ? 'justify-center px-0' : 'justify-between gap-2 px-3')}>
            {!railCompact && <p className="readout-label">Apps</p>}
            <button
              type="button"
              onClick={toggleRailCompact}
              aria-expanded={!railCompact}
              aria-label={railCompact ? 'Expand apps sidebar' : 'Collapse apps sidebar to icons'}
              title={railCompact ? 'Expand apps sidebar' : 'Collapse apps sidebar to icons'}
              className="t-press flex h-8 w-8 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary/60 hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <AppIcon
                icon={SFArrowLeft}
                className={cn('h-3.5 w-3.5 transition-transform duration-200', railCompact && 'rotate-180')}
              />
            </button>
          </div>

          <nav ref={navRef} aria-label="Primary app navigation" className="relative isolate flex flex-col gap-1">
            <span
              ref={pillRef}
              aria-hidden="true"
              className="pointer-events-none absolute left-0 top-0 -z-10 rounded-xl border border-primary/35 bg-primary/10 opacity-0 will-change-transform"
            />
            {links.map(renderLink)}
          </nav>
        </div>

        <div className="mt-4 pt-4 border-t border-border/50 space-y-2">
          {isAdmin && (
            <Link
              to={appAddress('/dev', location.pathname)}
              onClick={press => startAfresh('/dev', location.pathname, press)}
              data-section="dev"
              title={railCompact ? 'Dev' : undefined}
              aria-label={railCompact ? 'Dev' : undefined}
              aria-current={devActive ? 'page' : undefined}
              className={cn(
                't-press w-full flex items-center rounded-xl border h-8 [@media(pointer:coarse)]:h-11 text-xs transition-colors',
                railCompact ? 'justify-center px-0' : 'justify-between gap-2 px-3',
                devActive
                  ? 'border-primary/40 bg-primary/10 text-foreground font-medium'
                  : 'border-border/60 bg-background/60 text-muted-foreground hover:text-foreground hover:border-primary/40',
              )}
            >
              <span className={cn('flex items-center min-w-0 truncate', railCompact ? 'justify-center' : 'gap-2')}>
                <AppIcon icon={SFWaveformPathEcg} className="h-3.5 w-3.5 text-primary shrink-0" />
                {!railCompact && <DotMatrixText text="Dev" size="ui" wrap={false} />}
              </span>
              {devActive && !railCompact ? (
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-primary shrink-0" />
              ) : null}
            </Link>
          )}

          <button
            type="button"
            onClick={toggleDisplaySize}
            aria-pressed={largerDisplay}
            title={largerDisplay ? 'Text: Large' : 'Text: Standard'}
            aria-label={largerDisplay ? 'Display: Larger. Switch to Standard.' : 'Display: Standard. Switch to Larger.'}
            className={cn(
              't-press w-full flex items-center rounded-xl border h-8 text-xs transition-colors',
              railCompact ? 'justify-center px-0' : 'justify-between gap-2 px-3',
              largerDisplay
                ? 'border-primary/40 bg-primary/10 text-foreground font-medium'
                : 'border-border/60 bg-background/60 text-muted-foreground hover:text-foreground hover:border-primary/40',
            )}
          >
            <span className={cn('flex items-center min-w-0 truncate', railCompact ? 'justify-center' : 'gap-2')}>
              <AppIcon icon={SFTextformatSize} className="h-3.5 w-3.5 text-primary shrink-0" />
              {!railCompact && (
                <span className="truncate">
                  <DotMatrixText
                    text={largerDisplay ? 'Text: Large' : 'Text: Std'}
                    size="ui"
                    wrap={false}
                  />
                </span>
              )}
            </span>
          </button>

          <button
            type="button"
            onClick={toggleWideMode}
            aria-pressed={wideMode === 'centered'}
            aria-label={wideMode === 'centered' ? 'Layout: Centered. Switch to Ultrawide.' : 'Layout: Ultrawide. Switch to Centered.'}
            title={wideMode === 'auto' ? 'Using full ultrawide cockpit when screen is wide. Click to center.' : 'Centered at standard wide width. Click for automatic ultrawide cockpit.'}
            className={cn(
              't-press hidden min-[1920px]:flex w-full items-center rounded-xl border h-8 text-xs transition-colors',
              railCompact ? 'justify-center px-0' : 'justify-between gap-2 px-3',
              wideMode === 'centered'
                ? 'border-primary/40 bg-primary/10 text-foreground font-medium'
                : 'border-border/60 bg-background/60 text-muted-foreground hover:text-foreground hover:border-primary/40',
            )}
          >
            <span className={cn('flex items-center min-w-0 truncate', railCompact ? 'justify-center' : 'gap-2')}>
              {wideMode === 'centered'
                ? <AppIcon icon={SFDisplay} className="h-3.5 w-3.5 text-primary shrink-0" />
                : <AppIcon icon={SFRectangleSplit3x1} className="h-3.5 w-3.5 text-primary shrink-0" />}
              {!railCompact && (
                <span className="truncate">
                  <DotMatrixText
                    text={wideMode === 'centered' ? 'Wide: Center' : 'Wide: Auto'}
                    size="ui"
                    wrap={false}
                  />
                </span>
              )}
            </span>
          </button>

          <div className={cn('flex items-center', railCompact ? 'justify-center' : 'gap-2')}>
            <ThinkingSphere
              size={36}
              dotCount={64}
              ariaLabel="Open quick search (⌘K)"
              onClick={() => setCommandOpen(true)}
            />
            {!railCompact && (
              <button
                type="button"
                onClick={() => setCommandOpen(true)}
                aria-label="Search apps and records"
                className="t-press flex-1 min-w-0 flex items-center justify-between gap-2 rounded-xl border border-border/60 bg-background/60 h-8 px-3 text-xs text-muted-foreground hover:text-foreground hover:border-primary/40 transition-colors"
              >
                <span className="flex items-center gap-2 min-w-0 truncate">
                  <AppIcon icon={SFAppleTerminalFill} className="h-3.5 w-3.5 text-primary shrink-0" />
                  <DotMatrixText text="Search" size="ui" wrap={false} />
                </span>
                <kbd className="inline-flex h-5 items-center rounded border border-border/70 bg-card/80 px-1 text-xs font-mono text-muted-foreground">
                  ⌘K
                </kbd>
              </button>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
