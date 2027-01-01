/** The order of a project's pictures: by `position`, and by age where two share one. */
export interface Placed {
  id: string;
  position: number;
  created_at: string;
}

export const inOrder = <T extends Placed>(pictures: T[]): T[] =>
  [...pictures].sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));

/** Where the next one added goes. */
export const nextPosition = (pictures: Placed[]): number =>
  pictures.reduce((next, { position }) => Math.max(next, position + 1), 0);

/** The positions to write to move one a place earlier (-1) or later (1). Empty at either end. */
export function moves(pictures: Placed[], id: string, by: -1 | 1): { id: string; position: number }[] {
  const ordered = inOrder(pictures);
  const from = ordered.findIndex((picture) => picture.id === id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= ordered.length) return [];
  [ordered[from], ordered[to]] = [ordered[to], ordered[from]];
  // Renumbered, so a tie or a gap left by a removal cannot swallow the move.
  return ordered.flatMap((picture, position) => (picture.position === position ? [] : [{ id: picture.id, position }]));
}
