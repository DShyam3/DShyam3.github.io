import { useCallback, useEffect, useRef } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { useTheme } from 'next-themes';
import { markManualOverride } from '@/hooks/useTimeBasedTheme';
import {
  clamp,
  createSpring,
  isSpringSettled,
  prefersReducedMotion,
  snapSpring,
  stepSpring,
} from '@/lib/motion/springs';
import {
  FLICK_VELOCITY_PX_S,
  PULL_THRESHOLD_PX,
  dialAngleForPull,
  type ResolvedThemeMode,
} from './theme-wheel';
import './ThemeToggle.css';

const CORD_SPRING = [190, 17] as const;
const DIAL_SPRING = [120, 17] as const;
const CORD_REST_Y = 8;
// The rim's lower edge, where the cord is tied. Must match the resting cord's `top-10`.
const CORD_ANCHOR_OFFSET_Y = 40;
const BEAD_R = 3.6;
const DRAG_CLICK_EPS_PX = 5;
const VIEWPORT_INSET_PX = 10;
const PEEK_DEG = 16;

// Eight points, long and short by turns, like the rose on a chart.
const SUN_RAYS = Array.from({ length: 16 }, (_, i) => {
  const radius = i % 2 ? 6.2 : i % 4 ? 8.6 : 10.6;
  const a = (i * Math.PI) / 8;
  return `${(Math.sin(a) * radius).toFixed(2)},${(-Math.cos(a) * radius).toFixed(2)}`;
}).join(' ');

/** Four-pointed star centred on x, y. */
const star = (x: number, y: number, r: number) =>
  `M${x} ${y - r}l${r * 0.3} ${r * 0.7} ${r * 0.7} ${r * 0.3} ${-r * 0.7} ${r * 0.3} ${-r * 0.3} ${r * 0.7} ${-r * 0.3} ${-r * 0.7} ${-r * 0.7} ${-r * 0.3} ${r * 0.7} ${-r * 0.3}z`;

/**
 * Sun and moon on one turning dial, seen through a porthole over the sea, as
 * on a moon-phase watch. The cord turns the dial: pull and the sun sets as the
 * moon comes up, let go early and it swings back. However long the pull, it
 * settles once and never goes round again.
 */
