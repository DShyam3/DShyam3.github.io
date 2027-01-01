import { describe, expect, it } from 'vitest';
import { askedShow, isOpen, toggleFold } from './folds';

describe('news folds', () => {
  it('opens the part an anchor or an old address reaches into', () => {
    expect(askedShow('', '#news-new-models')).toBe('releases');
    expect(askedShow('?benchmark=eci&machine=a', '')).toBe('leaderboard,run');
    expect(askedShow('?show=run', '#news-leaderboard')).toBe('run,leaderboard');
    expect(askedShow('?source=x&headlines=10', '')).toBeNull();
  });

  it('leaves a part closed by hand closed', () => {
    const shown = toggleFold('leaderboard', 'leaderboard');
    expect(shown).toBe('none');
    expect(askedShow(`?benchmark=eci&show=${shown}`, '')).toBeNull();
    expect(isOpen(toggleFold(shown, 'run'), 'run')).toBe(true);
  });
});
