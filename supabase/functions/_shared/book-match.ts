/** Matches the column's own check. Catalogues give 0 for "not known". */
export const isPageCount = (pages: unknown): pages is number => Number.isInteger(pages) && Number(pages) > 0 && Number(pages) <= 30000;

const normalized = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** What follows a colon or stands in brackets: a subtitle, or which volume it is. */
const restOf = (title: string) => normalized([title.split(':').slice(1).join(' '), ...(title.match(/\([^)]*\)/g) ?? [])].join(' '));
/** Words that make it one of several books by one name. */
const VOLUME = /\b(?:\d+\w*|vol|volume|book|part|number|no|one|two|three|four|five|six|seven|eight|nine|ten|first|second|third|i{1,3}|iv|vi{0,3}|ix|x)\b/;

const authorFits = (author: string, candidate: string) => {
  const words = normalized(candidate).split(' ');
  // An initial is somebody's name too: "A. Example" is not Zed Example.
  return normalized(author).split(' ').every((word) => word.length > 1 ? words.includes(word) : words.some((name) => name.startsWith(word)));
};

export interface Candidate { title: string; subtitle?: string; authors?: string[] }
export const fullTitle = ({ title, subtitle }: Candidate) => subtitle && !title.includes(':') ? `${title}: ${subtitle}` : title;

/** Conservative automatic matching; edition choice remains available in the editor. */
export function isConfidentBookMatch(title: string, author: string, { volumeInfo }: { volumeInfo: Candidate }): boolean {
  const found = fullTitle(volumeInfo);
  const requested = normalized(title);
  const candidateTitle = normalized(found);
  for (const qualifier of ['workbook', 'study guide', 'summary', 'companion', 'social sectors']) {
    if (candidateTitle.includes(qualifier) && !requested.includes(qualifier)) return false;
  }
  const baseTitle = (value: string) => normalized(value.split(':')[0].replace(/\([^)]*\)/g, '')).replace(/^the /, '');
  if (baseTitle(title) !== baseTitle(found)) return false;
  const [mine, theirs] = [restOf(title), restOf(found)];
  // Two subtitles have to agree. One alone is left out often enough, unless it says which volume.
  if (mine && theirs ? !mine.startsWith(theirs) && !theirs.startsWith(mine) : VOLUME.test(mine || theirs)) return false;
  if (!normalized(author).split(' ').some((word) => word.length > 1) || ['various', 'unknown', 'ad'].includes(normalized(author))) return false;
  return (volumeInfo.authors ?? []).some((candidate) => authorFits(author, candidate));
}

/** The one of these that is the book. None, when several could be: they differ in what the book's own title leaves out. */
export function sureMatch<T extends Candidate>(title: string, author: string, candidates: T[]): T | undefined {
  const fits = candidates.filter((volumeInfo) => isConfidentBookMatch(title, author, { volumeInfo }));
  const exact = fits.find((candidate) => normalized(fullTitle(candidate)) === normalized(title));
  if (exact) return exact;
  return new Set(fits.map((candidate) => restOf(fullTitle(candidate)))).size === 1 ? fits[0] : undefined;
}
