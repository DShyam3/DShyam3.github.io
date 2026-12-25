import { useEffect, useLayoutEffect, useRef, type MouseEvent, type RefObject } from 'react';
import { useLocation } from 'react-router-dom';
import { resolveAppByPath } from '@/apps/manifests';
import { ALL_APP_MANIFESTS } from '@/apps/useActiveApp';
import { asksForMore, pageOf, tabAddress, viewOf } from '@/lib/last-address';
import { recall, remember } from '@/lib/remember';

/** How long a slow page has to grow as far as its place, and then to settle around it. */
const GROW_MS = 30_000;
const SETTLE_MS = 4000;
/** Writing on every scroll event would stutter. */
const SAVE_EVERY_MS = 200;

/** From here on the page is the person's to scroll. */
const THEIRS = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

const placeKey = (pathname: string) => `place:${pageOf(pathname)}`;

/** The page's own list where one is marked and it scrolls at this size, or the middle card. */
const paneOf = (main: HTMLElement): HTMLElement => {
  const own = main.querySelector<HTMLElement>('[data-page-scroll]');
  return own && getComputedStyle(own).overflowY !== 'visible' ? own : main;
};

/** With these held the link opens somewhere else, and this page stays as it is. */
type Press = Pick<MouseEvent, 'metaKey' | 'ctrlKey' | 'shiftKey'>;

const fromTop = (path: string, here: string, press?: Press): void => {
  if (press?.metaKey || press?.ctrlKey || press?.shiftKey) return;
  remember(placeKey(path), null);
  const main = pageOf(here) === path ? document.getElementById('main') : null;
  if (main) paneOf(main).scrollTo(0, 0);
};

/** Pressing the app that is already open starts it from the top. */
export const startAfresh = (path: string, here: string, press?: Press): void => {
  if (here === path || resolveAppByPath(here, ALL_APP_MANIFESTS)?.basePath === path) fromTop(path, here, press);
};

/** An app's own tab: the page as it was left, or once it is lit, plain and from the top. */
export const tabLink = (to: string, here: string, lit = to === here) => ({
  to: lit ? to : tabAddress(to, here),
  onClick: lit ? (press: Press) => fromTop(to, here, press) : undefined,
});

/**
 * Keeps how far down each page was read, and opens it there again when it shows the same view. `keep` is
 * false where nothing may be written: a page that does not exist, or a private one with nobody signed in.
 */
export function useScrollPlace(mainRef: RefObject<HTMLElement | null>, keep: boolean): void {
  const { pathname, search, hash, state } = useLocation();
  const { revealId, words } = (state ?? {}) as { revealId?: unknown; words?: unknown };
  // "Skip to content" is no other list: only the site's own part links are.
  const more = !!words || (!!hash && hash !== '#content') || asksForMore(pathname, search);
  // That something was searched for, or asked for by a link, says the list is another one. The words are not kept.
  const view = viewOf(pathname, search) + (new URLSearchParams(search).has('q') ? '&q' : '') + (more ? '&more' : '');
  // A link to one record, or to a part of a page, scrolls to it by itself.
  const sent = !!revealId || more || pageOf(pathname) !== pathname;
  const now = useRef({ view, sent, keep });
  now.current = { view, sent, keep };
  const note = useRef<(() => void) | undefined>();

  useLayoutEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    const [, top, seen] = recall(placeKey(pathname))?.match(/^(\d+)(.*)$/) ?? [];
    let goal = !now.current.sent && seen === now.current.view ? Number(top) : 0;
    let place: string | null = null;
    let timer: number | undefined;

    const save = () => {
      timer = undefined;
      if (place !== null && now.current.keep) remember(placeKey(pathname), place);
      place = null;
    };
    note.current = () => {
      if (goal) return;
      place = `${Math.round(paneOf(main).scrollTop)}${now.current.view}`;
      timer ??= window.setTimeout(save, SAVE_EVERY_MS);
    };
    const onScroll = (event: Event) => {
      if (event.target === paneOf(main)) note.current?.();
    };

    // A page grows, and its loading blocks change height, so the place is set again at each change.
    let reached = false;
    const reach = () => {
      const pane = paneOf(main);
      pane.scrollTop = goal;
      if (reached || !goal || Math.abs(pane.scrollTop - goal) > 1) return;
      reached = true;
      window.clearTimeout(settled);
      settled = window.setTimeout(stop, SETTLE_MS);
    };
    const settling = new MutationObserver(reach);
    const stop = () => {
      goal = 0;
      settling.disconnect();
      window.clearTimeout(settled);
      for (const type of THEIRS) document.removeEventListener(type, stop, { capture: true });
    };
    let settled = window.setTimeout(stop, GROW_MS);
    reach();
    if (goal) {
      settling.observe(main, { childList: true, subtree: true });
      for (const type of THEIRS) document.addEventListener(type, stop, { capture: true, passive: true });
    } else stop();

    main.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => {
      stop();
      main.removeEventListener('scroll', onScroll, { capture: true });
      window.clearTimeout(timer);
      save();
    };
  }, [pathname, mainRef]);

  // A new filter or order moves no scrollbar, but the place now belongs to the new view.
  useEffect(() => note.current?.(), [view]);
}
