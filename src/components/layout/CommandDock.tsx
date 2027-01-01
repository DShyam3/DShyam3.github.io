import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTheme } from 'next-themes';
import { useWorkspaceInspector } from '@/contexts/WorkspaceInspectorContext';
import { useAuth } from '@/contexts/AuthContext';
import { useDisplayMode } from '@/contexts/DisplayModeContext';
import { AppIcon, getSectionIcon } from '@/components/ui/icon';
import { ArrowUpRight, Monitor, Moon, User, LayoutGrid, Sun, Activity, X, Search } from '@/components/ui/icons';
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { DialogOverlay } from '@/components/ui/dialog';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { ignoreOverlayPointerDown } from '@/components/ui/dismiss-on-release';
import { markManualOverride } from '@/hooks/useTimeBasedTheme';
import { startAfresh } from '@/hooks/useScrollPlace';
import { appAddress } from '@/lib/last-address';
import { cn } from '@/lib/utils';
import { useSiteNavLinks } from './navLinks';
import { useReturnFocus } from './useReturnFocus';
import { useSiteSearch } from './useSiteSearch';

const appPath = (to: string) => `/${to.split(/[/?]/)[1]}`;

/**
 * The bar above the footer and the ⌘K palette it opens: jump to a section,
 * find a record by its title, or run a quick display/theme toggle.
 *
 * Powered by `cmdk` (`shouldFilter={false}` + `loop`) inside a zero-animation
 * Radix Dialog (per Emil Kowalski's Raycast principle: 100+/day keyboard
 * actions never animate open/close).
 */
