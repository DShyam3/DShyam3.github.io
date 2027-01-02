/** The words of a News search: what is asked of the database, and how the loaded models are matched. */

export const SEARCH_MAX_LENGTH = 100;
const MAX_WORDS = 8;

/** The typed words, or none while there is too little to search for. */
export function searchWords(text: string): string[] {
  const typed = text.slice(0, SEARCH_MAX_LENGTH).trim();
  return typed.length < 2 ? [] : typed.split(/\s+/).slice(0, MAX_WORDS);
}

/**
 * An `ilike` pattern for a title holding `word`. PostgREST reads every `*` as `%` and has no escape for it,
 * so a typed one asks for any single character; `hasWords` then holds the rows to the real thing.
 */
export const likePattern = (word: string): string => `%${word.replace(/[\\%_]/g, '\\$&').replace(/\*/g, '_')}%`;

/** Every word is somewhere in the text, in any order, ignoring case. */
export function hasWords(text: string, words: readonly string[]): boolean {
  const held = text.toLowerCase();
  return words.every((word) => held.includes(word.toLowerCase()));
}
