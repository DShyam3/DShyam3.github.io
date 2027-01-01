import { describe, expect, it } from 'vitest';
import { axisGBP } from './calculations';

describe('axisGBP', () => {
  it('labels every gridline with its own value', () => {
    expect([0, 0.6, 1.2, 1.8, 2.4].map(axisGBP)).toEqual(['£0', '£0.60', '£1.20', '£1.80', '£2.40']);
    expect([0, 350, 700, 1050, 1400].map(axisGBP)).toEqual(['£0', '£350', '£700', '£1.05k', '£1.4k']);
  });
  it('trims whole values, float noise and keeps the sign outside', () => {
    expect([-2000, -850, 0.1 + 0.2, 2.9999999].map(axisGBP)).toEqual(['−£2k', '−£850', '£0.30', '£3']);
  });
});
