import { Library } from '@/components/ui/icons';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { ChecklistDialog } from './ChecklistDialog';
import { bookAddress } from './cookbook-wall';
import { useRecipeBooks } from './useRecipeBooks';

const LINK = 'inline-flex min-h-11 min-w-0 items-center rounded-md text-sm text-primary underline underline-offset-4 [overflow-wrap:anywhere] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** The books an opened recipe is in, each a way to it on the wall. */
export function RecipeBooks({ recipeId, owner }: { recipeId: string; owner: boolean }) {
  const { books, entries, ready, put, takeOut } = useRecipeBooks();
  const held = new Set(entries.filter((entry) => entry.recipe_id === recipeId).map((entry) => entry.recipe_book_id));
  const mine = books.filter((book) => held.has(book.id));
  const choosing = owner && ready && books.length > 0;
  if (!mine.length && !choosing) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      {mine.map((book) => <Link key={book.id} to={bookAddress(book.id)} className={LINK}>{book.name}</Link>)}
      {choosing && (
        <ChecklistDialog
          title="Books"
          empty="No books yet."
          options={books.map((book) => ({ id: book.id, label: book.name, checked: held.has(book.id) }))}
          onChange={(id, checked) => (checked ? put : takeOut)({ recipe_id: recipeId, recipe_book_id: id })}
          trigger={<Button variant="ghost" className="min-h-11 text-muted-foreground"><Library />Choose books</Button>}
        />
      )}
    </div>
  );
}

/** On a book of the Books app that stands on the wall: the way to its recipes. */
export function RecipesFromBook({ bookId }: { bookId: string }) {
  const { books, entries, ready } = useRecipeBooks();
  const onWall = books.find((book) => book.book_id === bookId);
  if (!ready || !onWall) return null;
  const count = entries.filter((entry) => entry.recipe_book_id === onWall.id).length;
  return <Link to={bookAddress(onWall.id)} className={LINK}>Recipes from it · {count}</Link>;
}
