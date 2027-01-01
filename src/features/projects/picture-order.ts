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
  const [one, other] = [ordered[from], ordered[to]];
  if (new Set(ordered.map((picture) => picture.position)).size === ordered.length) {
    return [{ id: one.id, position: other.position }, { id: other.id, position: one.position }];
  }
  [ordered[from], ordered[to]] = [other, one];
  // Renumbered, so two on one position cannot swallow the move.
  return ordered.flatMap((picture, position) => (picture.position === position ? [] : [{ id: picture.id, position }]));
}
