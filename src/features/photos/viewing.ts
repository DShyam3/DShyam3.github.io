/** The places either side of `id` in the order shown. The ends have none: no wrap. */
export function neighbours<T extends { id: string }>(shown: T[], id: string) {
  const at = shown.findIndex((row) => row.id === id);
  return at < 0
    ? { previous: undefined, next: undefined, at: 0, of: 1 }
    : { previous: shown[at - 1], next: shown[at + 1], at, of: shown.length };
}

/** How far a finger has to travel before letting go does something. */
const FAR = 60;

/** What a finger that travelled this far asks for; the longer axis decides. */
export function swipeOf(dx: number, dy: number): 'previous' | 'next' | 'close' | null {
  if (Math.abs(dx) > Math.abs(dy)) {
    if (Math.abs(dx) < FAR) return null;
    return dx < 0 ? 'next' : 'previous';
  }
  return dy >= FAR ? 'close' : null;
}
