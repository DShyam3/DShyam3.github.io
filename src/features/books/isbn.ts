/** What was typed, without the word ISBN, spaces or dashes. */
const compact = (text: string) => text.replace(/^\s*isbn(?:-?1[03])?\s*:?/i, '').replace(/[\s\p{Pd}]/gu, '').toUpperCase();

/** Shaped like an ISBN, right or wrong. Anything else in a search box is a title. */
export const looksLikeIsbn = (text: string) => /^(?:97[89]\d{10}|\d{9}[\dX])$/.test(compact(text));

const check13 = (first12: string) => String((10 - ([...first12].reduce((sum, digit, i) => sum + Number(digit) * (i % 2 ? 3 : 1), 0) % 10)) % 10);

/** The thirteen digits an ISBN is stored as, so one book is never held under two numbers. Null when a digit is wrong. */
export function toIsbn13(text: string): string | null {
  if (!looksLikeIsbn(text)) return null;
  const isbn = compact(text);
  if (isbn.length === 13) return check13(isbn.slice(0, 12)) === isbn[12] ? isbn : null;
  const sum = [...isbn].reduce((total, digit, i) => total + (digit === 'X' ? 10 : Number(digit)) * (10 - i), 0);
  if (sum % 11) return null;
  const first12 = `978${isbn.slice(0, 9)}`;
  return first12 + check13(first12);
}
