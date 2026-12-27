import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { AppIcon, getSectionIcon } from '@/components/ui/icon';
import { SFTextformatSize } from '@/components/ui/sf-symbols';
import { useAuth } from '@/contexts/AuthContext';
import { useDisplayMode } from '@/contexts/DisplayModeContext';
import { Button } from '@/components/ui/button';
import { useSiteNavLinks, type SiteNavLink } from './navLinks';
import { startAfresh } from '@/hooks/useScrollPlace';
import { appAddress } from '@/lib/last-address';
import { cn } from '@/lib/utils';
import { socialIcons } from '@/components/icons/SocialIcons';
import { SITE } from '@/config/site';

const DEV_LINK: Pick<SiteNavLink, 'id' | 'to' | 'label' | 'accentHsl'> = { id: 'dev', to: '/dev', label: 'Dev' };

/**
 * The site nav, at every width.
 *
 * It replaced a strip of thirteen Doto labels that only fitted from about
 * 1400px and side-scrolled with a hidden scrollbar below that. The strip is
 * gone rather than kept for wide screens: one nav that behaves the same on
 * every screen beats two that diverge, and dropping the second header row
 * gives the card wall back 41px on every one of them.
 *
 * A disclosure rather than a drawer or an overlay: it opens downward from the
 * header's own bottom edge, in the header's colours, and closes on Escape, on
 * a click outside and on navigating. Nothing slides in from off-screen, which
 * would have been the one piece of motion on the site that came from
 * somewhere other than where you clicked.
 *
 * Both halves are returned as a fragment so the panel's `absolute` resolves
 * against `header.app-header` -- the button sits in the header's right-hand
 * cluster, while the panel spans the full header width underneath it.
 */
