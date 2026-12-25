import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, type NavigateFunction } from 'react-router-dom';

/** Changes the view the address names, without a Back step. Null takes a part out. */
export const putInAddress = (navigate: NavigateFunction, changes: Record<string, string | null>): void => {
  // Read from the browser, so two changes in one press add up.
  const params = new URLSearchParams(window.location.search);
  const before = params.toString();
  for (const [key, value] of Object.entries(changes)) {
    if (value === null) params.delete(key);
    else params.set(key, value);
  }
  // The record a link named has been shown by now: kept, it would be shown again over this choice.
  const { revealId, ...state } = (window.history.state?.usr ?? {}) as Record<string, unknown>;
  if (params.toString() === before && !revealId) return;
  navigate({ search: params.toString() }, { replace: true, state });
};

/**
 * Runs `send` once typing pauses, or before the next press does anything: a press can open something with a
 * Back step of its own, and the words have to be in the address before it. Returns what cancels it.
 */
export function afterTyping(send: () => void, wait: number): () => void {
  const stop = () => {
    window.clearTimeout(timer);
    document.removeEventListener('pointerdown', now, true);
    document.removeEventListener('keydown', onKey, true);
  };
  const now = () => { stop(); send(); };
  const onKey = (event: KeyboardEvent) => { if (event.key === 'Enter') now(); };
  const timer = window.setTimeout(now, wait);
  document.addEventListener('pointerdown', now, true);
  document.addEventListener('keydown', onKey, true);
  return stop;
}

/** One part of the view. The page answers at once; the address follows, after `wait` for typed text. */
function useAddressPart(key: string, wait = 0) {
  const navigate = useNavigate();
  const asked = new URLSearchParams(useLocation().search).get(key);
  const [held, hold] = useState({ asked, sent: asked, now: asked });
  // The address moved by itself: Back, or a press on the app already open.
  if (held.asked !== asked) hold({ asked, sent: asked, now: asked === held.sent ? held.now : asked });

  const cancel = useRef<(() => void) | undefined>();
  useEffect(() => () => cancel.current?.(), []);
  const set = useCallback((now: string | null) => {
    hold((was) => ({ ...was, now }));
    const send = () => {
      hold((was) => ({ ...was, sent: now }));
      putInAddress(navigate, { [key]: now });
    };
    cancel.current?.();
    if (wait && now) cancel.current = afterTyping(send, wait);
    else send();
  }, [key, wait, navigate]);
  return [held.now, set] as const;
}

/**
 * A view choice kept in the address, so it is there on coming back (see last-address.ts). One the page no
 * longer offers falls back to the usual one, which the address leaves out. Dates come as a pattern.
 */
export function useChoice<T extends string>(key: string, options: readonly T[] | RegExp, usual: T): [T, (next: T) => void] {
  const [asked, ask] = useAddressPart(key);
  const choose = useCallback((next: T) => ask(next === usual ? null : next), [ask, usual]);
  const offered = options instanceof RegExp ? options.test(asked ?? '') : (options as readonly (string | null)[]).includes(asked);
  return [offered ? asked as T : usual, choose];
}

/** The text in a page's search box. Safari refuses more than 100 address changes in 30 seconds. */
export function useSearchText(): [string, (next: string) => void] {
  const [text, ask] = useAddressPart('q', 250);
  return [text ?? '', useCallback((next: string) => ask(next || null), [ask])];
}

/** How many rows of a long list are drawn. A place further down could not be found again without them. */
export function useShown(key: string, first: number): [number, (next: number) => void] {
  const [shown, show] = useChoice<string>(key, /^[1-9]\d{0,3}$/, String(first));
  return [Number(shown), useCallback((next: number) => show(String(next)), [show])];
}
