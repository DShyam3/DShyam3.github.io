import { useEffect, useRef } from 'react';
import { clamp, prefersReducedMotion } from '@/lib/motion/springs';
import { cn } from '@/lib/utils';

export interface ThinkingSphereProps {
  /** Pixel diameter of the sphere canvas. */
  size?: number;
  /** Number of Fibonacci dots on the sphere surface. */
  dotCount?: number;
  /** Accessible label when interactive. */
  ariaLabel?: string;
  /** Optional click handler (e.g. open ⌘K Search or assistant). */
  onClick?: () => void;
  /** Accent CSS variable name (default `--primary`). */
  accentVar?: string;
  className?: string;
}

interface DotPoint {
  x: number;
  y: number;
  z: number;
  phase: number;
}

function buildFibonacciDots(count: number): DotPoint[] {
  const pts: DotPoint[] = [];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / Math.max(1, count - 1)) * 2;
    const radius = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i;
    pts.push({
      x: Math.cos(theta) * radius,
      y,
      z: Math.sin(theta) * radius,
      phase: (i * 0.37) % (Math.PI * 2),
    });
  }
  return pts;
}

/**
 * Interactive Fibonacci dot-sphere (Design Bookmark Thinking Sphere).
 * Breathes with layered sine noise, tilts/pushes on hover, spins with drag momentum,
 * pauses automatically offscreen or in hidden tabs, and renders a crisp static frame
 * under `prefers-reduced-motion: reduce`.
 */
export function ThinkingSphere({
  size = 44,
  dotCount = 72,
  ariaLabel = 'Interactive dot sphere',
  onClick,
  accentVar = '--primary',
  className,
}: ThinkingSphereProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduced = prefersReducedMotion();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const dots = buildFibonacciDots(dotCount);
    const rBase = size * 0.38;
    const cx = size / 2;
    const cy = size / 2;

    let rotY = 0.4;
    let rotX = 0.25;
    let velY = 0.32;
    let velX = 0;
    let pointerX = -999;
    let pointerY = -999;
    let dragging = false;
    let lastPx = 0;
    let lastPy = 0;
    let visible = true;
    let rafId: number | null = null;
    let lastTs = 0;
    let time = 0;

    const readColor = () => {
      const raw = getComputedStyle(document.documentElement).getPropertyValue(accentVar).trim();
      return raw ? `hsl(${raw})` : 'hsl(var(--primary))';
    };
    let fillColor = readColor();

    const draw = () => {
      ctx.clearRect(0, 0, size, size);
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const cosX = Math.cos(rotX);
      const sinX = Math.sin(rotX);

      // Project & sort back-to-front for crisp depth ordering
      const projected = dots.map(p => {
        const breath = reduced ? 1 : 1 + 0.055 * Math.sin(time * 1.9 + p.phase) * Math.cos(time * 0.9 + p.y * 2);
        const px = p.x * breath;
        const py = p.y * breath;
        const pz = p.z * breath;

        const x1 = px * cosY - pz * sinY;
        const z1 = px * sinY + pz * cosY;
        const y2 = py * cosX - z1 * sinX;
        const z2 = py * sinX + z1 * cosX;

        let sx = cx + x1 * rBase;
        let sy = cy + y2 * rBase;

        // Subtle cursor push on front hemisphere
        if (!reduced && pointerX > -100 && z2 > -0.2) {
          const dx = sx - pointerX;
          const dy = sy - pointerY;
          const dist = Math.hypot(dx, dy);
          const influence = size * 0.38;
          if (dist > 0.1 && dist < influence) {
            const push = (1 - dist / influence) * (size * 0.06);
            sx += (dx / dist) * push;
            sy += (dy / dist) * push;
          }
        }

        return { sx, sy, z: z2 };
      });

      projected.sort((a, b) => a.z - b.z);
      ctx.fillStyle = fillColor;

      const minDot = Math.max(0.85, size * 0.018);
      const maxDot = Math.max(1.8, size * 0.042);

      for (let i = 0; i < projected.length; i++) {
        const pt = projected[i];
        const depth = clamp((pt.z + 1) / 2, 0, 1);
        const radius = minDot + (maxDot - minDot) * depth;
        ctx.globalAlpha = 0.22 + 0.78 * depth;
        ctx.beginPath();
        ctx.arc(pt.sx, pt.sy, radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    const tick = (now: number) => {
      if (!visible || document.hidden) {
        rafId = null;
        lastTs = 0;
        return;
      }
      const dt = lastTs ? Math.min((now - lastTs) / 1000, 1 / 24) : 1 / 60;
      lastTs = now;
      time += dt;

      if (!dragging) {
        rotY += velY * dt;
        rotX += velX * dt;
        velY += (0.32 - velY) * Math.min(1, dt * 2.5);
        velX *= Math.pow(0.08, dt);
      }
      draw();
      rafId = requestAnimationFrame(tick);
    };

    const start = () => {
      if (reduced) {
        draw();
        return;
      }
      if (rafId === null && visible && !document.hidden) {
        lastTs = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (reduced) return;
      dragging = true;
      lastPx = e.clientX;
      lastPy = e.clientY;
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointerX = e.clientX - rect.left;
      pointerY = e.clientY - rect.top;
      if (dragging && !reduced) {
        const dx = e.clientX - lastPx;
        const dy = e.clientY - lastPy;
        lastPx = e.clientX;
        lastPy = e.clientY;
        rotY += dx * 0.014;
        rotX = clamp(rotX + dy * 0.014, -1.2, 1.2);
        velY = clamp(dx * 0.22, -6, 6);
        velX = clamp(dy * 0.22, -4, 4);
      }
    };

    const onPointerUp = () => {
      dragging = false;
    };

    const onPointerLeave = () => {
      dragging = false;
      pointerX = -999;
      pointerY = -999;
    };

    const onVisChange = () => {
      if (!document.hidden) {
        fillColor = readColor();
        start();
      }
    };

    const io = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(entries => {
          visible = entries[0]?.isIntersecting ?? true;
          if (visible) start();
        })
      : null;
    io?.observe(canvas);

    // Refresh colour when light/dark theme class toggles on <html>
    const mo = typeof MutationObserver !== 'undefined'
      ? new MutationObserver(() => {
          fillColor = readColor();
          if (reduced) draw();
        })
      : null;
    mo?.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme'] });

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('pointerleave', onPointerLeave);
    document.addEventListener('visibilitychange', onVisChange);

    start();

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      io?.disconnect();
      mo?.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [size, dotCount, accentVar]);

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={ariaLabel}
        title={ariaLabel}
        className={cn(
          't-press inline-flex shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          className,
        )}
      >
        <canvas
          ref={canvasRef}
          style={{ width: size, height: size }}
          className="block cursor-pointer"
          aria-hidden="true"
        />
      </button>
    );
  }

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label={ariaLabel}
      style={{ width: size, height: size }}
      className={cn('block shrink-0 cursor-grab active:cursor-grabbing', className)}
    />
  );
}
