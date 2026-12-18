/**
 * Saves and deletes given up on for time whose request may still land.
 *
 * Until one settles, a newer save of the same collection could commit first
 * and be overwritten, and a load could read the rows as they were before it:
 * a deleted row would come back on screen, then be gone from the database.
 * Each is held with the profile whose rows it writes, so only that profile's
 * loads wait; null is a list every profile shares, which all of them wait for.
 */
export function createLateWrites() {
  const held = new Map<string, { owner: string | null; landed: Promise<void>; release: () => void }>();
  const heldFor = (owner: string) => [...held.values()].filter(write => write.owner === owner || write.owner === null);
  return {
    has: (key: string): boolean => held.has(key),
    hold(key: string, owner: string | null): void {
      if (held.has(key)) return;
      let release = () => {};
      const landed = new Promise<void>(resolve => { release = resolve; });
      held.set(key, { owner, landed, release });
    },
    release(key: string): void {
      held.get(key)?.release();
      held.delete(key);
    },
    pending: (owner: string): boolean => heldFor(owner).length > 0,
    /** Resolves once this profile's writes held now are released, or after `limitMs`: a hung request may never settle. */
    async settled(owner: string, limitMs: number): Promise<void> {
      const writes = heldFor(owner);
      if (writes.length === 0) return;
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([
        Promise.all(writes.map(write => write.landed)),
        new Promise<void>(resolve => { timer = setTimeout(resolve, limitMs); }),
      ]);
      clearTimeout(timer);
    },
  };
}
