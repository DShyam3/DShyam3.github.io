import { clamp } from '@/lib/motion/springs';

/** Half a turn of the dial: the pull at which sun and moon change places. */
export const PULL_THRESHOLD_PX = 40;
export const FLICK_VELOCITY_PX_S = 360;

export type ResolvedThemeMode = 'light' | 'dark';

/**
 * How far a held cord turns the dial, in degrees. Exactly 90 at the threshold,
 * so whichever of sun and moon stands higher is the one letting go would pick,
 * and never past 180, so a longer pull cannot undo the choice.
 */
export function dialAngleForPull(pullDistPx: number): number {
  return 180 * (1 - 2 ** (-Math.max(0, pullDistPx) / PULL_THRESHOLD_PX));
}

/** Whole extra turns a long pull winds up: one every 160px, three at most. */
export function windUpTurns(pullDistPx: number): number {
  return clamp(Math.floor(pullDistPx / 160), 0, 3);
}
