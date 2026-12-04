import { describe, expect, it } from 'vitest';
import {
  MAX_SPIN_PULL_PX,
  MAX_SPIN_VEL_DEG_S,
  createSettleCurve,
  iconBlendProps,
  nextUprightAngle,
  pullSpinVelocity,
  sampleSettleCurve,
} from './theme-wheel';

describe('theme-wheel physics helpers', () => {
  it('advances forward to an exact upright multiple of 360°', () => {
    expect(nextUprightAngle(0, 360)).toBe(360);
    expect(nextUprightAngle(120, 360)).toBe(720);
    expect(nextUprightAngle(360, 0)).toBe(360);
    expect(nextUprightAngle(361, 0)).toBe(720);
  });

  it('blends sun and moon monotonically without alternating per half-turn', () => {
    const light = iconBlendProps(0);
    expect(light.sunOpacity).toBe(1);
    expect(light.moonOpacity).toBe(0);
    expect(light.sunScale).toBe(1);
    expect(light.moonScale).toBe(0.9);

    const mid = iconBlendProps(0.5);
    expect(mid.sunOpacity).toBe(0.5);
    expect(mid.moonOpacity).toBe(0.5);

    const dark = iconBlendProps(1);
    expect(dark.sunOpacity).toBe(0);
    expect(dark.moonOpacity).toBe(1);
    expect(dark.moonScale).toBe(1);
  });

  it('ramps spin velocity gently from a deadzone and caps at MAX_SPIN_VEL_DEG_S', () => {
    expect(pullSpinVelocity(0)).toBe(0);
    expect(pullSpinVelocity(12)).toBe(0);
    const gentle = pullSpinVelocity(60);
    const mid = pullSpinVelocity(200);
    const far = pullSpinVelocity(MAX_SPIN_PULL_PX);
    expect(gentle).toBeGreaterThan(20);
    expect(gentle).toBeLessThan(100);
    expect(mid).toBeGreaterThan(gentle * 4);
    expect(far).toBeCloseTo(MAX_SPIN_VEL_DEG_S, 4);
    expect(pullSpinVelocity(1200)).toBeCloseTo(MAX_SPIN_VEL_DEG_S, 4);
  });

  it('decelerates monotonically onto an exact upright multiple of 360°', () => {
    const curve = createSettleCurve(120, 900, 360);
    const start = sampleSettleCurve(curve, 0);
    const mid = sampleSettleCurve(curve, curve.duration * 0.5);
    const end = sampleSettleCurve(curve, curve.duration);

    expect(start.angle).toBeCloseTo(120, 4);
    expect(start.velocity).toBeGreaterThan(mid.velocity);
    expect(mid.velocity).toBeGreaterThan(0);
    expect(end.done).toBe(true);
    expect(end.velocity).toBe(0);
    expect(Math.round(end.angle) % 360).toBe(0);
  });
});
