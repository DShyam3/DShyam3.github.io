import { describe, expect, it } from 'vitest';
import { formatCooldownRemaining } from './useCooldown';

describe('formatCooldownRemaining', () => {
  it('clamps non-positive durations to 0s', () => {
    expect(formatCooldownRemaining(0)).toBe('0s');
    expect(formatCooldownRemaining(-5000)).toBe('0s');
  });

  it('rounds partial seconds up so 0s is not shown prematurely', () => {
    expect(formatCooldownRemaining(1)).toBe('1s');
    expect(formatCooldownRemaining(999)).toBe('1s');
    expect(formatCooldownRemaining(59_100)).toBe('1m 00s');
  });

  it('formats seconds under a minute', () => {
    expect(formatCooldownRemaining(5_000)).toBe('5s');
    expect(formatCooldownRemaining(45_000)).toBe('45s');
  });

  it('formats minutes with zero-padded seconds', () => {
    expect(formatCooldownRemaining(60_000)).toBe('1m 00s');
    expect(formatCooldownRemaining(12 * 60_000 + 5_000)).toBe('12m 05s');
    expect(formatCooldownRemaining(15 * 60_000)).toBe('15m 00s');
  });

  it('formats durations of an hour or more as hours and minutes', () => {
    expect(formatCooldownRemaining(3_600_000)).toBe('1h 00m');
    expect(formatCooldownRemaining(3_600_000 + 5 * 60_000 + 30_000)).toBe('1h 05m');
  });
});
