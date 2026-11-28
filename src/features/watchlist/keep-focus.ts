import { useEffect, useRef, type FocusEvent, type RefObject } from 'react';

/**
 * Where focus goes when the focused control in a list is gone: into the same
 * item if it is still there (a franchise card that lost one entry's buttons),
 * else the item now in its place, else the last one; null when none is left.
 */
export function focusFallbackIndex(keys: readonly string[], lost: { key: string; index: number }): number | null {
  const same = keys.indexOf(lost.key);
  if (same >= 0) return same;
  if (keys.length === 0) return null;
  return Math.min(lost.index, keys.length - 1);
}

const FOCUSABLE = 'button:not(:disabled), a[href]';
// Opened from the list (Rate, Seen it's date menu, a detail dialog): focus in
// one may come back to the list, so it neither replaces nor clears the record.
const OVERLAY = '[role="dialog"], [role="alertdialog"], [role="menu"], [data-radix-popper-content-wrapper]';

interface Focused { key: string; index: number; element: HTMLElement; row: HTMLElement | null; list: HTMLElement }

/**
 * Keeps keyboard focus in a list whose items leave under it: an answer (Add,
 * Seen it, Not interested) removes its own tile, and the browser would drop
 * focus to <body>. `keys` are the items in the order `items()` returns their
 * elements. `leaving` names an item still drawn but on its way out (a tile
 * held while its rating saves): focus waits for the render it leaves in.
 * Returns the handler for the list's onFocus.
 */
export function useKeepFocusInList(
  keys: readonly string[],
  items: () => HTMLElement[],
  { fallback, leaving }: { fallback?: RefObject<HTMLElement | null>; leaving?: (key: string) => boolean } = {},
) {
  const focused = useRef<Focused | null>(null);
  const previousKeys = useRef(keys);
  useEffect(() => {
    const before = previousKeys.current;
    previousKeys.current = keys;
    const was = focused.current;
    if (!was || was.element.isConnected) return;
    const active = document.activeElement;
    if (active && active !== document.body) {
      if (!active.closest(OVERLAY)) focused.current = null;
      return;
    }
    if (keys.includes(was.key) && leaving?.(was.key)) return;
    focused.current = null;
    // The entry row an answer was given in, when it stays (a franchise entry
    // now watched), else the item: never a card's own toggle first.
    const inRow = was.row?.isConnected ? was.row.querySelector<HTMLElement>(FOCUSABLE) : null;
    const place = before.indexOf(was.key);
    const index = focusFallbackIndex(keys, { key: was.key, index: place >= 0 ? place : was.index });
    const target = inRow ?? (index === null ? null : items()[index]?.querySelector<HTMLElement>(FOCUSABLE));
    // The replacement sits in the slot just left: no scroll.
    if (target) target.focus({ preventScroll: true });
    else if (index === null) fallback?.current?.focus();
  });
  // Focus or a click that lands outside the list, and outside anything it
  // opened, ends the record: a stale one could pull focus back later.
  useEffect(() => {
    const leave = (event: Event) => {
      const was = focused.current;
      const target = event.target;
      if (!was || !(target instanceof Element) || !target.isConnected) return;
      if (!was.list.contains(target) && !target.closest(OVERLAY)) focused.current = null;
    };
    document.addEventListener('focusin', leave);
    document.addEventListener('pointerdown', leave);
    return () => {
      document.removeEventListener('focusin', leave);
      document.removeEventListener('pointerdown', leave);
    };
  }, []);
  return (event: FocusEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    const list = event.currentTarget;
    // React bubbles portal focus (Rate, a menu, a dialog) through the tree;
    // whatever opened it stays the record.
    if (!list.contains(target)) return;
    const elements = items();
    const index = elements.findIndex((item) => item.contains(target));
    const row = index >= 0 ? target.closest('li') : null;
    focused.current = index >= 0 && keys[index] !== undefined
      ? { key: keys[index], index, element: target, row: row && elements[index].contains(row) ? row : null, list }
      : null;
  };
}
