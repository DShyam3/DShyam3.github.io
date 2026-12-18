import { describe, expect, it, vi } from 'vitest';
import { again } from './section-chunks';

describe('again', () => {
  it('asks once more after a failed download', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('dropped')).mockResolvedValue('section');
    await expect(again(load)()).resolves.toBe('section');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('gives up after the second failure, so the section can show its error', async () => {
    const load = vi.fn().mockRejectedValue(new Error('offline'));
    await expect(again(load)()).rejects.toThrow('offline');
    expect(load).toHaveBeenCalledTimes(2);
  });
});
