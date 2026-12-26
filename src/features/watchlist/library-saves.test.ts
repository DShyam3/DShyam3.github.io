import { describe, expect, it, vi } from 'vitest';
import { createSaveGate } from './library-saves';

const later = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
const settle = () => new Promise((resolve) => setTimeout(resolve));

describe('createSaveGate', () => {
  it('uses a read that no edit overlapped', async () => {
    const read = vi.fn(async () => 'rows');
    expect(await createSaveGate().read(read)).toBe('rows');
    expect(read.mock.calls).toEqual([[false]]);
  });

  it('drops a read an edit overlapped, and takes the next once the edit is saved', async () => {
    const gate = createSaveGate();
    const reads = [later<string>(), later<string>()];
    let next = 0;
    const read = vi.fn((_again: boolean) => reads[next++].promise);
    const library = gate.read(read);
    await settle();
    const write = later<void>();
    const saved = gate.save(() => write.promise);
    reads[0].resolve('before the edit');
    await settle();
    expect(read).toHaveBeenCalledTimes(1);
    write.resolve();
    await saved;
    await settle();
    reads[1].resolve('after the edit');
    expect(await library).toBe('after the edit');
    expect(read.mock.calls).toEqual([[false], [true]]);
  });

  it('reads again after a refused edit, and passes the refusal on', async () => {
    const gate = createSaveGate();
    const first = later<string>();
    const read = vi.fn((again: boolean) => (again ? Promise.resolve('fresh') : first.promise));
    const library = gate.read(read);
    await settle();
    await expect(gate.save(() => Promise.reject(new Error('refused')))).rejects.toThrow('refused');
    first.resolve('old');
    expect(await library).toBe('fresh');
  });

  it('gives a caller that joins an outdated read the fresh one too', async () => {
    const gate = createSaveGate();
    const first = later<string>();
    const read = (again: boolean) => (again ? Promise.resolve('fresh') : first.promise);
    const early = gate.read(read);
    await settle();
    gate.outdate();
    const joined = gate.read(read);
    first.resolve('old');
    expect(await Promise.all([early, joined])).toEqual(['fresh', 'fresh']);
  });

  it('repeats a single-title read that an edit overlapped', async () => {
    const gate = createSaveGate();
    const first = later<string>();
    let reads = 0;
    const row = gate.readAlone(() => (reads++ === 0 ? first.promise : Promise.resolve('after the edit')));
    await settle();
    await gate.save(async () => undefined);
    first.resolve('before the edit');
    expect(await row).toBe('after the edit');
    expect(reads).toBe(2);
  });

  it('passes a failed read on and can read again', async () => {
    const gate = createSaveGate();
    await expect(gate.read(() => Promise.reject(new Error('offline')))).rejects.toThrow('offline');
    expect(await gate.read(async () => 'rows')).toBe('rows');
  });
});
