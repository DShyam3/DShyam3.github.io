import { useEffect, useRef, type ReactNode } from 'react';
import { prefersReducedMotion } from '@/lib/motion/springs';
import { cn } from '@/lib/utils';

export interface DustDeleteProps {
  /** When true, plays the right-to-left grain disintegration; toggling back to false reassembles on Undo. */
  deleted: boolean;
  /** Fired once the disintegration animation finishes. */
  onComplete?: () => void;
  className?: string;
  children: ReactNode;
}

interface Grain {
  hx: number;
  hy: number;
  vx: number;
  vy: number;
  delay: number;
  size: number;
  alpha: number;
}

/**
 * Reusable Dust Delete wrapper (Design Bookmark Dust Delete).
 * Disintegrates a surface into 2px-4px tinted canvas grains right-to-left on delete,
 * and flies them back home left-to-right if `deleted` flips back to `false` (Undo).
 * Falls back to an instant opacity hide under `prefers-reduced-motion: reduce`.
 */
export function DustDelete({ deleted, onComplete, className, children }: DustDeleteProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const grainsRef = useRef<Grain[]>([]);
  const hadDeletedRef = useRef(false);

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return;

    const reduced = prefersReducedMotion();
    if (!deleted && !hadDeletedRef.current) return;

    if (reduced) {
      hadDeletedRef.current = deleted;
      if (deleted) onCompleteRef.current?.();
      return;
    }

    const rect = host.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (deleted || grainsRef.current.length === 0) {
      const step = Math.max(4, Math.round(Math.sqrt((w * h) / 420)));
      const list: Grain[] = [];
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          const fromRight = 1 - x / w;
          list.push({
            hx: x,
            hy: y,
            vx: -(40 + Math.random() * 90),
            vy: -(18 + Math.random() * 44),
            delay: fromRight * 0.24 + Math.random() * 0.06,
            size: Math.max(2, step - 1),
            alpha: 0.45 + Math.random() * 0.45,
          });
        }
      }
      grainsRef.current = list;
    }

    const colorRaw = getComputedStyle(document.documentElement).getPropertyValue('--muted-foreground').trim();
    const fill = colorRaw ? `hsl(${colorRaw})` : 'hsl(var(--muted-foreground))';
    const grains = grainsRef.current;
    const duration = 0.62;
    const start = performance.now();
    let rafId = 0;

    canvas.style.opacity = '1';

    const tick = (now: number) => {
      const elapsed = (now - start) / 1000;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = fill;

      let alive = false;
      for (let i = 0; i < grains.length; i++) {
        const g = grains[i];
        const t = deleted
          ? Math.max(0, (elapsed - g.delay) / (duration - 0.2))
          : 1 - Math.max(0, (elapsed - (0.24 - g.delay)) / (duration - 0.2));
        const p = Math.max(0, Math.min(1, t));
        if ((deleted && p < 1) || (!deleted && p > 0)) alive = true;

        const ease = p * p;
        const px = g.hx + g.vx * ease;
        const py = g.hy + g.vy * ease + 26 * ease * ease;
        const a = g.alpha * (1 - p);
        if (a > 0.01) {
          ctx.globalAlpha = a;
          ctx.fillRect(px, py, g.size, g.size);
        }
      }
      ctx.globalAlpha = 1;

      if (alive && elapsed < duration + 0.15) {
        rafId = requestAnimationFrame(tick);
      } else {
        canvas.style.opacity = '0';
        hadDeletedRef.current = deleted;
        if (deleted) onCompleteRef.current?.();
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [deleted]);

  return (
    <div ref={hostRef} className={cn('relative', className)}>
      <div className={cn('transition-opacity duration-150', deleted && 'opacity-0 pointer-events-none')}>
        {children}
      </div>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
      />
    </div>
  );
}
