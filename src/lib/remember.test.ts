import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetAll, recall, remember } from './remember';

const HOUR = 3_600_000;
const kept = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (key: string) => kept.get(key) ?? null,
  setItem: (key: string, value: string) => { kept.set(key, value); },
  removeItem: (key: string) => { kept.delete(key); },
  key: (index: number) => [...kept.keys()][index] ?? null,
  get length() { return kept.size; },
});
afterAll(() => vi.unstubAllGlobals());

describe('remember', () => {
  beforeEach(() => kept.clear());

  it('gives back what was kept, until it is a day old', () => {
    remember('a', '/watchlist/finished?sort=recent', 0);
    expect(recall('a', 23 * HOUR)).toBe('/watchlist/finished?sort=recent');
    expect(recall('a', 24 * HOUR)).toBeNull();
  });

  it('keeps each key apart, and null forgets one', () => {
    remember('a', '1', 0);
    remember('b', '2', 0);
    remember('a', null, 0);
    expect([recall('a', 0), recall('b', 0)]).toEqual([null, '2']);
    forgetAll();
    expect(recall('b', 0)).toBeNull();
  });

  it('takes the owner\'s settings on signing out, and leaves the device\'s own and what has no other copy', () => {
    const owners = ['admin-answer', 'finance:biggest-purchases', 'truelayer-connect-intent', 'warm-visits:u1', 'watchlist-subscriptions:u1'];
    const left = ['theme', 'display-mode', 'finance:holiday-maximiser-prefs:2026', 'watchlist-offline-edits:u1', 'watchlist-discovery-answers-v2'];
    for (const key of [...owners, ...left]) kept.set(key, 'x');
    forgetAll();
    expect([...kept.keys()]).toEqual(left);
  });

  it('starts afresh from anything it cannot read', () => {
    localStorage.setItem('remembered', '{"a":7,"b":["x"]}');
    expect([recall('a', 0), recall('b', 0)]).toEqual([null, null]);
    localStorage.setItem('remembered', 'nonsense');
    expect(recall('a', 0)).toBeNull();
    remember('a', '1', 0);
    expect(recall('a', 0)).toBe('1');
  });
});
