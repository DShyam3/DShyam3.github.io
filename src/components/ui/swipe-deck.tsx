import { useEffect, useRef, type ReactNode } from 'react';
import {
  clamp,
  createSpring,
  isSpringSettled,
  prefersReducedMotion,
  snapSpring,
  SPRINGS,
  stepSpring,
  tuneSpring,
} from '@/lib/motion/springs';
import { cn } from '@/lib/utils';

const DECK_RETURN = [280, 16] as const;
const THRESHOLD_PX = 110;

export interface SwipeDeckItem {
  id: string;
  content: ReactNode;
}

export interface SwipeDeckProps {
  items: readonly SwipeDeckItem[];
  /** Fired when the top card is swiped right (positive) or left (negative). */
  onSwipe: (id: string, direction: 'left' | 'right') => void;
  leftLabel?: string;
  rightLabel?: string;
  className?: string;
}

/**
 * Reusable Swipe Deck (Design Bookmark Swipe Deck: pointer follow 900/50,
 * snap-back 280/16, 110px decision threshold, stacked depth behind top card).
 */
export function SwipeDeck({
  items,
  onSwipe,
  leftLabel = 'Skip',
  rightLabel = 'Keep',
  className,
}: SwipeDeckProps) {
  const topRef = useRef<HTMLDivElement>(null);
  const badgeLeftRef = useRef<HTMLSpanElement>(null);
  const badgeRightRef = useRef<HTMLSpanElement>(null);
  const onSwipeRef = useRef(onSwipe);
  onSwipeRef.current = onSwipe;

  const topItem = items[0];

  useEffect(() => {
    const el = topRef.current;
    if (!el || !topItem) return;

    const reduced = prefersReducedMotion();
    const sx = createSpring(0, SPRINGS.follow, reduced);
    const sy = createSpring(0, SPRINGS.follow, reduced);
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let rafId: number | null = null;
    let lastTs = 0;

    const render = () => {
      const rot = clamp(sx.x / 18, -14, 14);
      el.style.transform = `translate3d(${sx.x.toFixed(2)}px, ${sy.x.toFixed(2)}px, 0) rotate(${rot.toFixed(2)}deg)`;
      const rightAlpha = clamp((sx.x - 24) / (THRESHOLD_PX - 24), 0, 1);
      const leftAlpha = clamp((-sx.x - 24) / (THRESHOLD_PX - 24), 0, 1);
      if (badgeRightRef.current) badgeRightRef.current.style.opacity = rightAlpha.toFixed(3);
      if (badgeLeftRef.current) badgeLeftRef.current.style.opacity = leftAlpha.toFixed(3);
    };

    const tick = (now: number) => {
      const dt = lastTs ? Math.min((now - lastTs) / 1000, 1 / 30) : 1 / 60;
      lastTs = now;
      stepSpring(sx, dt);
      stepSpring(sy, dt);
      render();
      if (!dragging && isSpringSettled(sx, 0.2, 0.5) && isSpringSettled(sy, 0.2, 0.5)) {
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
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      el.setPointerCapture(e.pointerId);
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      tuneSpring(sx, SPRINGS.follow, reduced);
      tuneSpring(sy, SPRINGS.follow, reduced);
      wake();
    };

    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      sx.t = e.clientX - startX;
      sy.t = (e.clientY - startY) * 0.35;
      if (reduced) {
        snapSpring(sx, sx.t);
        snapSpring(sy, sy.t);
        render();
      }
    };

    const onUp = () => {
      if (!dragging) return;
      dragging = false;
      if (Math.abs(sx.t) >= THRESHOLD_PX) {
        const dir: 'left' | 'right' = sx.t > 0 ? 'right' : 'left';
        onSwipeRef.current(topItem.id, dir);
        snapSpring(sx, 0);
        snapSpring(sy, 0);
        render();
        return;
      }
      tuneSpring(sx, DECK_RETURN, reduced);
      tuneSpring(sy, DECK_RETURN, reduced);
      sx.t = 0;
      sy.t = 0;
      if (reduced) {
        snapSpring(sx, 0);
        snapSpring(sy, 0);
        render();
      } else {
        wake();
      }
    };

    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    render();

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
    };
  }, [topItem]);

  if (!topItem) return null;

  const behind = items.slice(1, 3);

  return (
    <div className={cn('relative select-none touch-none', className)}>
      {behind.map((item, idx) => (
        <div
          key={item.id}
          aria-hidden="true"
          style={{
            transform: `translateY(${(idx + 1) * 8}px) scale(${1 - (idx + 1) * 0.04})`,
            opacity: 1 - (idx + 1) * 0.25,
          }}
          className="pointer-events-none absolute inset-0 rounded-2xl border border-border/60 bg-card shadow-sm"
        />
      ))}

      <div
        ref={topRef}
        className="relative z-10 cursor-grab active:cursor-grabbing rounded-2xl border border-border/70 bg-card shadow-md will-change-transform"
      >
        <span
          ref={badgeRightRef}
          aria-hidden="true"
          className="pointer-events-none absolute left-4 top-4 z-20 rounded-full bg-positive px-3 min-h-6 flex items-center font-mono text-xs font-semibold text-positive-foreground opacity-0"
        >
          {rightLabel}
        </span>
        <span
          ref={badgeLeftRef}
          aria-hidden="true"
          className="pointer-events-none absolute right-4 top-4 z-20 rounded-full bg-destructive px-3 min-h-6 flex items-center font-mono text-xs font-semibold text-destructive-foreground opacity-0"
        >
          {leftLabel}
        </span>
        {topItem.content}
      </div>
    </div>
  );
}
