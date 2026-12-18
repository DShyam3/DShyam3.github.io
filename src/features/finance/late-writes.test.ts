import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLateWrites } from './late-writes';

describe('createLateWrites', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  const settledFlag = (writes: ReturnType<typeof createLateWrites>, limitMs: number, owner = 'A') => {
    const state = { done: false };
    void writes.settled(owner, limitMs).then(() => { state.done = true; });
    return state;
  };

  it('does not hold a load when nothing is late', async () => {
    const state = settledFlag(createLateWrites(), 30_000);
    await vi.advanceTimersByTimeAsync(0);
    expect(state.done).toBe(true);
  });

  it('holds a load until every late write is released', async () => {
    const writes = createLateWrites();
    writes.hold('transactions', 'A');
    writes.hold('accounts', 'A');
    const state = settledFlag(writes, 30_000);
    writes.release('transactions');
    await vi.advanceTimersByTimeAsync(0);
    expect(state.done).toBe(false);
    writes.release('accounts');
    await vi.advanceTimersByTimeAsync(0);
    expect(state.done).toBe(true);
    expect(writes.has('accounts')).toBe(false);
  });

  it('never holds another profile\'s load', async () => {
    const writes = createLateWrites();
    writes.hold('transactions', 'A');
    expect(writes.pending('A')).toBe(true);
    expect(writes.pending('B')).toBe(false);
    const state = settledFlag(writes, 30_000, 'B');
    await vi.advanceTimersByTimeAsync(0);
    expect(state.done).toBe(true);
  });

  it('holds every profile for a list they share', () => {
    const writes = createLateWrites();
    writes.hold('credit_bureaus', null);
    expect(writes.pending('A')).toBe(true);
    expect(writes.pending('B')).toBe(true);
  });

  it('stops waiting at the limit for a request that never settles, and keeps the key held', async () => {
    const writes = createLateWrites();
    writes.hold('transactions', 'A');
    const state = settledFlag(writes, 30_000);
    await vi.advanceTimersByTimeAsync(29_999);
    expect(state.done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(state.done).toBe(true);
    expect(writes.has('transactions')).toBe(true);
  });

  it('a second hold of a key does not strand a load waiting on the first', async () => {
    const writes = createLateWrites();
    writes.hold('transactions', 'A');
    const state = settledFlag(writes, 30_000);
    writes.hold('transactions', 'A');
    writes.release('transactions');
    await vi.advanceTimersByTimeAsync(0);
    expect(state.done).toBe(true);
  });
});
