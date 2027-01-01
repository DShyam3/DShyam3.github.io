import { describe, expect, it } from 'vitest';
import { neighbours, swipeOf } from './viewing';

const shown = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

describe('neighbours', () => {
  it('follows the order shown and stops at the ends', () => {
    expect(neighbours(shown, 'b')).toEqual({ previous: shown[0], next: shown[2], at: 1, of: 3 });
    expect(neighbours(shown, 'a').previous).toBeUndefined();
    expect(neighbours(shown, 'c').next).toBeUndefined();
  });

  it('gives a photo the search leaves out no neighbours', () => {
    expect(neighbours(shown, 'z')).toEqual({ previous: undefined, next: undefined, at: 0, of: 1 });
  });
});

describe('swipeOf', () => {
  it('reads left, right and down', () => {
    expect(swipeOf(-80, 10)).toBe('next');
    expect(swipeOf(80, -10)).toBe('previous');
    expect(swipeOf(10, 90)).toBe('close');
  });

  it('ignores a short drag and a drag upwards', () => {
    expect(swipeOf(-59, 0)).toBeNull();
    expect(swipeOf(0, 59)).toBeNull();
    expect(swipeOf(0, -200)).toBeNull();
    expect(swipeOf(0, 0)).toBeNull();
  });
});
