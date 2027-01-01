/** Whether a piece is out. No date is a draft; a date still to come is not out yet. */
export type Publication = 'draft' | 'later' | 'published';

export const publication = (publishedAt: string | null | undefined, now = Date.now()): Publication =>
  !publishedAt ? 'draft' : Date.parse(publishedAt) > now ? 'later' : 'published';

export const isPublished = (publishedAt: string | null | undefined, now = Date.now()): boolean =>
  publication(publishedAt, now) === 'published';

type Dated = { published_at: string | null; created_at: string };

/** What is not out yet first, newest written first, then what is out, newest published first. */
export const byPublication = (a: Dated, b: Dated): number => {
  const [outA, outB] = [isPublished(a.published_at), isPublished(b.published_at)];
  if (outA !== outB) return outA ? 1 : -1;
  return Date.parse((outB ? b.published_at : b.created_at) ?? '') - Date.parse((outA ? a.published_at : a.created_at) ?? '');
};