export function NavMenu({ className }: { className?: string }) {
  const { largerDisplay, toggleDisplaySize } = useDisplayMode();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const { isAdmin } = useAuth();
  const siteLinks = useSiteNavLinks();
  // The side rail has Dev for the owner; a phone has no rail.
  const links = isAdmin ? [...siteLinks, DEV_LINK] : siteLinks;
  const panelId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // Close on navigating. The panel is not unmounted by the route change --
  // it lives in the shell, which outlives every page.
  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  // Travel's globe and Home's constellation draw without end, and rest while the menu lies over them.
  useEffect(() => {
    document.documentElement.toggleAttribute('data-menu-open', open);
    return () => document.documentElement.removeAttribute('data-menu-open');
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      // Escape has to hand focus back, or a keyboard user is dropped at the
      // top of the document with no idea where they were.
      buttonRef.current?.focus();
    };

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target)) return;
      if (buttonRef.current?.contains(target)) return;
      setOpen(false);
    };

    document.addEventListener('keydown', onKeyDown);
    // Capture, so a click that lands on something which stops propagation
    // still closes the panel.
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, [open]);

  return (
    <>
      {/* Deliberately not the ghost Button: that variant hovers to
          `bg-accent`, which is orange here. It reads fine behind a 36px icon
          square like the theme toggle, but as a wide labelled block it
          announced itself louder than anything else in the header. This is
          the link it replaces, styled as one. */}
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={panelId}
        className={cn(
          'nav-link flex flex-shrink-0 items-center justify-center gap-2 rounded',
          'max-[699px]:h-11 max-[699px]:w-11',
          'ring-offset-background hover:bg-secondary/70 focus-visible:outline-none',
          'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
          // The fill alone marks the open state. `nav-link-active` also
          // brings text-foreground, font-bold and a 1.04 scale, which
          // thickened and darkened the glyph's dots on open -- the one thing
          // in the header that should look identical in both states, since
          // it is the same nine cells either way.
          open && 'bg-secondary/70',
          className,
        )}
      >
        <span aria-hidden="true" className="relative flex h-4 w-4 items-center justify-center">
          <span
            className={cn(
              'absolute h-0.5 w-3.5 rounded-full bg-primary transition-transform duration-200',
              open ? 'translate-y-0 rotate-45' : '-translate-y-1 rotate-0',
            )}
          />
          <span
            className={cn(
              'absolute h-0.5 w-3.5 rounded-full bg-primary transition-transform duration-200',
              open ? 'translate-y-0 -rotate-45' : 'translate-y-1 rotate-0',
            )}
          />
        </span>
        {/* Labelled from 700px. Below that the header is one row and has no
            width for the word: the glyph alone is a 44px target between the
            search and theme buttons, and the screen-reader text below still
            names it.

            Both words occupy the same grid cell, so the button is always as
            wide as the longer of the two and only the text changes on open.
            Swapping one label for the other reflowed the button, which
            dragged the glyph left by the width of a character -- the one
            part of the control that should never move, since it is the same
            nine cells in both states. */}
        <span className="grid max-[699px]:hidden">
          <DotMatrixText
            text="MENU"
            size="xs"
            className={cn('col-start-1 row-start-1', open && 'invisible')}
          />
          <DotMatrixText
            text="CLOSE"
            size="xs"
            className={cn('col-start-1 row-start-1', !open && 'invisible')}
          />
        </span>
        <span className="sr-only">
          {open ? 'Close navigation menu' : 'Open navigation menu'}
        </span>
      </button>

      <div
        id={panelId}
        ref={panelRef}
        hidden={!open}
        data-open={open ? 'true' : 'false'}
        className="navigation-panel dynamic-menu-panel absolute left-2 right-2 top-full z-40 mt-2 overflow-hidden rounded-lg border border-border bg-background p-1 shadow-[0_2px_4px_-2px_hsl(30_10%_15%/0.12),0_18px_40px_-12px_hsl(30_10%_15%/0.28)] md:left-0 md:right-0 dark:shadow-[0_2px_4px_-2px_hsl(0_0%_0%/0.5),0_18px_40px_-12px_hsl(0_0%_0%/0.7)]"
      >
        {/* The frame stands still and only this moves, so nothing slides over the frame's edge. As tall as the screen
            has room for under the header: on most phones that is all of it, and nothing scrolls. */}
        <div className="app-scroll max-h-[calc(100dvh-6rem)] overflow-y-auto landscape:max-h-[calc(100dvh-9.5rem)] rounded-md p-1 sm:p-2">
          <nav
            aria-label="App switcher"
            // Two across where the longest name, Inspiration, fits; one across on the narrowest phones and in the larger size.
            className="grid grid-cols-[repeat(auto-fit,minmax(9.25rem,1fr))] sm:grid-cols-3 lg:grid-cols-4"
          >
            {links.map((link, idx) => {
              const active = location.pathname === link.to || (link.to !== '/' && location.pathname.startsWith(`${link.to}/`));
              const SectionIcon = getSectionIcon(link.to);
              const accentStyle = {
                ...(link.accentHsl ? { '--section-colour': link.accentHsl } : {}),
                '--item-idx': Math.min(idx, 10),
              } as CSSProperties;
              return (
                <Link
                  key={link.to}
                  to={appAddress(link.to, location.pathname)}
                  // The address may stay the same, and then nothing else would close the panel.
                  onClick={active ? press => {
                    startAfresh(link.to, location.pathname, press);
                    setOpen(false);
                    buttonRef.current?.focus();
                  } : undefined}
                  data-section={link.id}
                  style={accentStyle}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'nav-link dynamic-menu-item min-w-0 overflow-hidden rounded-lg transition-colors',
                    active && 'nav-link-active bg-secondary/60',
                  )}
                >
                  <AppIcon
                    icon={SectionIcon}
                    active={active}
                    className={cn(
                      'h-3.5 w-3.5 shrink-0',
                      active ? 'text-[hsl(var(--ribbon-foreground))]' : 'text-[hsl(var(--section-colour))]',
                    )}
                  />
                  <span className="min-w-0 truncate">
                    <DotMatrixText
                      text={link.label}
                      size="ui"
                      wrap={false}
                      className="nav-label"
                    />
                  </span>
                </Link>
              );
            })}
          </nav>
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t pt-4">
            <Button variant={largerDisplay ? 'secondary' : 'outline'} onClick={toggleDisplaySize} aria-pressed={largerDisplay} aria-label={`Display size: ${largerDisplay ? 'Larger' : 'Standard'}`}>
              <AppIcon icon={SFTextformatSize} className="h-4 w-4" />
              <DotMatrixText
                text={`Size: ${largerDisplay ? 'Larger' : 'Standard'}`}
                size="ui"
                wrap={false}
              />
            </Button>
            {/* The header's social button is hidden below 700px, so the links live here on a phone. */}
            <div className="ml-auto flex items-center min-[700px]:hidden">
              {SITE.socials.map(({ label, href, icon }) => {
                const Icon = socialIcons[icon];
                return (
                  <a
                    key={label}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={label}
                    className="flex min-h-11 min-w-11 items-center justify-center rounded text-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-secondary/50"
                  >
                    <Icon className="h-5 w-5" />
                  </a>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
