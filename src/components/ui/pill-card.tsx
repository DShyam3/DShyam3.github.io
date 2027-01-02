import { useLayoutEffect, useRef, type ComponentPropsWithoutRef } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from '@/components/ui/icons';
import { useOpenerFocus } from '@/components/layout/useReturnFocus';
import { cn } from '@/lib/utils';
import { ignoreOverlayPointerDown } from './dismiss-on-release';
import { SheetOverlay } from './sheet';

/** Kept between the card and the edge of the screen. */
const EDGE = 12;
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';

/** Keeps the card centred in the viewport (and in the visible strip above a phone's soft keyboard). */
function CenterCard() {
  const anchor = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const card = anchor.current?.parentElement;
    if (!card) return;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    const place = () => {
      // A phone's keyboard covers the page without resizing it, so the card keeps to the part still showing. Pinching in shrinks that part too, and is left alone.
      const view = window.visualViewport;
      const showing = view && Math.abs(view.scale - 1) < 0.01 && document.documentElement.clientHeight - view.height > 150 ? view : null;
      card.style.maxHeight = showing ? `calc(${Math.max(0, Math.round(showing.height - 2 * EDGE))}px - env(safe-area-inset-top))` : '';
      const { offsetWidth: w, offsetHeight: h } = card;
      const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
      const left = Math.max(EDGE, Math.round((viewportWidth - w) / 2));
      const top = showing
        ? Math.round(showing.offsetTop + Math.max(EDGE, (showing.height - h) / 2))
        : Math.max(EDGE, Math.round((window.innerHeight - h) / 2));
      card.style.left = `${left}px`;
      card.style.top = showing
        ? `max(${EDGE}px + env(safe-area-inset-top), ${top}px)`
        : `clamp(${EDGE}px + env(safe-area-inset-top), ${top}px, 100dvh - ${h + EDGE}px - env(safe-area-inset-bottom))`;
    };
    place();

    const anim = card.animate?.(
      still ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'scale(0.96)' }, { opacity: 1, transform: 'scale(1)' }],
      { duration: still ? 140 : 180, easing: EASE },
    );

    const sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    sizes?.observe(card);
    window.addEventListener('resize', place);
    window.visualViewport?.addEventListener('resize', place);
    window.visualViewport?.addEventListener('scroll', place);
    return () => {
      anim?.cancel();
      sizes?.disconnect();
      window.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('scroll', place);
    };
  }, []);

  return <span ref={anchor} aria-hidden="true" className="hidden" />;
}

/**
 * The content of a `Sheet` or `Dialog` that opens centred in the middle of the
 * screen. `className` sizes the card (`sm:max-w-lg`); its insides are one
 * scrolling column.
 */
export function PillCardContent({ className, bodyClassName, children, onPointerDownOutside, onOpenAutoFocus, onCloseAutoFocus, ...props }: ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & { bodyClassName?: string }) {
  // Most open from state rather than a Trigger; see useOpenerFocus.
  const openerFocus = useOpenerFocus(onOpenAutoFocus, onCloseAutoFocus);
  return (
    <DialogPrimitive.Portal>
      <SheetOverlay />
      <DialogPrimitive.Content
        className={cn('glass pill-card fixed z-50 flex max-h-[calc(100dvh_-_1.5rem_-_env(safe-area-inset-top)_-_env(safe-area-inset-bottom))] w-[calc(100vw-1.5rem)] max-w-md flex-col overflow-hidden rounded-2xl text-card-foreground outline-none', className)}
        onPointerDownOutside={ignoreOverlayPointerDown(onPointerDownOutside)}
        {...openerFocus}
        {...props}
      >
        <div className={cn('app-scroll flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overflow-x-hidden overscroll-contain p-4 sm:p-6 [&>:first-child:not(form)]:pr-10 [&>:first-child]:text-left [&>form:first-child>:first-child]:pr-10', bodyClassName)}>{children}</div>
        <DialogPrimitive.Close className="absolute right-2 top-2 grid size-11 place-items-center rounded-full bg-card text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground">
          <X className="size-4" aria-hidden="true" />
          <span className="sr-only">Close</span>
        </DialogPrimitive.Close>
        <CenterCard />
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}
