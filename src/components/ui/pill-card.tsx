import { useLayoutEffect, useRef, type ComponentPropsWithoutRef, type RefObject } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from '@/components/ui/icons';
import { useOpenerFocus } from '@/components/layout/useReturnFocus';
import { cn } from '@/lib/utils';
import { ignoreOverlayPointerDown } from './dismiss-on-release';
import { SheetOverlay } from './sheet';

/** Kept between the card and the edge of the screen. */
const EDGE = 12;
const OPENERS = 'button, a[href], [role="menuitem"], [role="button"]';

/**
 * The control just clicked, by pointer, key or screen reader. It goes before the
 * focused one: Safari does not focus a button on click, so there the focus is
 * still on whatever was used last. A key clears it, for cards opened by a shortcut.
 */
let clicked: Element | null = null;
if (typeof document !== 'undefined') {
  document.addEventListener('click', e => { clicked = e.target instanceof Element ? e.target.closest(OPENERS) : null; }, true);
  document.addEventListener('keydown', () => { clicked = null; }, true);
}
function opener(): Element | null {
  if (clicked?.isConnected) return clicked;
  return document.activeElement?.matches(OPENERS) ? document.activeElement : null;
}

const clamp = (value: number, max: number) => Math.max(EDGE, Math.min(value, max - EDGE));

/** Where the pill is, as a clip of the card, so the card can grow out of it and shrink back. */
function pillClip(pill: DOMRect, card: DOMRect): string {
  const gap = (n: number) => `${Math.max(0, Math.round(n))}px`;
  return `inset(${gap(pill.top - card.top)} ${gap(card.right - pill.right)} ${gap(card.bottom - pill.bottom)} ${gap(pill.left - card.left)} round ${Math.round(pill.height / 2)}px)`;
}
// Past the edge, so the card's own shadow is not cut off.
const OPEN_CLIP = 'inset(-72px round 22px)';
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';

/** The card is gone the moment it closes, so Enter cannot reach its Save again. An empty stand-in does the shrinking. */
function shrink(from: DOMRect, pill: Element) {
  const to = pill.getBoundingClientRect();
  if (to.width === 0) return;
  const ghost = document.createElement('div');
  ghost.className = 'pointer-events-none fixed z-50 rounded-2xl bg-card shadow-raised';
  Object.assign(ghost.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px` });
  document.body.append(ghost);
  const run = ghost.animate(
    [{ clipPath: OPEN_CLIP, opacity: 1 }, { opacity: 1, offset: 0.6 }, { clipPath: pillClip(to, from), opacity: 0 }],
    { duration: 220, easing: EASE },
  );
  run.onfinish = run.oncancel = () => ghost.remove();
}

/** Puts the card over its pill and grows it from there. Mounted with the card, so it runs once per opening. */
function GrowFromPill({ body }: { body: RefObject<HTMLDivElement> }) {
  const cover = useRef<HTMLSpanElement>(null);
  const pillRef = useRef<Element | null>(null);

  useLayoutEffect(() => {
    const card = cover.current?.parentElement;
    if (!card) return;
    pillRef.current ??= opener();
    const pill = pillRef.current;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    let at: DOMRect | null = null;
    const place = () => {
      // A phone's keyboard covers the page without resizing it, so the card keeps to the part still showing. Pinching in shrinks that part too, and is left alone.
      const view = window.visualViewport;
      const showing = view && Math.abs(view.scale - 1) < 0.01 && document.documentElement.clientHeight - view.height > 150 ? view : null;
      card.style.maxHeight = showing ? `${showing.height - 2 * EDGE}px` : '';
      const { offsetWidth: w, offsetHeight: h } = card;
      const now = pill?.getBoundingClientRect();
      // A pill that went away while its card is open leaves the card where it was.
      if (now && now.width > 0) at = now;
      // Lined up with whichever end of the pill is nearer its side of the screen.
      const left = !at ? (window.innerWidth - w) / 2 : at.left + at.width / 2 > window.innerWidth / 2 ? at.right - w : at.left;
      const top = at ? at.top : (window.innerHeight - h) / 2;
      card.style.left = `${clamp(left, window.innerWidth - w)}px`;
      card.style.top = showing ? `${showing.offsetTop + clamp(top, showing.height - h)}px` : `clamp(${EDGE}px + env(safe-area-inset-top), ${Math.round(top)}px, 100dvh - ${h + EDGE}px - env(safe-area-inset-bottom))`;
    };
    place();

    const from = pill?.getBoundingClientRect();
    if (from && from.width > 0 && !still) {
      card.animate?.([{ clipPath: pillClip(from, card.getBoundingClientRect()) }, { clipPath: OPEN_CLIP }], { duration: 280, easing: EASE });
      // Gone before the card is large: a white pill on a dark page would otherwise flash.
      cover.current!.style.backgroundColor = getComputedStyle(pill!).backgroundColor;
      cover.current!.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: 90, easing: 'ease-out' });
      body.current?.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 180, delay: 60, easing: 'ease-out', fill: 'backwards' });
    } else {
      card.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: 'ease-out' });
    }

    const sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    sizes?.observe(card);
    window.addEventListener('resize', place);
    window.visualViewport?.addEventListener('resize', place);
    window.visualViewport?.addEventListener('scroll', place);
    return () => {
      sizes?.disconnect();
      window.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('scroll', place);
      const from = card.getBoundingClientRect();
      // Only when the card has really gone: StrictMode runs this once more on a card still open.
      if (pill && !still) queueMicrotask(() => { if (!card.isConnected && 'animate' in card) shrink(from, pill); });
    };
  }, [body]);

  return <span ref={cover} aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-0" />;
}

/**
 * The content of a `Sheet` or `Dialog` that opens as a card out of the pill
 * that opened it, and shrinks back into it. `className` sizes the card
 * (`sm:max-w-lg`); its insides are one scrolling column.
 */
export function PillCardContent({ className, bodyClassName, children, onPointerDownOutside, onOpenAutoFocus, onCloseAutoFocus, ...props }: ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & { bodyClassName?: string }) {
  // Most open from state rather than a Trigger; see useOpenerFocus.
  const openerFocus = useOpenerFocus(onOpenAutoFocus, onCloseAutoFocus);
  const body = useRef<HTMLDivElement>(null);
  return (
    <DialogPrimitive.Portal>
      <SheetOverlay className="bg-black/25" />
      <DialogPrimitive.Content
        className={cn('pill-card fixed z-50 flex max-h-[calc(100dvh_-_1.5rem_-_env(safe-area-inset-top)_-_env(safe-area-inset-bottom))] w-[calc(100vw-1.5rem)] max-w-md flex-col overflow-hidden rounded-2xl bg-card text-card-foreground shadow-raised outline-none', className)}
        onPointerDownOutside={ignoreOverlayPointerDown(onPointerDownOutside)}
        {...openerFocus}
        {...props}
      >
        <div ref={body} className={cn('app-scroll flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overflow-x-hidden overscroll-contain p-4 sm:p-6 [&>:first-child:not(form)]:pr-10 [&>:first-child]:text-left [&>form:first-child>:first-child]:pr-10', bodyClassName)}>{children}</div>
        <DialogPrimitive.Close className="absolute right-2 top-2 grid size-11 place-items-center rounded-full bg-card text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground">
          <X className="size-4" aria-hidden="true" />
          <span className="sr-only">Close</span>
        </DialogPrimitive.Close>
        <GrowFromPill body={body} />
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}
