/** Matches the column's own check. Catalogues give 0 for "not known". */
export const isPageCount = (pages: unknown): pages is number => Number.isInteger(pages) && Number(pages) > 0 && Number(pages) <= 30000;

const normalized = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Conservative automatic matching; edition choice remains available in the editor. */
export function isConfidentBookMatch(title: string, author: string, result: { volumeInfo: { title: string; authors?: string[] } }): boolean {
  const requested = normalized(title);
  const candidateTitle = normalized(result.volumeInfo.title);
  for (const qualifier of ['workbook', 'study guide', 'summary', 'companion', 'social sectors']) {
    if (candidateTitle.includes(qualifier) && !requested.includes(qualifier)) return false;
  }
  const baseTitle = (value: string) => normalized(value.split(':')[0].replace(/\([^)]*\)/g, '')).replace(/^the /, '');
  if (baseTitle(title) !== baseTitle(result.volumeInfo.title)) return false;
  const authorWords = normalized(author).split(' ').filter((word) => word.length > 1);
  if (!authorWords.length || ['various', 'unknown', 'ad'].includes(normalized(author))) return false;
  return (result.volumeInfo.authors ?? []).some((candidate) => {
    const words = normalized(candidate).split(' ');
    return authorWords.every((word) => words.includes(word));
  });
}
