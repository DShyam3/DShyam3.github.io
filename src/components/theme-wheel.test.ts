import { describe, expect, it } from 'vitest';
import { PULL_THRESHOLD_PX, dialAngleForPull } from './theme-wheel';

describe('theme dial', () => {
  it('stands level exactly at the pull that commits, and never turns past the far side', () => {
    expect(dialAngleForPull(-5)).toBe(0);
    expect(dialAngleForPull(0)).toBe(0);
    expect(dialAngleForPull(PULL_THRESHOLD_PX - 1)).toBeLessThan(90);
    expect(dialAngleForPull(PULL_THRESHOLD_PX)).toBeCloseTo(90, 6);
    expect(dialAngleForPull(5000)).toBeLessThanOrEqual(180);
  });
});
