/**
 * Shared damped-harmonic spring engine (ported from designbookmark.com/motion-src/shared/motion.js).
 * Uses 4 sub-steps per frame for numerical stability on stiff springs (e.g. 900/50)
 * and lets callers stop requestAnimationFrame automatically once all springs settle.
 */

export type SpringConfig = readonly [stiffness: number, damping: number];

export interface SpringState {
  x: number;
  v: number;
  t: number;
  k: number;
  c: number;
}

/** Shared spring presets ("stiffness damping"), matching tokens.css. */
export const SPRINGS = {
  follow: [900, 50],
  settle: [280, 22],
  soft: [260, 24],
  lead: [620, 36],
  trail: [190, 19],
  pop: [520, 16],
  fade: [420, 32],
  push: [420, 41],
} as const satisfies Record<string, SpringConfig>;

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function createSpring(
  initial: number,
  [k, c]: SpringConfig = SPRINGS.soft,
  reduced = prefersReducedMotion(),
): SpringState {
  return {
    x: initial,
    v: 0,
    t: initial,
    k,
    c: reduced ? 2 * Math.sqrt(k) : c,
  };
}

export function tuneSpring(
  s: SpringState,
  [k, c]: SpringConfig,
  reduced = prefersReducedMotion(),
): void {
  s.k = k;
  s.c = reduced ? 2 * Math.sqrt(k) : c;
}

export function snapSpring(s: SpringState, value: number): void {
  s.x = value;
  s.t = value;
  s.v = 0;
}

export function stepSpring(s: SpringState, dt: number, substeps = 4): void {
  const stepDt = dt / substeps;
  for (let i = 0; i < substeps; i++) {
    const a = -s.k * (s.x - s.t) - s.c * s.v;
    s.v += a * stepDt;
    s.x += s.v * stepDt;
  }
}

export function isSpringSettled(s: SpringState, posEps = 0.002, velEps = 0.01): boolean {
  return Math.abs(s.x - s.t) < posEps && Math.abs(s.v) < velEps;
}

/** Read a "stiffness damping" CSS custom property from :root with a typed fallback. */
export function readSpringToken(name: string, fallback: SpringConfig): SpringConfig {
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') return fallback;
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  if (!raw) return fallback;
  const parts = raw.split(/\s+/).map(Number);
  if (parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
    return [parts[0], parts[1]];
  }
  return fallback;
}
