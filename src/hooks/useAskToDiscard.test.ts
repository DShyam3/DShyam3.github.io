import { describe, expect, it } from 'vitest';
import { differs } from './useAskToDiscard';

describe('differs', () => {
  it('is false for a form as it opened, new or not', () => {
    expect(differs({ title: '', order: 0 }, undefined)).toBe(false);
    expect(differs({ title: 'Example', location: '', order: 2 }, { id: 'x', title: 'Example', location: null, order: 2 })).toBe(false);
  });

  it('is true once anything was typed, picked or cleared', () => {
    expect(differs({ title: 'E', order: 0 }, undefined)).toBe(true);
    expect(differs({ title: '', order: 2 }, { title: 'Example', order: 2 })).toBe(true);
    expect(differs({ title: 'Example', order: 1 }, { title: 'Example', order: 2 })).toBe(true);
  });
});
