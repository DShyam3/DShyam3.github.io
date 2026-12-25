import { useEffect, useRef, type RefObject } from 'react';
import {
  createSpring,
  isSpringSettled,
  prefersReducedMotion,
  snapSpring,
  SPRINGS,
  stepSpring,
  tuneSpring,
  type SpringConfig,
} from './springs';

export interface StretchyIndicatorOptions {
  /** Primary axis of travel: `'x'` for horizontal tab pills, `'y'` for vertical dropdown highlights. */
  axis: 'x' | 'y';
  /** Leading-edge spring (stiffer — moves toward the target first). */
  lead?: SpringConfig;
  /** Trailing-edge spring (softer — lags behind to create the rubber stretch). */
  trail?: SpringConfig;
  /** CSS selector for the active/highlighted item inside `containerRef`. */
  activeSelector: string;
  /** Re-sync whenever this key changes (e.g. selected value). Optional if MutationObserver handles it. */
  activeKey?: string | number | null;
  /** Watch DOM attribute mutations (e.g. Radix `data-highlighted`) instead of only `activeKey`. */
  observeAttribute?: string;
}

/**
 * Shared asymmetric two-edge spring indicator (Design Bookmark Tab Pill + Spring Dropdown).
 * Drives an `aria-hidden` pill/highlight element directly via rAF and sleeps automatically once settled.
 */
