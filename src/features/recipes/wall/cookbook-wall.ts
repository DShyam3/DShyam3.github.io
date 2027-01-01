/** Which recipes stand in which book on the cookbook wall. */

export const LOOSE = 'loose';

export interface RecipeBook {
  id: string;
  name: string;
  color: string;
  book_id: string | null;
}

export interface BookEntry {
  recipe_id: string;
  recipe_book_id: string;
}

export interface WallBook<R> {
  id: string;
  /** Null for the loose pages. */
  book: RecipeBook | null;
  recipes: R[];
}

/** Where one book of the wall opens, from anywhere on the site. */
export const bookAddress = (id: string) => `/recipes?${new URLSearchParams({ view: 'books', book: id })}`;

/**
 * Every book with those of `shown` (what search and filters leave) that are in it, then the loose pages,
 * which are there only when some recipe of `all` is in no book.
 */
export function sortIntoBooks<R extends { id: string }>(
  books: RecipeBook[],
  entries: BookEntry[],
  shown: R[],
  all: R[],
): WallBook<R>[] {
  const known = new Set(books.map((book) => book.id));
  const inside = new Map<string, Set<string>>();
  const placed = new Set<string>();
  for (const { recipe_id, recipe_book_id } of entries) {
    // A book this read does not hold must not swallow its recipes.
    if (!known.has(recipe_book_id)) continue;
    if (!inside.has(recipe_book_id)) inside.set(recipe_book_id, new Set());
    inside.get(recipe_book_id)!.add(recipe_id);
    placed.add(recipe_id);
  }
  const wall: WallBook<R>[] = books.map((book) => ({
    id: book.id,
    book,
    recipes: shown.filter((recipe) => inside.get(book.id)?.has(recipe.id)),
  }));
  if (all.some((recipe) => !placed.has(recipe.id))) {
    wall.push({ id: LOOSE, book: null, recipes: shown.filter((recipe) => !placed.has(recipe.id)) });
  }
  return wall;
}

/** While searching or filtering, a book left with nothing is not stood on the wall. */
export const standing = <R>(wall: WallBook<R>[], narrowed: boolean) =>
  narrowed ? wall.filter((book) => book.recipes.length) : wall;
