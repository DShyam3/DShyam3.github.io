/** Anything that can stand on the shelf: a book, or a cookbook. */
export interface ShelfBook {
  id: string;
  title: string;
  author?: string;
  /** Where its cover is, the first that loads. */
  covers?: string[];
  pages?: number | null;
  /** One of the site's colour tokens, for its cloth. */
  color?: string;
}

/** The same number for the same words, so a book keeps its looks from visit to visit. */
const numberFor = (text: string) => {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return hash >>> 0;
};

/** Spine width in rem: a thin book can still be read and pressed, a doorstop does not fill a phone. */
export const thicknessOf = (pages?: number | null) =>
  pages ? Math.min(4.75, Math.max(1.75, 1 + pages * 0.0034)) : 2.25;

export function shapeOf({ id, title, pages }: ShelfBook) {
  const n = numberFor(id);
  const thick = thicknessOf(pages);
  return {
    thick,
    /** Of the tallest book. */
    tall: 0.88 + (n % 7) * 0.02,
    cloth: (n >>> 4) % 6,
    label: (n >>> 8) % 4,
    face: (n >>> 12) % 3,
    leans: (n >>> 16) % 8 === 0,
    /** A long title takes a second line where the spine is wide enough for two. */
    lines: thick >= 2.4 && title.length > 24 ? 2 : 1,
  };
}

/** The word on a spine: the first author's last name. */
export const surnameOf = (author = '') => author.split(/,|&| and /)[0].trim().split(/\s+/).at(-1) ?? '';

/**
 * Which book is in reach, from how far along the shelf is scrolled (0 to 1). The point in reach goes from the
 * first book to the last with the scroll, rather than staying in the middle, so no end of the shelf needs a gap.
 */
export function bookAt(progress: number, widths: number[]): number {
  let left = Math.min(1, Math.max(0, progress)) * widths.reduce((sum, width) => sum + width, 0);
  const at = widths.findIndex((width) => (left -= width) < 0);
  return at < 0 ? widths.length - 1 : at;
}

/** How far to scroll to bring a book into reach: the other way round. */
export function progressOf(index: number, widths: number[]): number {
  if (index <= 0) return 0;
  if (index >= widths.length - 1) return 1;
  const total = widths.reduce((sum, width) => sum + width, 0);
  return (widths.slice(0, index).reduce((sum, width) => sum + width, 0) + widths[index] / 2) / total;
}
