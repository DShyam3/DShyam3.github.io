import { useEffect, useRef, type ReactNode } from 'react';
import {
  createSpring,
  isSpringSettled,
  prefersReducedMotion,
  snapSpring,
  stepSpring,
} from '@/lib/motion/springs';
import { cn } from '@/lib/utils';

const ISLAND_W_SPRING = [380, 24] as const;
const ISLAND_H_SPRING = [300, 22] as const;

export interface MorphIslandProps {
  /** Whether the island is expanded to show full detail. */
  expanded: boolean;
  /** Compact header row always visible inside the pill. */
  summary: ReactNode;
  /** Expanded content revealed when `expanded` is true. */
  detail?: ReactNode;
  /** Compact width in px (default 180). */
  compactWidth?: number;
  /** Expanded width in px (default 320). */
  expandedWidth?: number;
  /** Compact height in px (default 36). */
  compactHeight?: number;
  /** Expanded height in px (default 104). */
  expandedHeight?: number;
  onToggle?: () => void;
  className?: string;
}

/**
 * Reusable Morph Island (Design Bookmark Morph Island: width 380/24 lands first,
 * height 300/22 settles right after). Designed for live background sync / status pills.
 */
export function MorphIsland({
  expanded,
  summary,
  detail,
  compactWidth = 180,
  expandedWidth = 320,
  compactHeight = 36,
  expandedHeight = 104,
  onToggle,
  className,
}: MorphIslandProps) {
  const pillRef = useRef<HTMLDivElement>(null);
  const wRef = useRef<ReturnType<typeof createSpring> | null>(null);
  const hRef = useRef<ReturnType<typeof createSpring> | null>(null);

  useEffect(() => {
    const el = pillRef.current;
    if (!el) return;
    const reduced = prefersReducedMotion();
    const targetW = expanded ? expandedWidth : compactWidth;
    const targetH = expanded ? expandedHeight : compactHeight;

    if (!wRef.current) wRef.current = createSpring(targetW, ISLAND_W_SPRING, reduced);
    if (!hRef.current) hRef.current = createSpring(targetH, ISLAND_H_SPRING, reduced);
    const sw = wRef.current;
    const sh = hRef.current;

    sw.t = targetW;
    sh.t = targetH;
    if (reduced) {
      snapSpring(sw, targetW);
      snapSpring(sh, targetH);
    }

    let rafId: number | null = null;
    let lastTs = 0;

    const render = () => {
      el.style.width = `${Math.max(compactWidth, sw.x).toFixed(2)}px`;
      el.style.height = `${Math.max(compactHeight, sh.x).toFixed(2)}px`;
      const radius = Math.min(24, Math.max(16, sh.x * 0.28));
      el.style.borderRadius = `${radius.toFixed(1)}px`;
    };

    const tick = (now: number) => {
      const dt = lastTs ? Math.min((now - lastTs) / 1000, 1 / 30) : 1 / 60;
      lastTs = now;
      stepSpring(sw, dt);
      stepSpring(sh, dt);
      render();
      if (isSpringSettled(sw, 0.1, 0.4) && isSpringSettled(sh, 0.1, 0.4)) {
        rafId = null;
        lastTs = 0;
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    render();
    if (!reduced) {
      lastTs = performance.now();
      rafId = requestAnimationFrame(tick);
    }
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [expanded, compactWidth, expandedWidth, compactHeight, expandedHeight]);

  return (
    <div
      ref={pillRef}
      role={onToggle ? 'button' : 'status'}
      tabIndex={onToggle ? 0 : undefined}
      onClick={onToggle}
      onKeyDown={e => {
        if (onToggle && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onToggle();
        }
      }}
      aria-expanded={onToggle ? expanded : undefined}
      className={cn(
        'overflow-hidden border border-border/70 bg-popover/95 px-3 py-2 font-mono text-xs text-popover-foreground shadow-lg backdrop-blur-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        onToggle && 'cursor-pointer',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">{summary}</div>
      {expanded && detail && (
        <div className="mt-2 border-t border-border/50 pt-2 text-muted-foreground">
          {detail}
        </div>
      )}
    </div>
  );
}
