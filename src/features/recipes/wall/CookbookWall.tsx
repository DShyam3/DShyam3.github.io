import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ChefHat, ListChecks, Pencil, Plus, Trash2 } from '@/components/ui/icons';
import { useLocation, useNavigate } from 'react-router-dom';
import { ALL } from '@/collections/facets';
import { openRecord } from '@/collections/record-address';
import type { CollectionViewContext } from '@/collections/types';
import { collectionQuery } from '@/collections/useCollection';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { booksCollection, type BookRow } from '@/features/books/books';
import { Shelf } from '@/features/books/shelf/Shelf';
import type { ShelfBook } from '@/features/books/shelf/shelf-shape';
import { onShelf } from '@/features/books/shelf-book';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { safeImageSrc } from '@/lib/safe-url';
import { CARD_GRID } from '@/theme/layout';
import type { RecipeRow } from '../recipes';
import { AddBookDialog, EditBookDialog } from './BookDialogs';
import { ChecklistDialog } from './ChecklistDialog';
import { sortIntoBooks, standing, type WallBook } from './cookbook-wall';
import { useRecipeBooks } from './useRecipeBooks';
import { cn } from '@/lib/utils';

/** The part of an address that names the open book. */
const KEY = 'book';

/** The recipes as a wall of cookbooks; an opened one shows its recipes as pages. */
export default function CookbookWall({ items, allItems, loading, filters, isAdmin, search }: CollectionViewContext<RecipeRow>) {
  const navigate = useNavigate();
  const location = useLocation();
  const asked = new URLSearchParams(location.search).get(KEY);
  const { books, entries, loading: sorting, ready, failed, retry, add, update, remove, put, takeOut } = useRecipeBooks();
  const { data: records = [], isPending: reading, isError: unread } = useQuery(collectionQuery<BookRow>(booksCollection));
  const { askDelete, deleteDialog } = useDeleteConfirm();

  const recordOf = new Map(records.map((record) => [record.id, record]));
  const onWall = ({ id, book }: WallBook<RecipeRow>): ShelfBook => {
    if (!book) return { id, title: 'Loose pages' };
    const record = book.book_id ? recordOf.get(book.book_id) : undefined;
    return record ? { ...onShelf(record), id } : { id, title: book.name, color: book.color };
  };

  const wall = sortIntoBooks(books, entries, items, allItems);
  const narrowed = Boolean(search.trim()) || Object.values(filters).some((value) => value !== ALL);
  const shelved = standing(wall, narrowed);
  const open = loading || sorting ? undefined : wall.find((book) => book.id === asked);

  // A push, so Back returns to the wall.
  const show = (id: string) => {
    const params = new URLSearchParams(location.search);
    params.set(KEY, id);
    navigate({ search: params.toString() }, { state: { ...location.state, bookEntry: true } });
  };
  const close = () => {
    if (location.state?.bookEntry) return navigate(-1);
    const params = new URLSearchParams(location.search);
    params.delete(KEY);
    navigate({ search: params.toString() }, { replace: true, state: location.state });
  };

  // Focus goes with the reader: to the opened book's name, and back to the book on the shelf.
  const heading = useRef<HTMLHeadingElement>(null);
  const openId = open?.id;
  const [last, setLast] = useState<string | null>(null);
  const before = useRef<string>();
  useEffect(() => {
    if (openId) {
      setLast(openId);
      heading.current?.focus({ preventScroll: true });
    } else if (before.current) {
      document.querySelector<HTMLElement>(`[data-record="${CSS.escape(before.current)}"] button`)?.focus({ preventScroll: true });
    }
    before.current = openId;
  }, [openId]);

  if (loading || sorting) {
    return <div className="py-4"><Skeleton className="h-80 rounded-2xl" /></div>;
  }

  // Not every recipe as a loose page: that would say the sorting was lost.
  if (failed) {
    return (
      <div role="alert" className="space-y-4 py-12 text-center">
        <p className="text-muted-foreground">Could not load your cookbooks.</p>
        <Button variant="outline" className="min-h-11" onClick={() => void retry()}>Retry</Button>
      </div>
    );
  }

  if (!open) {
    const taken = new Set(books.map((book) => book.book_id));
    return (
      <div className="space-y-4 py-2 lg:space-y-6">
        {isAdmin && ready && (
          <div className="flex justify-end">
            <AddBookDialog
              books={records.filter((record) => !taken.has(record.id))}
              state={reading ? 'loading' : unread && !records.length ? 'failed' : 'ready'}
              onAdd={add}
              trigger={<Button variant="outline" className="min-h-11"><Plus />Add a book</Button>}
            />
          </div>
        )}
        {shelved.length
          ? <Shelf books={shelved.map(onWall)} label="Cookbooks" startAt={last} onOpen={show} />
          : <p className="py-12 text-center text-muted-foreground">{narrowed ? 'No recipes found.' : 'No recipes yet.'}</p>}
      </div>
    );
  }

  const { title, author } = onWall(open);
  const { book } = open;
  const inside = new Set(entries.filter((entry) => entry.recipe_book_id === open.id).map((entry) => entry.recipe_id));
  const own = book && !(book.book_id && recordOf.has(book.book_id));
  return (
    <section className="space-y-4 py-2 lg:space-y-6">
      <Button variant="ghost" className="min-h-11" onClick={close}><ArrowLeft />All books</Button>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h3 ref={heading} tabIndex={-1} className="rounded-md text-lg font-bold [overflow-wrap:anywhere] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{title}</h3>
          {author && <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{author}</p>}
        </div>
        {isAdmin && ready && book && (
          <div className="flex flex-wrap gap-2">
            <ChecklistDialog
              title="Recipes in this book"
              empty="No recipes yet."
              options={[...allItems].sort((a, b) => a.title.localeCompare(b.title)).map((recipe) => ({ id: recipe.id, label: recipe.title, checked: inside.has(recipe.id) }))}
              onChange={(id, checked) => (checked ? put : takeOut)({ recipe_id: id, recipe_book_id: book.id })}
              trigger={<Button variant="outline" className="min-h-11"><ListChecks />Add recipes</Button>}
            />
            {own && (
              <EditBookDialog
                book={book}
                onSave={(values) => update(book.id, values)}
                trigger={<Button variant="ghost" className="min-h-11"><Pencil />Edit</Button>}
              />
            )}
            <Button
              variant="ghost"
              className="min-h-11 text-muted-foreground hover:text-destructive"
              onClick={() => askDelete({
                name: title,
                description: 'The recipes stay.',
                onConfirm: async () => { if (await remove(book.id)) close(); },
              })}
            >
              <Trash2 />Delete
            </Button>
          </div>
        )}
      </div>
      {open.recipes.length ? (
        <ul className={CARD_GRID}>
          {open.recipes.map((recipe) => <Page key={recipe.id} recipe={recipe} onOpen={() => openRecord(navigate, recipe.id)} />)}
        </ul>
      ) : (
        <p className="py-12 text-center text-muted-foreground">{narrowed ? 'No recipes found.' : 'No recipes in this book yet.'}</p>
      )}
      {deleteDialog}
    </section>
  );
}

function Page({ recipe, onOpen }: { recipe: RecipeRow; onOpen: () => void }) {
  const [failed, setFailed] = useState<string | null>(null);
  const picture = recipe.image_url ? safeImageSrc(recipe.image_url) : null;
  return (
    <li data-record={recipe.id} className="min-w-0">
      <button
        type="button"
        // Said out loud for OpenRecord, which gives the focus back to a [role=button].
        role="button"
        className="flex w-full flex-col gap-2 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={onOpen}
      >
        <span className={cn('flex aspect-[4/5] w-full items-center justify-center overflow-hidden rounded-lg', picture && picture !== failed ? 'bg-muted' : 'missing-art')}>
          {picture && picture !== failed
            ? <img src={picture} alt="" loading="lazy" className="size-full object-cover" onError={() => setFailed(picture)} />
            : <ChefHat aria-hidden="true" className="size-8" />}
        </span>
        <span className="line-clamp-2 text-sm font-bold [overflow-wrap:anywhere]">{recipe.title}</span>
      </button>
    </li>
  );
}