export function useStretchyIndicator(
  containerRef: RefObject<HTMLElement | null>,
  indicatorRef: RefObject<HTMLElement | null>,
  {
    axis,
    lead = SPRINGS.lead,
    trail = SPRINGS.trail,
    activeSelector,
    activeKey,
    observeAttribute,
  }: StretchyIndicatorOptions,
): void {
  const prevCenterRef = useRef<number | null>(null);
  const syncRef = useRef<((snap: boolean) => void) | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    const indicator = indicatorRef.current;
    if (!container || !indicator) return;

    const reduced = prefersReducedMotion();
    const sStart = createSpring(0, lead, reduced);
    const sEnd = createSpring(0, lead, reduced);
    const sCrossStart = createSpring(0, SPRINGS.follow, reduced);
    const sCrossEnd = createSpring(0, SPRINGS.follow, reduced);
    const sAlpha = createSpring(0, SPRINGS.fade, reduced);

    let rafId: number | null = null;
    let lastTs = 0;
    let hasShown = false;

    const measureTarget = (snap: boolean) => {
      const active = container.querySelector<HTMLElement>(activeSelector);
      if (!active) {
        sAlpha.t = 0;
        if (reduced) snapSpring(sAlpha, 0);
        prevCenterRef.current = null;
        wake();
        return;
      }

      const cRect = container.getBoundingClientRect();
      const aRect = active.getBoundingClientRect();
      // Pressing a tab shrinks it for a moment, and an opening menu is still growing. Its size at rest is
      // the one to take, around the same centre. The highlight starts inside the container's border.
      const grown = container.offsetWidth ? cRect.width / container.offsetWidth || 1 : 1;
      const width = active.offsetWidth || aRect.width;
      const height = active.offsetHeight || aRect.height;
      const relLeft = (aRect.left + aRect.width / 2 - cRect.left) / grown - width / 2 - container.clientLeft + container.scrollLeft;
      const relTop = (aRect.top + aRect.height / 2 - cRect.top) / grown - height / 2 - container.clientTop + container.scrollTop;

      const nextStart = axis === 'x' ? relLeft : relTop;
      const nextEnd = axis === 'x' ? relLeft + width : relTop + height;
      const nextCrossStart = axis === 'x' ? relTop : relLeft;
      const nextCrossEnd = axis === 'x' ? relTop + height : relLeft + width;
      const center = (nextStart + nextEnd) / 2;

      const shouldSnap = snap || reduced || !hasShown || prevCenterRef.current === null;
      if (shouldSnap) {
        snapSpring(sStart, nextStart);
        snapSpring(sEnd, nextEnd);
        snapSpring(sCrossStart, nextCrossStart);
        snapSpring(sCrossEnd, nextCrossEnd);
        hasShown = true;
      } else {
        const forward = center >= (prevCenterRef.current ?? center);
        tuneSpring(forward ? sEnd : sStart, lead, reduced);
        tuneSpring(forward ? sStart : sEnd, trail, reduced);
        sStart.t = nextStart;
        sEnd.t = nextEnd;
        sCrossStart.t = nextCrossStart;
        sCrossEnd.t = nextCrossEnd;
      }

      prevCenterRef.current = center;
      sAlpha.t = 1;
      if (reduced) snapSpring(sAlpha, 1);
      wake();
    };

    const render = () => {
      const left = axis === 'x' ? sStart.x : sCrossStart.x;
      const width = Math.max(0, axis === 'x' ? sEnd.x - sStart.x : sCrossEnd.x - sCrossStart.x);
      const top = axis === 'x' ? sCrossStart.x : sStart.x;
      const height = Math.max(0, axis === 'x' ? sCrossEnd.x - sCrossStart.x : sEnd.x - sStart.x);

      indicator.style.transform = `translate3d(${left.toFixed(2)}px, ${top.toFixed(2)}px, 0)`;
      indicator.style.width = `${width.toFixed(2)}px`;
      indicator.style.height = `${height.toFixed(2)}px`;
      indicator.style.opacity = Math.max(0, Math.min(1, sAlpha.x)).toFixed(3);
    };

    const tick = (now: number) => {
      const dt = lastTs ? Math.min((now - lastTs) / 1000, 1 / 30) : 1 / 60;
      lastTs = now;

      stepSpring(sStart, dt);
      stepSpring(sEnd, dt);
      stepSpring(sCrossStart, dt);
      stepSpring(sCrossEnd, dt);
      stepSpring(sAlpha, dt);
      render();

      const settled =
        isSpringSettled(sStart, 0.05, 0.2) &&
        isSpringSettled(sEnd, 0.05, 0.2) &&
        isSpringSettled(sCrossStart, 0.05, 0.2) &&
        isSpringSettled(sCrossEnd, 0.05, 0.2) &&
        isSpringSettled(sAlpha, 0.005, 0.02);

      if (settled) {
        rafId = null;
        lastTs = 0;
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    function wake() {
      if (rafId === null) {
        lastTs = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    }

    syncRef.current = measureTarget;
    measureTarget(true);

    const observes = typeof ResizeObserver !== 'undefined';
    const ro = observes ? new ResizeObserver(() => measureTarget(true)) : null;
    ro?.observe(container);
    // An item can change width inside a container that does not, once its label's font arrives:
    // the active one then moves along, or onto another row. A travel under way only gets a new target.
    const itemRo = observes ? new ResizeObserver(() => measureTarget(rafId === null)) : null;
    for (const item of container.children) if (item !== indicator) itemRo?.observe(item);

    let mo: MutationObserver | null = null;
    if (observeAttribute && typeof MutationObserver !== 'undefined') {
      mo = new MutationObserver(() => measureTarget(false));
      mo.observe(container, {
        subtree: true,
        attributes: true,
        attributeFilter: [observeAttribute],
      });
    }

    const onPointerLeave = () => {
      if (!observeAttribute) return;
      if (!container.querySelector(activeSelector)) {
        sAlpha.t = 0;
        prevCenterRef.current = null;
        wake();
      }
    };
    container.addEventListener('pointerleave', onPointerLeave);

    return () => {
      syncRef.current = null;
      if (rafId !== null) cancelAnimationFrame(rafId);
      ro?.disconnect();
      itemRo?.disconnect();
      mo?.disconnect();
      container.removeEventListener('pointerleave', onPointerLeave);
    };
  }, [containerRef, indicatorRef, axis, lead, trail, activeSelector, observeAttribute]);

  // Trigger smooth spring travel when React state `activeKey` updates.
  useEffect(() => {
    if (observeAttribute) return;
    syncRef.current?.(false);
  }, [activeKey, observeAttribute]);
}
