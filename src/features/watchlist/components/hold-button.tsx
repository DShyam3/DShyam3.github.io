import { useEffect, useRef, useState } from 'react';
import { Check } from '@/components/ui/icons';
import {
  clamp,
  createSpring,
  isSpringSettled,
  prefersReducedMotion,
  snapSpring,
  stepSpring,
} from '@/lib/motion/springs';
import { cn } from '@/lib/utils';

const HOLD_MS = 1200;
const RELEASE_SPRING = [260, 14] as const;

export interface HoldButtonProps {
  /** Idle label (e.g. "Hold to reset Discover answers"). */
  label: string;
  /** Label shown once completed. */
  doneLabel?: string;
  /** Fired once the full hold duration completes. */
  onConfirm: () => void | Promise<void>;
  disabled?: boolean;
  className?: string;
}

/**
 * Tactile Hold Button (Design Bookmark Hold Button: 1200ms left-to-right fill,
 * inverted label under the fill, spring-back + shake on early release, check on complete).
 */
export function HoldButton({
  label,
  doneLabel = 'Done',
  onConfirm,
  disabled = false,
  className,
}: HoldButtonProps) {
  const [done, setDone] = useState(false);
  const [shaking, setShaking] = useState(false);
  const fillRef = useRef<HTMLSpanElement>(null);
  const invTextRef = useRef<HTMLSpanElement>(null);

  const stateRef = useRef({
    holding: false,
    progress: createSpring(0, RELEASE_SPRING, prefersReducedMotion()),
    startTs: 0,
    rafId: null as number | null,
    lastTs: 0,
    fired: false,
  });

  const onConfirmRef = useRef(onConfirm);
  onConfirmRef.current = onConfirm;

  const paint = (p: number) => {
    const pct = clamp(p, 0, 1) * 100;
    if (fillRef.current) {
      fillRef.current.style.clipPath = `inset(0 ${(100 - pct).toFixed(2)}% 0 0)`;
    }
    if (invTextRef.current) {
      invTextRef.current.style.clipPath = `inset(0 ${(100 - pct).toFixed(2)}% 0 0)`;
    }
  };

  useEffect(() => {
    const st = stateRef.current;
    return () => {
      if (st.rafId !== null) cancelAnimationFrame(st.rafId);
    };
  }, []);

  const runLoop = () => {
    const st = stateRef.current;
    if (st.rafId !== null) return;
    st.lastTs = performance.now();

    const tick = (now: number) => {
      const dt = st.lastTs ? Math.min((now - st.lastTs) / 1000, 1 / 30) : 1 / 60;
      st.lastTs = now;

      if (st.holding) {
        const elapsed = now - st.startTs;
        const p = clamp(elapsed / HOLD_MS, 0, 1);
        snapSpring(st.progress, p);
        paint(p);
        if (p >= 1 && !st.fired) {
          st.fired = true;
          st.holding = false;
          setDone(true);
          void onConfirmRef.current();
          window.setTimeout(() => {
            setDone(false);
            st.fired = false;
            snapSpring(st.progress, 0);
            paint(0);
          }, 1600);
          st.rafId = null;
          return;
        }
        st.rafId = requestAnimationFrame(tick);
        return;
      }

      stepSpring(st.progress, dt);
      paint(st.progress.x);
      if (isSpringSettled(st.progress, 0.004, 0.02)) {
        snapSpring(st.progress, 0);
        paint(0);
        st.rafId = null;
      } else {
        st.rafId = requestAnimationFrame(tick);
      }
    };

    st.rafId = requestAnimationFrame(tick);
  };

  const beginHold = () => {
    if (disabled || done) return;
    const st = stateRef.current;
    st.holding = true;
    st.fired = false;
    st.startTs = performance.now();
    setShaking(false);
    runLoop();
  };

  const cancelHold = () => {
    const st = stateRef.current;
    if (!st.holding) return;
    st.holding = false;
    if (st.progress.x > 0.08 && !st.fired) {
      setShaking(true);
      window.setTimeout(() => setShaking(false), 300);
    }
    st.progress.t = 0;
    runLoop();
  };

  return (
    <button
      type="button"
      disabled={disabled}
      onPointerDown={beginHold}
      onPointerUp={cancelHold}
      onPointerLeave={cancelHold}
      onPointerCancel={cancelHold}
      onKeyDown={e => {
        if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
          e.preventDefault();
          beginHold();
        }
      }}
      onKeyUp={e => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          cancelHold();
        }
      }}
      className={cn(
        'relative inline-flex min-h-9 [@media(pointer:coarse)]:min-h-11 items-center justify-center overflow-hidden rounded-full border border-destructive/40 bg-background px-4 font-mono text-xs font-medium text-destructive select-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50',
        done && 'border-positive/60 bg-positive text-positive-foreground',
        shaking && 't-shake',
        className,
      )}
    >
      {/* Filling background */}
      <span
        ref={fillRef}
        aria-hidden="true"
        style={{ clipPath: 'inset(0 100% 0 0)' }}
        className="pointer-events-none absolute inset-0 bg-destructive"
      />

      {/* Base label */}
      <span className="relative z-10 inline-flex items-center gap-2">
        {done ? (
          <>
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{doneLabel}</span>
          </>
        ) : (
          <span>{label}</span>
        )}
      </span>

      {/* Inverted label revealed cleanly under the advancing fill */}
      {!done && (
        <span
          ref={invTextRef}
          aria-hidden="true"
          style={{ clipPath: 'inset(0 100% 0 0)' }}
          className="pointer-events-none absolute inset-0 z-20 inline-flex items-center justify-center gap-2 text-destructive-foreground"
        >
          <span>{label}</span>
        </span>
      )}
    </button>
  );
}
