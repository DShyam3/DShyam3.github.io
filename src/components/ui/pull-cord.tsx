import { useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import { useTheme } from 'next-themes';
import { markManualOverride } from '@/hooks/useTimeBasedTheme';
import { clamp, createSpring, isSpringSettled, prefersReducedMotion, stepSpring } from '@/lib/motion/springs';

const CLICK_PULL_PX = 24;
const CORD_SPRING = [260, 14] as const;

/**
 * Playful Pull Cord Light ↔ Dark Easter egg (Design Bookmark Pull Cord).
 * Sits unobtrusively beside the accessible ThemeToggle on desktop fine pointers;
 * pulling the brass bead past 24px clicks the theme switch with a spring snap-back.
 * Hidden on touch devices and under `prefers-reduced-motion: reduce`.
 */
export function PullCord() {
  const { resolvedTheme, setTheme } = useTheme();
  const cordRef = useRef<SVGLineElement>(null);
  const beadRef = useRef<SVGCircleElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const themeRef = useRef(resolvedTheme);
  themeRef.current = resolvedTheme;

  useEffect(() => {
    const btn = btnRef.current;
    if (!btn || prefersReducedMotion()) return;

    const pull = createSpring(0, CORD_SPRING, false);
    const sway = createSpring(0, [180, 10], false);
    let dragging = false;
    let startY = 0;
    let startX = 0;
    let triggered = false;
    let rafId: number | null = null;
    let lastTs = 0;

    const toggleTheme = () => {
      markManualOverride();
      const next = themeRef.current === 'dark' ? 'light' : 'dark';
      const apply = () => flushSync(() => setTheme(next));
      if (document.startViewTransition) {
        const vt = document.startViewTransition(apply);
        void vt.ready.catch(() => undefined);
      } else {
        apply();
      }
    };

    const render = () => {
      const y = 22 + pull.x;
      const x = 10 + sway.x;
      if (cordRef.current) {
        cordRef.current.setAttribute('x2', x.toFixed(2));
        cordRef.current.setAttribute('y2', y.toFixed(2));
      }
      if (beadRef.current) {
        beadRef.current.setAttribute('cx', x.toFixed(2));
        beadRef.current.setAttribute('cy', y.toFixed(2));
      }
    };

    const tick = (now: number) => {
      const dt = lastTs ? Math.min((now - lastTs) / 1000, 1 / 30) : 1 / 60;
      lastTs = now;
      stepSpring(pull, dt);
      stepSpring(sway, dt);
      render();
      if (!dragging && isSpringSettled(pull, 0.05, 0.2) && isSpringSettled(sway, 0.05, 0.2)) {
        rafId = null;
        lastTs = 0;
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    const wake = () => {
      if (rafId === null) {
        lastTs = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      btn.setPointerCapture(e.pointerId);
      dragging = true;
      triggered = false;
      startY = e.clientY;
      startX = e.clientX;
      wake();
    };

    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dy = clamp(e.clientY - startY, 0, 32);
      const dx = clamp((e.clientX - startX) * 0.3, -8, 8);
      pull.t = dy;
      sway.t = dx;
      if (dy >= CLICK_PULL_PX && !triggered) {
        triggered = true;
        toggleTheme();
      }
    };

    const onUp = () => {
      if (!dragging) return;
      dragging = false;
      pull.t = 0;
      sway.t = 0;
      wake();
    };

    btn.addEventListener('pointerdown', onDown);
    btn.addEventListener('pointermove', onMove);
    btn.addEventListener('pointerup', onUp);
    btn.addEventListener('pointercancel', onUp);
    render();

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      btn.removeEventListener('pointerdown', onDown);
      btn.removeEventListener('pointermove', onMove);
      btn.removeEventListener('pointerup', onUp);
      btn.removeEventListener('pointercancel', onUp);
    };
  }, [setTheme]);

  return (
    <button
      ref={btnRef}
      type="button"
      tabIndex={-1}
      aria-hidden="true"
      title="Pull cord to switch theme"
      className="hidden h-9 w-5 cursor-grab active:cursor-grabbing items-start justify-center overflow-visible bg-transparent p-0 [@media(hover:hover)_and_(pointer:fine)_and_(prefers-reduced-motion:no-preference)]:inline-flex"
    >
      <svg width="20" height="60" viewBox="0 0 20 60" className="overflow-visible">
        <line
          ref={cordRef}
          x1="10"
          y1="0"
          x2="10"
          y2="22"
          stroke="hsl(var(--brass))"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <circle
          ref={beadRef}
          cx="10"
          cy="22"
          r="3.5"
          fill="hsl(var(--primary))"
          stroke="hsl(var(--brass))"
          strokeWidth="1.2"
        />
      </svg>
    </button>
  );
}
