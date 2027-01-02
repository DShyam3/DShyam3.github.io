/** Orders a list can be put in. Each leaves equal rows as they came, and puts a missing value last. */

/** The order the lists are read in, so as a first choice it moves nothing. */
export const newestFirst = (a: { created_at: string }, b: { created_at: string }) =>
  Date.parse(b.created_at) - Date.parse(a.created_at);

// The reader's language decides; capitals make no difference.
const words = new Intl.Collator(undefined, { sensitivity: 'accent' });

export const byText = <T>(textOf: (item: T) => string | null | undefined) => (a: T, b: T) => {
  const [first, second] = [textOf(a)?.trim(), textOf(b)?.trim()];
  return first && second ? words.compare(first, second) : Number(!first) - Number(!second);
};

export const byNumber = <T>(numberOf: (item: T) => number | null, order: 'lowest' | 'highest') => (a: T, b: T) => {
  const [first, second] = [numberOf(a), numberOf(b)];
  if (first === null || second === null) return Number(first === null) - Number(second === null);
  return order === 'lowest' ? first - second : second - first;
};
