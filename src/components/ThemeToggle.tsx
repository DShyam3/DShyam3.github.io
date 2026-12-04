import { useCallback, useEffect, useRef } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { useTheme } from 'next-themes';
import { DotMatrixIcon } from '@/components/dot-matrix/DotMatrixIcon';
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
  createSettleCurve,
  iconBlendProps,
  pullSpinVelocity,
  sampleSettleCurve,
  type ResolvedThemeMode,
  type SettleCurve,
} from './theme-wheel';

const CORD_SPRING = [190, 17] as const;
const CORD_REST_Y = 11;
// Must match the resting cord's `top-9` (36px) so the drag overlay starts where it hangs.
const CORD_ANCHOR_OFFSET_Y = 36;
const DRAG_CLICK_EPS_PX = 5;
const VIEWPORT_INSET_PX = 10;

/**
 * Unified pull-cord spinner theme toggle.
 * Drag the brass cord anywhere across the screen on the top layer: the active
 * sun/moon spins faster the farther you pull, and letting go retracts the cord
 * while the page crossfades and the icon makes one smooth transition into the
 * new mode as the spin glides upright to a stop.
 */
export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const mode: ResolvedThemeMode = resolvedTheme === 'dark' ? 'dark' : 'light';

  const btnRef = useRef<HTMLButtonElement>(null);
  const sunRef = useRef<HTMLDivElement>(null);
  const moonRef = useRef<HTMLDivElement>(null);
  const restCordSvgRef = useRef<SVGSVGElement>(null);
  const overlaySvgRef = useRef<SVGSVGElement>(null);
  const overlayPathRef = useRef<SVGPathElement>(null);
  const overlayBeadRef = useRef<SVGCircleElement>(null);

  const modeRef = useRef<ResolvedThemeMode>(mode);
  modeRef.current = mode;
  // Frozen initial mode so React never overwrites rAF-driven opacity on theme switch.
  const initialModeRef = useRef<ResolvedThemeMode>(mode);
  const pageTransition = useRef<ViewTransition | null>(null);
  const requestedTheme = useRef<ResolvedThemeMode | null>(null);
  const pointerHandledClick = useRef(false);

  const physicsRef = useRef<{
    cordX: ReturnType<typeof createSpring>;
    cordY: ReturnType<typeof createSpring>;
    anchorX: number;
    anchorY: number;
    pointerX: number;
    pointerY: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    lastMoveTs: number;
    releaseSpeed: number;
    maxTravel: number;
    dragging: boolean;
    overlayActive: boolean;
    angle: number;
    omega: number;
    darkMix: number;
    targetMix: number;
    settle: SettleCurve | null;
    settleElapsed: number;
    rafId: number | null;
    lastTs: number;
    wake: () => void;
    render: () => void;
    showOverlay: (show: boolean) => void;
    measureAnchor: () => void;
  } | null>(null);

  const applyThemeToggle = useCallback(
    (next: ResolvedThemeMode) => {
      markManualOverride();
      requestedTheme.current = next;
      const applyTheme = () => flushSync(() => setTheme(requestedTheme.current ?? next));

      if (pageTransition.current) {
        pageTransition.current.skipTransition();
        applyTheme();
        return;
      }
      if (!document.startViewTransition || prefersReducedMotion()) {
        applyTheme();
        requestedTheme.current = null;
        return;
      }
      const transition = document.startViewTransition(applyTheme);
      pageTransition.current = transition;
      void transition.ready.catch(() => undefined);
      void transition.finished.catch(() => undefined).finally(() => {
        if (pageTransition.current === transition) {
          pageTransition.current = null;
          requestedTheme.current = null;
        }
      });
    },
    [setTheme],
  );

  useEffect(
    () => () => {
      pageTransition.current?.skipTransition();
    },
    [],
  );

  useEffect(() => {
    const btn = btnRef.current;
    if (!btn) return;

    const initialMix = modeRef.current === 'dark' ? 1 : 0;
    const cordX = createSpring(0, CORD_SPRING, false);
    const cordY = createSpring(0, CORD_SPRING, false);

    const state = {
      cordX,
      cordY,
      anchorX: 0,
      anchorY: 0,
      pointerX: 0,
      pointerY: 0,
      startX: 0,
      startY: 0,
      lastX: 0,
      lastY: 0,
      lastMoveTs: 0,
      releaseSpeed: 0,
      maxTravel: 0,
      dragging: false,
      overlayActive: false,
      angle: 0,
      omega: 0,
      darkMix: initialMix,
      targetMix: initialMix,
      settle: null as SettleCurve | null,
      settleElapsed: 0,
      rafId: null as number | null,
      lastTs: 0,
      wake: () => {},
      render: () => {},
      showOverlay: (_show: boolean) => {},
      measureAnchor: () => {},
    };

    const measureAnchor = () => {
      const rect = btn.getBoundingClientRect();
      state.anchorX = rect.left + rect.width / 2;
      state.anchorY = rect.top + CORD_ANCHOR_OFFSET_Y;
    };

    const showOverlay = (show: boolean) => {
      state.overlayActive = show;
      if (overlaySvgRef.current) {
        overlaySvgRef.current.style.display = show ? 'block' : 'none';
      }
      if (restCordSvgRef.current) {
        restCordSvgRef.current.style.opacity = show ? '0' : '1';
      }
    };

    const render = () => {
      if (state.overlayActive && overlayPathRef.current && overlayBeadRef.current) {
        const ax = state.anchorX;
        const ay = state.anchorY;
        const bx = ax + cordX.x;
        const by = ay + CORD_REST_Y + cordY.x;
        const dist = Math.hypot(bx - ax, by - ay);
        const sag = clamp(Math.abs(cordX.x) * 0.12 + (dist < 40 ? 0 : 4), 0, 26);
        const cx = (ax + bx) * 0.5;
        const cy = (ay + by) * 0.5 + sag;
        overlayPathRef.current.setAttribute(
          'd',
          `M ${ax.toFixed(1)} ${ay.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)}`,
        );
        overlayBeadRef.current.setAttribute('cx', bx.toFixed(1));
        overlayBeadRef.current.setAttribute('cy', by.toFixed(1));
      }

      const { sunOpacity, moonOpacity, sunScale, moonScale } = iconBlendProps(state.darkMix);
      const rot = state.angle.toFixed(2);
      if (sunRef.current) {
        sunRef.current.style.opacity = sunOpacity.toFixed(3);
        sunRef.current.style.transform = `rotate(${rot}deg) scale(${sunScale.toFixed(3)})`;
      }
      if (moonRef.current) {
        moonRef.current.style.opacity = moonOpacity.toFixed(3);
        moonRef.current.style.transform = `rotate(${rot}deg) scale(${moonScale.toFixed(3)})`;
      }
    };

    const tick = (now: number) => {
      const dt = state.lastTs ? Math.min((now - state.lastTs) / 1000, 1 / 30) : 1 / 60;
      state.lastTs = now;

      if (state.dragging) {
        // 1:1 pointer tracking in rAF (clamped only to viewport edges).
        const maxX = window.innerWidth - VIEWPORT_INSET_PX;
        const maxY = window.innerHeight - VIEWPORT_INSET_PX;
        const clampedX = clamp(state.pointerX, VIEWPORT_INSET_PX, maxX);
        const clampedY = clamp(state.pointerY, VIEWPORT_INSET_PX, maxY);
        cordX.x = clampedX - state.anchorX;
        cordY.x = clampedY - (state.anchorY + CORD_REST_Y);
        cordX.t = cordX.x;
        cordY.t = cordY.x;
        cordX.v = 0;
        cordY.v = 0;

        // Smooth flywheel ramp: farther pull = faster continuous spin of current icon.
        const pullDist = Math.hypot(cordX.x, cordY.x);
        const targetOmega = pullSpinVelocity(pullDist);
        const blend = 1 - Math.exp(-7.5 * dt);
        state.omega += (targetOmega - state.omega) * blend;
        state.angle += state.omega * dt;
      } else {
        stepSpring(cordX, dt);
        stepSpring(cordY, dt);

        if (state.settle) {
          state.settleElapsed += dt;
          const sample = sampleSettleCurve(state.settle, state.settleElapsed);
          state.angle = sample.angle;
          state.omega = sample.velocity;
          if (sample.done) {
            state.settle = null;
          }
        }
      }

      // Single monotonic icon crossfade synced with the 350ms page colour transition.
      if (Math.abs(state.targetMix - state.darkMix) > 0.002) {
        state.darkMix += (state.targetMix - state.darkMix) * (1 - Math.exp(-6.5 * dt));
      } else {
        state.darkMix = state.targetMix;
      }

      render();

      const cordSettled =
        !state.dragging &&
        isSpringSettled(cordX, 0.25, 0.6) &&
        isSpringSettled(cordY, 0.25, 0.6);

      if (cordSettled && state.overlayActive) {
        snapSpring(cordX, 0);
        snapSpring(cordY, 0);
        showOverlay(false);
      }

      const mixSettled = state.darkMix === state.targetMix;

      if (cordSettled && !state.settle && mixSettled) {
        // Keep angle bounded at 0° when completely at rest.
        state.angle = 0;
        render();
        state.rafId = null;
        state.lastTs = 0;
      } else {
        state.rafId = requestAnimationFrame(tick);
      }
    };

    const wake = () => {
      if (state.rafId === null) {
        state.lastTs = performance.now();
        state.rafId = requestAnimationFrame(tick);
      }
    };

    state.wake = wake;
    state.render = render;
    state.showOverlay = showOverlay;
    state.measureAnchor = measureAnchor;
    physicsRef.current = state;

    const launchSettleToggle = (minOmega: number, minSpinDeg: number, cordPulseVel = 0) => {
      const current = requestedTheme.current ?? modeRef.current;
      const next: ResolvedThemeMode = current === 'dark' ? 'light' : 'dark';
      applyThemeToggle(next);

      const nextMix = next === 'dark' ? 1 : 0;
      state.targetMix = nextMix;

      if (prefersReducedMotion()) {
        snapSpring(cordX, 0);
        snapSpring(cordY, 0);
        showOverlay(false);
        state.angle = 0;
        state.omega = 0;
        state.darkMix = nextMix;
        state.settle = null;
        render();
        return;
      }

      const omega0 = Math.max(state.omega, minOmega);
      state.settle = createSettleCurve(state.angle, omega0, minSpinDeg);
      state.settleElapsed = 0;
      if (cordPulseVel > 0) {
        measureAnchor();
        showOverlay(true);
        cordY.v = cordPulseVel;
      }
      wake();
    };

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      btn.setPointerCapture(e.pointerId);
      measureAnchor();
      state.dragging = true;
      state.settle = null;
      state.startX = e.clientX;
      state.startY = e.clientY;
      state.pointerX = state.anchorX;
      state.pointerY = state.anchorY + CORD_REST_Y;
      state.lastX = e.clientX;
      state.lastY = e.clientY;
      state.lastMoveTs = performance.now();
      state.releaseSpeed = 0;
      state.maxTravel = 0;
      pointerHandledClick.current = false;

      if (!prefersReducedMotion()) {
        showOverlay(true);
        wake();
      }
    };

    const onMove = (e: PointerEvent) => {
      if (!state.dragging) return;
      const now = performance.now();
      const dt = Math.max((now - state.lastMoveTs) / 1000, 0.004);
      const stepDist = Math.hypot(e.clientX - state.lastX, e.clientY - state.lastY);
      state.releaseSpeed = stepDist / dt;
      state.lastX = e.clientX;
      state.lastY = e.clientY;
      state.lastMoveTs = now;

      const rawDx = e.clientX - state.startX;
      const rawDy = e.clientY - state.startY;
      state.maxTravel = Math.max(state.maxTravel, Math.hypot(rawDx, rawDy));

      state.pointerX = state.anchorX + rawDx;
      state.pointerY = state.anchorY + CORD_REST_Y + rawDy;
    };

    const onUp = () => {
      if (!state.dragging) return;
      state.dragging = false;
      pointerHandledClick.current = true;

      const pullDist = Math.hypot(cordX.x, cordY.x);
      const isClick = state.maxTravel < DRAG_CLICK_EPS_PX;
      const isPulled = pullDist >= PULL_THRESHOLD_PX;
      const isFlick = pullDist > 12 && state.releaseSpeed >= FLICK_VELOCITY_PX_S;

      cordX.t = 0;
      cordY.t = 0;

      if (isClick) {
        launchSettleToggle(760, 360, 220);
      } else if (isPulled || isFlick) {
        launchSettleToggle(640, 360);
      } else {
        // Cancelled short pull: retract cord and coast upright with no icon swap.
        if (prefersReducedMotion()) {
          snapSpring(cordX, 0);
          snapSpring(cordY, 0);
          showOverlay(false);
          state.angle = 0;
          state.omega = 0;
          render();
        } else {
          state.settle = createSettleCurve(state.angle, Math.max(state.omega, 320), 0);
          state.settleElapsed = 0;
          wake();
        }
      }
    };

    btn.addEventListener('pointerdown', onDown);
    btn.addEventListener('pointermove', onMove);
    btn.addEventListener('pointerup', onUp);
    btn.addEventListener('pointercancel', onUp);
    render();

    return () => {
      if (state.rafId !== null) cancelAnimationFrame(state.rafId);
      btn.removeEventListener('pointerdown', onDown);
      btn.removeEventListener('pointermove', onMove);
      btn.removeEventListener('pointerup', onUp);
      btn.removeEventListener('pointercancel', onUp);
      physicsRef.current = null;
    };
  }, [applyThemeToggle]);

  // Keep icon synced if theme changes externally (e.g. time-based switch or another tab).
  useEffect(() => {
    const state = physicsRef.current;
    if (!state || state.dragging) return;
    const expectedMix = mode === 'dark' ? 1 : 0;
    if (state.targetMix === expectedMix) return;

    state.targetMix = expectedMix;
    if (prefersReducedMotion()) {
      state.angle = 0;
      state.omega = 0;
      state.darkMix = expectedMix;
      state.settle = null;
      state.render();
    } else {
      state.settle = createSettleCurve(state.angle, Math.max(state.omega, 560), 360);
      state.settleElapsed = 0;
      state.wake();
    }
  }, [mode]);

  const handleClick = () => {
    // Pointer taps/drags are already handled in onUp; handle keyboard activation here.
    if (pointerHandledClick.current) {
      pointerHandledClick.current = false;
      return;
    }
    const current = requestedTheme.current ?? modeRef.current;
    const next: ResolvedThemeMode = current === 'dark' ? 'light' : 'dark';
    applyThemeToggle(next);

    const state = physicsRef.current;
    if (!state) return;
    const nextMix = next === 'dark' ? 1 : 0;
    state.targetMix = nextMix;

    if (prefersReducedMotion()) {
      state.angle = 0;
      state.omega = 0;
      state.darkMix = nextMix;
      state.settle = null;
      state.render();
    } else {
      state.settle = createSettleCurve(state.angle, Math.max(state.omega, 760), 360);
      state.settleElapsed = 0;
      state.measureAnchor();
      state.showOverlay(true);
      state.cordY.v = 220;
      state.wake();
    }
  };

  const iconClass = 'absolute inset-0 flex items-center justify-center pointer-events-none';

  const cordOverlay =
    typeof document !== 'undefined'
      ? createPortal(
          <svg
            ref={overlaySvgRef}
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 z-[9999] h-full w-full overflow-visible"
            style={{ display: 'none' }}
          >
            <path
              ref={overlayPathRef}
              d="M 0 0 Q 0 0 0 0"
              fill="none"
              stroke="hsl(var(--brass))"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            <circle
              ref={overlayBeadRef}
              cx="0"
              cy="0"
              r="3.2"
              fill="hsl(var(--primary))"
              stroke="hsl(var(--brass))"
              strokeWidth="1.2"
            />
          </svg>,
          document.body,
        )
      : null;

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={handleClick}
        aria-label={mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        className="relative z-50 inline-flex h-11 w-11 shrink-0 cursor-grab select-none items-center justify-center overflow-visible rounded-full bg-transparent p-0 touch-none transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ring-offset-background active:cursor-grabbing [@media(hover:hover)_and_(pointer:fine)]:hover:bg-secondary/50"
      >
        {/* Pure dot-matrix Sun & Moon, spinning together and transitioning once on theme change */}
        <span
          aria-hidden="true"
          className="pointer-events-none relative flex h-8 w-8 items-center justify-center"
        >
          <div
            ref={sunRef}
            className={iconClass}
            style={{ opacity: initialModeRef.current === 'dark' ? 0 : 1 }}
          >
            <DotMatrixIcon icon="sun" />
          </div>
          <div
            ref={moonRef}
            className={iconClass}
            style={{ opacity: initialModeRef.current === 'dark' ? 1 : 0 }}
          >
            <DotMatrixIcon icon="moon" />
          </div>
        </span>

        {/* Resting dangling brass cord directly beneath the icon */}
        <svg
          ref={restCordSvgRef}
          aria-hidden="true"
          width="20"
          height="24"
          viewBox="0 0 20 24"
          className="pointer-events-none absolute top-9 left-1/2 -translate-x-1/2 overflow-visible"
        >
          <line
            x1="10"
            y1="0"
            x2="10"
            y2={CORD_REST_Y}
            stroke="hsl(var(--brass))"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <circle
            cx="10"
            cy={CORD_REST_Y}
            r="3.2"
            fill="hsl(var(--primary))"
            stroke="hsl(var(--brass))"
            strokeWidth="1.2"
          />
        </svg>

        {/* Extended invisible hit area over the dangling brass bead */}
        <span
          aria-hidden="true"
          className="absolute top-full left-1/2 h-4 w-8 -translate-x-1/2"
        />
      </button>
      {cordOverlay}
    </>
  );
}
