import { describe, expect, it } from 'vitest';
import { focusFallbackIndex } from './keep-focus';

describe('focusFallbackIndex', () => {
  it('stays in the item when it is still listed', () => {
    expect(focusFallbackIndex(['a', 'b', 'c'], { key: 'b', index: 1 })).toBe(1);
  });

  it('moves to the item now in the removed one’s place', () => {
    expect(focusFallbackIndex(['a', 'c'], { key: 'b', index: 1 })).toBe(1);
  });

  it('moves to the last item when the last one was removed', () => {
    expect(focusFallbackIndex(['a', 'b'], { key: 'c', index: 2 })).toBe(1);
  });

  it('follows the item when it moved', () => {
    expect(focusFallbackIndex(['b', 'a'], { key: 'a', index: 0 })).toBe(1);
  });

  it('has nowhere to go when the list is empty', () => {
    expect(focusFallbackIndex([], { key: 'a', index: 0 })).toBeNull();
  });
});
