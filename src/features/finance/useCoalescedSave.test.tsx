import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCoalescedSave } from './useCoalescedSave';

const scheduleWith = (save: (value: string) => Promise<boolean>) => {
  let schedule!: (value: string) => Promise<boolean>;
  const Probe = () => { schedule = useCoalescedSave(save, { delayMs: 800 }); return null; };
  renderToString(<Probe />);
  return schedule;
};

describe('useCoalescedSave', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('window', globalThis); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('writes a burst once, and answers every call with how that write went', async () => {
    const save = vi.fn(async () => true);
    const schedule = scheduleWith(save);
    const answers = Promise.all([schedule('a'), schedule('b')]);
    await vi.advanceTimersByTimeAsync(799);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(save.mock.calls).toEqual([['b']]);
    expect(await answers).toEqual([true, true]);
  });

  it('never answers saved for a write that failed or threw', async () => {
    for (const save of [async () => false, async () => { throw new Error('offline'); }]) {
      const answer = scheduleWith(save)('a');
      await vi.advanceTimersByTimeAsync(800);
      expect(await answer).toBe(false);
    }
  });
});