export function CommandDock() {
  const { commandOpen, setCommandOpen, dismissDockedDetail } = useWorkspaceInspector();
  const links = useSiteNavLinks();
  const navigate = useNavigate();
  const location = useLocation();
  const { pathname } = location;
  const { isAdmin, session } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();
  const { largerDisplay, toggleDisplaySize, railCollapsed, toggleRail } = useDisplayMode();
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const returnFocus = useReturnFocus();
  const [query, setQuery] = useState('');
  const [selectedValue, setSelectedValue] = useState('');

  useEffect(() => {
    if (!commandOpen) return;
    setQuery('');
    setSelectedValue('');
  }, [commandOpen]);

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        // Holding the keys would otherwise toggle the palette on every repeat.
        if (event.repeat) return;
        setCommandOpen(!commandOpen);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commandOpen, setCommandOpen]);

  const normalizedQuery = query.trim().toLowerCase();
  const { searching, groups, pending, loading, failed } = useSiteSearch(query, commandOpen, links);

  const filteredLinks = useMemo(() => {
    if (!normalizedQuery) return links;
    return links.filter(
      (link) =>
        link.label.toLowerCase().includes(normalizedQuery) ||
        link.to.toLowerCase().includes(normalizedQuery),
    );
  }, [links, normalizedQuery]);

  // Signing in or out comes back to the page it was opened from, as from the header.
  const openAuth = useCallback(() => {
    returnFocus.forget();
    if (location.pathname !== '/auth') navigate('/auth', { state: { from: `${location.pathname}${location.search}${location.hash}` } });
  }, [location, navigate, returnFocus]);

  const quickActions = useMemo(() => {
    const isDark = resolvedTheme !== 'light';
    const all = [
      {
        key: 'action:theme',
        label: isDark ? 'Switch to Light theme' : 'Switch to Dark theme',
        hint: 'Theme',
        keywords: 'theme dark light mode appearance colour color',
        Icon: isDark ? Sun : Moon,
        run: () => {
          markManualOverride();
          setTheme(isDark ? 'light' : 'dark');
        },
      },
      {
        key: 'action:display',
        label: largerDisplay ? 'Standard reading size' : 'Larger reading size',
        hint: largerDisplay ? 'Standard' : 'Larger',
        keywords: 'display size zoom text font larger standard reading',
        Icon: Monitor,
        run: () => toggleDisplaySize(),
      },
      {
        key: 'action:rail',
        label: railCollapsed ? 'Show apps sidebar' : 'Hide apps sidebar',
        hint: railCollapsed ? 'Sidebar' : 'Standalone',
        keywords: 'sidebar rail focus standalone mode apps switcher',
        Icon: LayoutGrid,
        run: () => toggleRail(),
      },
      ...(isAdmin ? [{
        key: 'action:dev',
        label: 'Dev Status',
        hint: '/dev',
        keywords: 'dev status service diagnostics health',
        Icon: Activity,
        run: () => {
          returnFocus.forget();
          navigate('/dev');
        },
      }] : []),
      {
        key: 'action:auth',
        label: session ? 'Sign out' : 'Sign in',
        hint: 'Owner',
        keywords: 'sign in out log login logout auth admin owner',
        Icon: User,
        run: openAuth,
      },
    ];
    if (!normalizedQuery) return all;
    return all.filter(
      (item) =>
        item.label.toLowerCase().includes(normalizedQuery) ||
        item.keywords.includes(normalizedQuery),
    );
  }, [resolvedTheme, setTheme, largerDisplay, toggleDisplaySize, railCollapsed, toggleRail, normalizedQuery, isAdmin, session, navigate, openAuth, returnFocus]);

  const handleSelectRoute = (to: string) => {
    returnFocus.forget();
    setCommandOpen(false);
    startAfresh(to, pathname);
    navigate(appAddress(to, pathname));
  };

  const handleOpen = (to: string) => {
    returnFocus.forget();
    setCommandOpen(false);
    // Travel holds its open city or booking itself, and would keep it over the next one.
    if (pathname === '/travel' && to.startsWith('/travel')) dismissDockedDetail();
    navigate(to);
  };

  // Finance looks for it itself, so no figure or payee shows here. The words never go in the address,
  // which the browser remembers, and a Finance page already open keeps its filters.
  const openFinance = () => {
    returnFocus.forget();
    setCommandOpen(false);
    navigate(pathname.startsWith('/finance') ? { pathname, search: location.search } : '/finance', { state: { find: query.trim() } });
  };

  const handleSelectAction = (run: () => void) => {
    run();
    setCommandOpen(false);
  };

  return (
    <>
      {/* From md only: below it the header's search button opens the same
          palette, and a second bar would cost a phone 56px. */}
      <div className="hidden md:block shrink-0 wide-container relative z-30 pb-2 pt-1">
        <div className="flex items-center rounded-2xl border border-border/60 bg-card min-h-11 px-3">
          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            className="t-press flex flex-1 min-w-0 items-center justify-between gap-2 rounded-xl px-2 py-1 text-left text-xs text-muted-foreground hover:text-foreground transition-colors"
          >
            <span className="flex items-center gap-2 min-w-0 truncate">
              <AppIcon icon={Search} className="h-3.5 w-3.5 text-primary shrink-0" />
              <span className="truncate">
                <DotMatrixText text="Search apps and records" size="ui" wrap={false} />
              </span>
            </span>
            <kbd className="shrink-0 inline-flex h-5 items-center rounded border border-border/70 bg-background/80 px-1 font-mono text-xs text-muted-foreground">
              ⌘K
            </kbd>
          </button>
        </div>
      </div>

      <DialogPrimitive.Root open={commandOpen} onOpenChange={setCommandOpen}>
        <DialogPrimitive.Portal>
          <DialogOverlay className="bg-background/75 !animate-none" />
          <DialogPrimitive.Content
            data-command-dock=""
            aria-describedby={undefined}
            onOpenAutoFocus={(event) => {
              returnFocus.remember();
              event.preventDefault();
              inputRef.current?.focus();
            }}
            onCloseAutoFocus={returnFocus.restore}
            onPointerDownOutside={ignoreOverlayPointerDown()}
            className="!fixed left-1/2 top-3 z-50 flex max-h-[82dvh] w-[calc(100%-1.5rem)] max-w-2xl -translate-x-1/2 flex-col overflow-hidden rounded-2xl border border-border/75 bg-popover shadow-2xl focus:outline-none sm:top-6 sm:w-[calc(100%-3rem)] md:top-16"
          >
            <DialogPrimitive.Title className="sr-only">
              Search apps and records
            </DialogPrimitive.Title>

            <Command
              shouldFilter={false}
              loop
              value={selectedValue}
              onValueChange={setSelectedValue}
              className="bg-transparent"
            >
              <CommandInput
                ref={inputRef}
                value={query}
                onValueChange={setQuery}
                placeholder="Search apps and records"
                aria-label="Search apps and records"
                aria-controls={listId}
                autoComplete="off"
                spellCheck={false}
                trailing={
                  <>
                    {query ? (
                      <button
                        type="button"
                        onClick={() => {
                          setQuery('');
                          inputRef.current?.focus();
                        }}
                        className="t-press rounded-md px-2 py-1 text-xs text-muted-foreground hover:text-foreground"
                      >
                        Clear
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setCommandOpen(false)}
                      aria-label="Close search"
                      className="t-press inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border/60 bg-background/60 text-muted-foreground hover:text-foreground transition-colors"
                    >
                      <AppIcon icon={X} className="h-3.5 w-3.5" />
                    </button>
                  </>
                }
              />

              <CommandList id={listId} aria-label="Results">
                {filteredLinks.length > 0 ? (
                  <CommandGroup
                    heading={<span className="readout-label"><DotMatrixText text={`Apps (${filteredLinks.length})`} size="ui" /></span>}
                    className="[&_[cmdk-group-items]]:grid [&_[cmdk-group-items]]:grid-cols-1 sm:[&_[cmdk-group-items]]:grid-cols-2 [&_[cmdk-group-items]]:gap-2"
                  >
                    {filteredLinks.map((link) => {
                      const itemValue = `route:${link.to}`;
                      const SectionIcon = getSectionIcon(link.to);
                      const accentStyle = link.accentHsl
                        ? ({ '--section-colour': link.accentHsl } as CSSProperties)
                        : undefined;
                      return (
                        <CommandItem
                          key={link.to}
                          value={itemValue}
                          data-section={link.id}
                          style={accentStyle}
                          onSelect={() => handleSelectRoute(link.to)}
                          className="gap-2 text-xs"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <AppIcon
                              icon={SectionIcon}
                              className="h-3.5 w-3.5 text-[hsl(var(--section-colour))]"
                            />
                            <span className="truncate text-foreground">
                              <DotMatrixText text={link.label} size="ui" wrap={false} />
                            </span>
                          </span>
                          <span className="font-mono text-xs text-muted-foreground">{link.to}</span>
                        </CommandItem>
                      );
                    })}
                  </CommandGroup>
                ) : null}

                {groups.map(({ app, hits, total }) => (
                  <CommandGroup
                    key={app}
                    heading={
                      <span className="readout-label flex items-center gap-2">
                        <AppIcon icon={getSectionIcon(appPath(hits[0].to))} className="h-3.5 w-3.5 shrink-0" />
                        <DotMatrixText text={`${app} (${hits.length < total ? `${hits.length} of ${total}` : total})`} size="ui" />
                      </span>
                    }
                    className="[&:not(:first-child)]:mt-4 [&_[cmdk-group-items]]:grid [&_[cmdk-group-items]]:grid-cols-1 [&_[cmdk-group-items]]:gap-2"
                  >
                    {hits.map((hit) => (
                      <CommandItem key={hit.key} value={`record:${hit.key}`} onSelect={() => handleOpen(hit.to)} className="gap-3">
                        <span className="min-w-0">
                          <span className="block truncate text-xs font-medium text-foreground">{hit.title}</span>
                          {hit.subtitle ? <span className="block truncate text-xs text-muted-foreground">{hit.subtitle}</span> : null}
                        </span>
                        <AppIcon
                          icon={ArrowUpRight}
                          className={cn('h-3.5 w-3.5 shrink-0 text-muted-foreground', selectedValue === `record:${hit.key}` && 'text-primary')}
                        />
                      </CommandItem>
                    ))}
                  </CommandGroup>
                ))}
                {/* Last in, so the first result has the highlight when Enter is pressed. */}
                {searching && isAdmin && !loading ? (
                  <CommandGroup className="mt-2">
                    <CommandItem value="finance:find" onSelect={openFinance} className="gap-3">
                      <span className="flex min-w-0 items-center gap-2 text-xs">
                        <AppIcon icon={getSectionIcon('/finance')} className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">Look for “{query.trim()}” in Finance</span>
                      </span>
                      <AppIcon icon={ArrowUpRight} className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    </CommandItem>
                  </CommandGroup>
                ) : null}

                {quickActions.length > 0 ? (
                  <CommandGroup
                    heading={<span className="readout-label"><DotMatrixText text={`Quick actions (${quickActions.length})`} size="ui" /></span>}
                    className="mt-4 border-t border-border/50 pt-4 [&_[cmdk-group-items]]:grid [&_[cmdk-group-items]]:grid-cols-1 sm:[&_[cmdk-group-items]]:grid-cols-2 [&_[cmdk-group-items]]:gap-2"
                  >
                    {quickActions.map((action) => {
                      const Icon = action.Icon;
                      return (
                        <CommandItem
                          key={action.key}
                          value={action.key}
                          onSelect={() => handleSelectAction(action.run)}
                          className="gap-2 text-xs"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <Icon className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
                            <span className="truncate text-foreground">{action.label}</span>
                          </span>
                          <span className="font-mono text-xs text-muted-foreground">{action.hint}</span>
                        </CommandItem>
                      );
                    })}
                  </CommandGroup>
                ) : null}
              </CommandList>
              {/* Outside the list, which may hold only options. Always there, or its words would not be spoken. */}
              <div role="status" className="px-4 text-xs text-muted-foreground [&>p]:pb-4">
                {failed ? <p className="text-destructive">Could not load some records.</p> : null}
                {pending ? <p>Loading records…</p>
                  : searching && !failed && !groups.length && !filteredLinks.length ? <p>Nothing matches.</p> : null}
              </div>

              <p
                aria-hidden="true"
                className="max-md:hidden border-t border-border/50 px-4 py-2 font-mono text-xs text-muted-foreground"
              >
                ↑↓ move · ↵ open · esc close
              </p>
            </Command>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </>
  );
}
