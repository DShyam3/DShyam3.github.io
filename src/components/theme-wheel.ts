import { clamp } from '@/lib/motion/springs';

export const PULL_THRESHOLD_PX = 40;
export const MAX_SPIN_PULL_PX = 472;
export const MAX_SPIN_VEL_DEG_S = 1800;
export const FLICK_VELOCITY_PX_S = 360;
const SETTLE_POWER = 2.4;

export type ResolvedThemeMode = 'light' | 'dark';

/**
 * Compute the next forward upright angle (exact multiple of 360°) for the
 * theme spinner. Always advances forward by at least `minSpinDeg` so rapid
 * toggles or mid-spin interrupts never snap backward.
 */
export function nextUprightAngle(currentAngle: number, minSpinDeg = 360): number {
  const turns = Math.ceil((currentAngle + minSpinDeg) / 360);
  return turns * 360;
}

/**
 * Derive sun/moon opacity and subtle scale from a monotonic theme mix scalar
 * (`0` = light/sun, `1` = dark/moon) so the icon transitions once cleanly
 * with the page crossfade instead of alternating every half-turn.
 */
export function iconBlendProps(darkMix: number) {
  const moonOpacity = clamp(darkMix, 0, 1);
  const sunOpacity = 1 - moonOpacity;
  return {
    sunOpacity,
    moonOpacity,
    sunScale: 0.9 + 0.1 * sunOpacity,
    moonScale: 0.9 + 0.1 * moonOpacity,
  };
}

/**
 * Continuous angular velocity (deg/s) while the cord is pulled.
 * Starts slow and readable from a 12px deadzone, then ramps smoothly up to
 * MAX_SPIN_VEL_DEG_S across the full screen pull distance.
 */
export function pullSpinVelocity(pullDistPx: number): number {
  if (pullDistPx <= 12) return 0;
  const d = Math.min(pullDistPx - 12, MAX_SPIN_PULL_PX - 12);
  const norm = d / (MAX_SPIN_PULL_PX - 12);
  return 360 * norm + (MAX_SPIN_VEL_DEG_S - 360) * norm * norm;
}

export interface SettleCurve {
  startAngle: number;
  distance: number;
  duration: number;
}

/**
 * Build a C1-continuous deceleration curve from `startAngle` with initial
 * velocity `omegaDegS` landing upright at an exact multiple of 360°.
 * Uses theta(u) = start + D * (1 - (1 - u)^p) so initial velocity matches
 * omegaDegS with zero jump and decelerates monotonically to 0.
 */
export function createSettleCurve(
  startAngle: number,
  omegaDegS: number,
  minSpinDeg = 360,
): SettleCurve {
  const launchOmega = Math.max(omegaDegS, 420);
  const idealDuration = clamp(0.8 + launchOmega / 3200, 0.8, 1.45);
  const naturalCoast = (launchOmega * idealDuration) / SETTLE_POWER;
  const target = nextUprightAngle(startAngle, Math.max(minSpinDeg, naturalCoast));
  const distance = target - startAngle;
  const duration = clamp((SETTLE_POWER * distance) / launchOmega, 0.55, 1.65);
  return { startAngle, distance, duration };
}

/** Evaluate a SettleCurve at elapsed seconds `t`. */
export function sampleSettleCurve(curve: SettleCurve, elapsedSec: number): {
  angle: number;
  velocity: number;
  done: boolean;
} {
  if (elapsedSec >= curve.duration || curve.duration <= 0) {
    return {
      angle: curve.startAngle + curve.distance,
      velocity: 0,
      done: true,
    };
  }
  const u = clamp(elapsedSec / curve.duration, 0, 1);
  const rem = 1 - u;
  const angle = curve.startAngle + curve.distance * (1 - Math.pow(rem, SETTLE_POWER));
  const velocity =
    (SETTLE_POWER * curve.distance * Math.pow(rem, SETTLE_POWER - 1)) / curve.duration;
  return { angle, velocity, done: false };
}
