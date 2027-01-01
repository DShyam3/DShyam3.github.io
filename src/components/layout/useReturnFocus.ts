import { useMemo, useRef } from 'react';

/** On a touch screen, focus in a box brings the keyboard up over what has just opened. */
export const focusOpensKeyboard = (): boolean => window.matchMedia?.('(pointer: coarse)').matches ?? false;

/**
 * Shared sheets and dialogs not yet closed, content element to opener. An
 * entry outlives its content by a tick, until the close handler runs.
 */
const openers = new Map<Element, HTMLElement | SVGElement>();

/**
 * A sheet that hands off to a dialog, as an account's card does to the one that edits it, has
 * gone (and taken the focused button with it) by the time the dialog opens,
 * since a Radix portal mounts a render late. That dialog returns to the
 * sheet's own opener. Only for a dialog opened in the same update: one that
 * mounts a task later (lazy, after an await) finds the entry gone.
 */
function handedOff(): HTMLElement | SVGElement | null {
  for (const [content, opener] of openers) if (!content.isConnected && opener.isConnected) return opener;
  return null;
}

/**
 * A menu item unmounts with its menu, so a dialog opened from one returns
 * focus to the button that opened the menu (Radix labels the menu by it).
 */
function lasting(element: HTMLElement | SVGElement): HTMLElement | SVGElement {
  const menu = element.closest<HTMLElement>('[role="menu"]');
  const triggerId = menu?.getAttribute('aria-labelledby');
  const trigger = triggerId ? document.getElementById(triggerId) : null;
  return trigger ?? element;
}

/**
 * Where focus goes when the button that opened a card has gone with the row it
 * was in, as Add does on a suggestion: the nearest heading made to take focus.
 */
function headingNear(element: Element | null): () => HTMLElement | null {
  const around: Element[] = [];
  for (let at = element; at && at !== document.body; at = at.parentElement) around.push(at);
  return () => {
    for (const at of around) {
      const heading = at.isConnected ? at.querySelector<HTMLElement>(':is(h1, h2, h3)[tabindex="-1"]') : null;
      if (heading) return heading;
    }
    return null;
  };
}

/**
 * Remembers what had focus when a Radix dialog opened and gives focus back to
 * it on close.
 *
 * Radix does this itself only for a dialog opened by its own `Trigger`: a
 * modal dialog cancels the default return and focuses `triggerRef`, which is
 * null for a dialog opened from state, so focus falls to `<body>`. The palette
 * and the inspector sheet are opened from several places and from the
 * keyboard, so they have no trigger; nor does a controlled `Sheet`.
 */
export function useReturnFocus() {
  const openerRef = useRef<HTMLElement | SVGElement | null>(null);
  const ifGoneRef = useRef<(() => HTMLElement | null) | null>(null);

  // Stable across renders: the methods only touch refs, and a caller may
  // list one in a hook's dependencies.
  return useMemo(() => ({
    /**
     * Call from `onOpenAutoFocus`, before focus has moved into the dialog.
     * `fallback` is used when nothing in particular has focus -- as when a
     * dialog opens because the element that had it was just hidden.
     * `ifGone` is where focus goes on close when the opener has left the
     * page, as a delete or reset button does once it has done its work.
     */
    remember: (fallback?: () => HTMLElement | SVGElement | null, ifGone?: () => HTMLElement | null) => {
      const active = document.activeElement;
      openerRef.current = (active instanceof HTMLElement || active instanceof SVGElement) && active !== document.body
        ? lasting(active)
        : fallback?.() ?? null;
      ifGoneRef.current = ifGone ?? null;
      return openerRef.current;
    },
    /**
     * Drop the opener, for a close that moves the visitor somewhere else:
     * focus should follow them to the new page, not jump back.
     */
    forget: () => {
      openerRef.current = null;
      ifGoneRef.current = null;
    },
    /** Pass as `onCloseAutoFocus`. */
    restore: (event: Event) => {
      const opener = openerRef.current;
      const ifGone = ifGoneRef.current;
      openerRef.current = null;
      ifGoneRef.current = null;
      const target = opener?.isConnected ? opener : ifGone?.() ?? null;
      if (!target?.isConnected) return;
      event.preventDefault();
      // The page stays where it was read to. A tap does not focus a button
      // in iOS Safari, so the opener can be a control far above the card
      // that was tapped, and scrolling it into view lost the reader's place.
      target.focus({ preventScroll: true });
    },
  }), []);
}

/**
 * The shared `SheetContent` and `DialogContent` wrap their autofocus handlers
 * with this, so every one of them returns focus to its opener on close, Radix
 * `Trigger` or not. A caller's own handlers run first; one that calls
 * `preventDefault` on close has placed focus itself and wins.
 */
export function useOpenerFocus(
  onOpenAutoFocus?: (event: Event) => void,
  onCloseAutoFocus?: (event: Event) => void,
) {
  const returnFocus = useReturnFocus();
  return {
    onOpenAutoFocus: (event: Event) => {
      const content = event.target as HTMLElement;
      // A Radix Trigger names its content in aria-controls and gets focus
      // back from Radix. Leave it to Radix: a click in Safari does not focus
      // the button, so the active element can be an older control.
      const trigger = content.id
        ? document.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(content.id)}"]`)
        : null;
      if (trigger) returnFocus.forget();
      const opener = trigger ?? returnFocus.remember(handedOff, headingNear(document.activeElement));
      if (opener) openers.set(content, opener);
      onOpenAutoFocus?.(event);
      if (!event.defaultPrevented && focusOpensKeyboard()) {
        event.preventDefault();
        content.focus({ preventScroll: true });
      }
    },
    onCloseAutoFocus: (event: Event) => {
      openers.delete(event.target as Element);
      onCloseAutoFocus?.(event);
      if (event.defaultPrevented) {
        returnFocus.forget();
      } else if (document.activeElement && document.activeElement !== document.body) {
        // Focus that did not leave with the content was placed since the
        // close, by the surface this one handed off to. It stays there.
        event.preventDefault();
        returnFocus.forget();
      } else {
        returnFocus.restore(event);
      }
    },
  };
}
