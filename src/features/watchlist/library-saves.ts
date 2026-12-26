/**
 * Keeps a library read from undoing an edit. A read taken while an edit was
 * being saved can hold the row as it was before, and putting it on screen would
 * take the edit away. Such a read is dropped and taken again.
 */
export function createSaveGate() {
  const saving = new Set<Promise<unknown>>();
  let changes = 0;
  let reading: { before: number; result: Promise<unknown> } | null = null;

  return {
    /** Runs one edit, from its first change on screen until it is saved or refused. */
    async save<T>(work: () => Promise<T>): Promise<T> {
      changes += 1;
      const run = work();
      saving.add(run);
      try {
        return await run;
      } finally {
        saving.delete(run);
        changes += 1;
      }
    },

    /** A read of part of the library, on its own: repeated until no edit overlapped it. */
    async readAlone<T>(read: () => PromiseLike<T>): Promise<T> {
      for (;;) {
        await Promise.allSettled(saving);
        const before = changes;
        const rows = await read();
        if (before === changes) return rows;
      }
    },

    /** Marks every read already under way as out of date. */
    outdate() {
      changes += 1;
    },

    /**
     * The first read that no edit overlapped. `read` is told whether it is a
     * repeat, which must not be answered from a cache. Callers at the same time
     * share a read, judged from when it started.
     */
    async read<T>(read: (again: boolean) => Promise<T>): Promise<T> {
      for (let again = false; ; again = true) {
        await Promise.allSettled(saving);
        if (!reading) {
          const started = { before: changes, result: read(again) as Promise<unknown> };
          reading = started;
          const done = () => { if (reading === started) reading = null; };
          started.result.then(done, done);
        }
        const { before, result } = reading;
        const library = await result;
        if (before === changes) return library as T;
      }
    },
  };
}

/** One for the page, not per provider: an edit can still be saving when the Watchlist is left and opened again. */
export const librarySaves = createSaveGate();