export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const mode: ResolvedThemeMode = resolvedTheme === 'dark' ? 'dark' : 'light';

  const btnRef = useRef<HTMLButtonElement>(null);
  const dialRef = useRef<SVGGElement>(null);
  const raysRef = useRef<SVGPolygonElement>(null);
  const restCordRef = useRef<SVGSVGElement>(null);
  const overlayRef = useRef<SVGSVGElement>(null);
  const cordRef = useRef<SVGPathElement>(null);
  const beadRef = useRef<SVGCircleElement>(null);

  // Set once, so a re-render never writes over the angle the frame loop owns.
  const initialAngle = useRef(mode === 'dark' ? 180 : 0);
  const pageTransition = useRef<ViewTransition | null>(null);
  const requestedTheme = useRef<ResolvedThemeMode>(mode);
  const pointerHandledClick = useRef(false);
  const turnRef = useRef<((next: ResolvedThemeMode, tug?: boolean) => void) | null>(null);

  const applyTheme = useCallback(
    (next: ResolvedThemeMode) => {
      markManualOverride();
      requestedTheme.current = next;
      const apply = () => flushSync(() => setTheme(requestedTheme.current));

      if (pageTransition.current) {
        pageTransition.current.skipTransition();
        apply();
        return;
      }
      if (!document.startViewTransition || prefersReducedMotion()) {
        apply();
        return;
      }
      const transition = document.startViewTransition(apply);
      pageTransition.current = transition;
      void transition.ready.catch(() => undefined);
      void transition.finished.catch(() => undefined).finally(() => {
        if (pageTransition.current === transition) pageTransition.current = null;
      });
    },
    [setTheme],
  );

  useEffect(() => () => pageTransition.current?.skipTransition(), []);

  useEffect(() => {
    const btn = btnRef.current;
    if (!btn) return;

    const cordX = createSpring(0, CORD_SPRING, false);
    const cordY = createSpring(0, CORD_SPRING, false);
    const dial = createSpring(initialAngle.current, DIAL_SPRING, false);
    const anchor = { x: 0, y: 0 };
    const pointer = { startX: 0, startY: 0, x: 0, y: 0, at: 0, speed: 0, travel: 0 };
    // The angle the dial rests at: even half-turns are day, odd ones night.
    let base = initialAngle.current;
    let dragging = false;
    let peeking = false;
    // A turn is over once it settles: no peek again until the mouse has been away.
    let turned = false;
    let overlaid = false;
    let frame: number | null = null;
    let lastTs = 0;

    const pull = () => Math.hypot(cordX.x, cordY.x);

    const showOverlay = (show: boolean) => {
      overlaid = show;
      if (show) {
        const rect = btn.getBoundingClientRect();
        anchor.x = rect.left + rect.width / 2;
        anchor.y = rect.top + CORD_ANCHOR_OFFSET_Y;
      }
      if (overlayRef.current) overlayRef.current.style.display = show ? 'block' : 'none';
      if (restCordRef.current) restCordRef.current.style.opacity = show ? '0' : '1';
    };

    const render = () => {
      dialRef.current?.setAttribute('transform', `rotate(${dial.x.toFixed(2)} 22 29)`);
      raysRef.current?.setAttribute('transform', `rotate(${(dial.x * 1.5).toFixed(2)})`);
      if (!overlaid || !cordRef.current || !beadRef.current) return;

      const bx = anchor.x + cordX.x;
      const by = anchor.y + CORD_REST_Y + cordY.x;
      const slack = clamp(Math.abs(cordX.x) * 0.12, 0, 26);
      cordRef.current.setAttribute(
        'd',
        `M${anchor.x.toFixed(1)} ${anchor.y.toFixed(1)}Q${((anchor.x + bx) / 2).toFixed(1)} ${((anchor.y + by) / 2 + slack).toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)}`,
      );
      // The seal swells as the pull nears the point of no return, then turns gold.
      const reach = clamp(pull() / PULL_THRESHOLD_PX, 0, 1);
      beadRef.current.setAttribute('cx', bx.toFixed(1));
      beadRef.current.setAttribute('cy', by.toFixed(1));
      beadRef.current.setAttribute('r', (BEAD_R + reach * 2.4).toFixed(2));
      beadRef.current.style.fill = dragging && reach === 1 ? 'hsl(var(--brass))' : '';
    };

    const tick = (now: number) => {
      const dt = Math.min((now - lastTs) / 1000, 1 / 30);
      lastTs = now;

      if (dragging) {
        const x = clamp(pointer.x, VIEWPORT_INSET_PX, window.innerWidth - VIEWPORT_INSET_PX);
        const y = clamp(pointer.y, VIEWPORT_INSET_PX, window.innerHeight - VIEWPORT_INSET_PX);
        snapSpring(cordX, x - anchor.x);
        snapSpring(cordY, y - anchor.y - CORD_REST_Y);
        dial.t = base + dialAngleForPull(pull());
      } else {
        stepSpring(cordX, dt);
        stepSpring(cordY, dt);
        dial.t = base + (peeking ? PEEK_DEG : 0);
      }
      stepSpring(dial, dt);

      const cordStill = !dragging && isSpringSettled(cordX, 0.25, 0.6) && isSpringSettled(cordY, 0.25, 0.6);
      if (cordStill && overlaid) {
        snapSpring(cordX, 0);
        snapSpring(cordY, 0);
        showOverlay(false);
      }
      if (cordStill && isSpringSettled(dial, 0.05, 0.5)) {
        base %= 360;
        snapSpring(dial, base + (peeking ? PEEK_DEG : 0));
        frame = null;
      } else {
        frame = requestAnimationFrame(tick);
      }
      render();
    };

    const wake = () => {
      if (frame !== null) return;
      lastTs = performance.now();
      frame = requestAnimationFrame(tick);
    };

    /** Everything where it belongs, at once: for readers who asked for less motion. */
    const settleNow = () => {
      snapSpring(cordX, 0);
      snapSpring(cordY, 0);
      snapSpring(dial, base);
      showOverlay(false);
      render();
    };

    turnRef.current = (next, tug = false) => {
      if ((base % 360 !== 0) === (next === 'dark')) return;
      base += 180;
      if (prefersReducedMotion()) {
        settleNow();
        return;
      }
      if (tug) {
        showOverlay(true);
        cordY.v = 260;
      }
      wake();
    };

    const toggle = (tug: boolean) => {
      const next = base % 360 === 0 ? 'dark' : 'light';
      turnRef.current?.(next, tug);
      applyTheme(next);
    };

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      btn.setPointerCapture(e.pointerId);
      showOverlay(!prefersReducedMotion());
      dragging = true;
      pointerHandledClick.current = false;
      Object.assign(pointer, {
        startX: e.clientX, startY: e.clientY, x: anchor.x, y: anchor.y + CORD_REST_Y,
        at: performance.now(), speed: 0, travel: 0,
      });
      if (!prefersReducedMotion()) wake();
    };

    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const now = performance.now();
      const dx = e.clientX - pointer.startX;
      const dy = e.clientY - pointer.startY;
      const x = anchor.x + dx;
      const y = anchor.y + CORD_REST_Y + dy;
      pointer.speed = Math.hypot(x - pointer.x, y - pointer.y) / Math.max((now - pointer.at) / 1000, 0.004);
      pointer.travel = Math.max(pointer.travel, Math.hypot(dx, dy));
      Object.assign(pointer, { x, y, at: now });
    };

    const release = (cancelled: boolean) => {
      if (!dragging) return;
      dragging = false;
      peeking = false;
      turned = true;
      pointerHandledClick.current = !cancelled;
      cordX.t = 0;
      cordY.t = 0;

      const distance = Math.hypot(pointer.x - anchor.x, pointer.y - anchor.y - CORD_REST_Y);
      const clicked = pointer.travel < DRAG_CLICK_EPS_PX;
      const pulled = distance >= PULL_THRESHOLD_PX || (distance > 12 && pointer.speed >= FLICK_VELOCITY_PX_S);
      if (!cancelled && (clicked || pulled)) toggle(clicked);
      else if (prefersReducedMotion()) settleNow();
    };
    const onUp = () => release(false);
    const onCancel = () => release(true);

    const onEnter = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || turned || prefersReducedMotion()) return;
      peeking = true;
      wake();
    };
    const onLeave = (e: PointerEvent) => {
      // The page's cross-fade covers the dial and sends a leave of its own.
      const box = btn.getBoundingClientRect();
      const inside = e.clientX > box.left && e.clientX < box.right && e.clientY > box.top && e.clientY < box.bottom;
      if (!inside) turned = false;
      if (!peeking) return;
      peeking = false;
      wake();
    };

    const listeners = {
      pointerdown: onDown, pointermove: onMove, pointerup: onUp,
      pointercancel: onCancel, pointerenter: onEnter, pointerleave: onLeave,
    };
    for (const [name, fn] of Object.entries(listeners)) btn.addEventListener(name, fn as EventListener);
    render();

    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      for (const [name, fn] of Object.entries(listeners)) btn.removeEventListener(name, fn as EventListener);
      turnRef.current = null;
    };
  }, [applyTheme]);

  // Follow a change made elsewhere: the time-based switch, or another tab.
  useEffect(() => {
    requestedTheme.current = mode;
    turnRef.current?.(mode);
  }, [mode]);

  const handleClick = (event: React.MouseEvent) => {
    // A press on the dial was already answered on release. A touch drag sends no
    // click to clear the flag, so a keyboard one (detail 0) is never ignored.
    const answered = pointerHandledClick.current && event.detail !== 0;
    pointerHandledClick.current = false;
    if (answered) return;
    const next = requestedTheme.current === 'dark' ? 'light' : 'dark';
    turnRef.current?.(next, true);
    applyTheme(next);
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={handleClick}
        aria-label={mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        className="relative z-50 inline-flex h-11 w-11 shrink-0 cursor-grab touch-none select-none items-center justify-center overflow-visible rounded-[50%] bg-transparent p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
      >
        <svg aria-hidden="true" viewBox="0 0 44 44" className="theme-dial pointer-events-none h-11 w-11">
          <defs>
            <clipPath id="theme-porthole"><circle cx="22" cy="22" r="16.5" /></clipPath>
          </defs>
          <g clipPath="url(#theme-porthole)">
            <g ref={dialRef} transform={`rotate(${initialAngle.current} 22 29)`}>
              <path d="M-8 29a30 30 0 0 1 60 0z" fill="hsl(var(--dial-day))" />
              <path d="M-8 29a30 30 0 0 0 60 0z" fill="hsl(var(--dial-night))" />
              <g transform="translate(22 18)">
                <polygon ref={raysRef} points={SUN_RAYS} fill="hsl(var(--dial-sun))" />
                <circle r="4.6" fill="hsl(var(--dial-sun))" stroke="hsl(var(--dial-day))" strokeWidth="1.2" />
              </g>
              {/* Drawn upside down: this half is only ever read half a turn round. */}
              <g transform="rotate(180 22 29)" fill="hsl(var(--dial-moon))">
                <path d="M24.5 10.5a8 8 0 1 0 5.6 12.3a6.6 6.6 0 0 1 -5.6 -12.3z" />
                <path d={`${star(30.5, 14.5, 2.6)}${star(12, 13.5, 1.7)}${star(32.5, 21.5, 1.4)}`} />
              </g>
            </g>
            <path d="M4 30q3 -3 6 0t6 0t6 0t6 0t6 0t6 0V44H4z" fill="hsl(var(--dial-sea))" />
            <path d="M8 34.5q2 -2 4 0t4 0M23 34q2 -2 4 0t4 0" fill="none" stroke="hsl(var(--dial-moon))" strokeLinecap="round" />
          </g>
          <circle cx="22" cy="22" r="17" fill="none" stroke="hsl(var(--brass))" strokeWidth="2" />
        </svg>

        <svg
          ref={restCordRef}
          aria-hidden="true"
          width="20"
          height="24"
          viewBox="0 0 20 24"
          className="theme-cord pointer-events-none absolute left-1/2 top-10 -translate-x-1/2 overflow-visible"
        >
          <path d={`M10 0V${CORD_REST_Y}`} stroke="hsl(var(--brass))" strokeWidth="1.5" />
          <circle cx="10" cy={CORD_REST_Y} r={BEAD_R} fill="hsl(var(--seal))" stroke="hsl(var(--brass))" strokeWidth="1.2" />
        </svg>

        {/* Lets the seal itself be grabbed, not only the dial. */}
        <span aria-hidden="true" className="absolute left-1/2 top-full h-4 w-8 -translate-x-1/2" />
      </button>
      {typeof document !== 'undefined' && createPortal(
        <svg
          ref={overlayRef}
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[9999] h-full w-full overflow-visible"
          style={{ display: 'none' }}
        >
          <path ref={cordRef} fill="none" stroke="hsl(var(--brass))" strokeWidth="1.5" strokeLinecap="round" />
          <circle ref={beadRef} r={BEAD_R} fill="hsl(var(--seal))" stroke="hsl(var(--brass))" strokeWidth="1.2" />
        </svg>,
        document.body,
      )}
    </>
  );
}
