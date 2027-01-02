import { ArrowDown, ArrowDownAZ, BookOpen, Star, User } from '@/components/ui/icons';
import { DetailSection } from '@/components/cards/CardDetailDialog';
import { BOOK_CATEGORY_OPTIONS } from './book-categories';
import { BookSearchDialog } from './BookSearchDialog';
import { BookMetadataLookup } from './BookMetadataLookup';
import { bookshopLinks } from './book-metadata';
import { BookProgress } from './BookProgress';
import { BookVerdict } from './BookVerdict';
import { bookFormErrors, READING_FIELDS } from './book-form';
import { toIsbn13 } from './isbn';
import { OpenedBook } from './OpenedBook';
import { RecipesFromBook } from '@/features/recipes/wall/RecipeBooks';
import { surnameOf } from './shelf/shelf-shape';
import { uploadPhoto } from '@/lib/storage';
import { byNumber, byText, newestFirst } from '@/collections/sorting';
import { NameLink } from '@/collections/components/NameLink';
import type { CollectionConfig, CollectionRow } from '@/collections/types';

export interface BookRow extends CollectionRow {
  title: string;
  author: string;
  cover_url: string | null;
  /** The copy of cover_url in our own storage, once the nightly job has made one. */
  cover_path: string | null;
  description: string | null;
  link: string | null;
  category: string;
  genre: string | null;
  isbn: string | null;
  page_count: number | null;
  current_page: number | null;
  started_on: string | null;
  finished_on: string | null;
  rating: number | null;
  takeaway: string | null;
  created_at: string;
}

/** Reading status is independent of the subject stored in genre. */
const CATEGORIES = [
  { key: 'completed', label: 'Completed' },
  { key: 'reading', label: 'Currently Reading' },
  { key: 'future', label: 'To Read' },
  { key: 'wishlist', label: 'Wishlist' },
];

export const booksCollection: CollectionConfig<BookRow> = {
  table: 'books',
  columns: 'id, title, author, cover_url, cover_path, description, link, category, genre, isbn, page_count, current_page, started_on, finished_on, rating, takeaway, created_at',
  path: '/books',
  title: 'Books',
  subtitle: 'Reading list',
  noun: { singular: 'Book', plural: 'Books' },

  searchFields: ['title', 'author', 'genre', 'takeaway'],

  facets: [
    {
      key: 'category',
      field: 'category',
      label: 'Reading status',
      options: CATEGORIES,
      // Books read opens first; the unread piles and All sit after it.
      allLast: true,
      defaultValue: 'completed',
    },
    {
      key: 'genre',
      field: 'genre',
      label: 'Category',
      options: BOOK_CATEGORY_OPTIONS,
      match: (book, key) => key === 'Uncategorized'
        ? !BOOK_CATEGORY_OPTIONS.some((option) => option.key !== 'Uncategorized' && option.key === book.genre)
        : book.genre === key,
    },
  ],

  sortOptions: [
    { key: 'newest', label: 'Newest first', icon: ArrowDown, compare: newestFirst },
    { key: 'alphabetical', label: 'A to Z', icon: ArrowDownAZ, compare: byText((book) => book.title) },
    // By the last name, as the spines are lettered.
    { key: 'author', label: 'Author', icon: User, compare: byText((book) => `${surnameOf(book.author)} ${book.author}`) },
    { key: 'rating', label: 'Highest rated', icon: Star, compare: byNumber((book) => book.rating, 'highest'), has: (book) => book.rating !== null },
  ],

  customToolbarActions: ({ allItems, addItem, isAdmin }) => isAdmin
    ? <BookSearchDialog config={booksCollection} books={allItems} onAdd={addItem} />
    : null,

  card: {
    variant: 'media',
    imageFit: 'contain',
    // Book covers are 2:3.
    aspect: '2 / 3',
    fallbackIcon: BookOpen,
    title: (book) => book.title,
    subtitle: (book) => book.author,
    image: (book) => book.cover_url ?? undefined,
    href: (book) => book.link ?? undefined,
    // Genre, not the blurb -- the description belongs in the dialog, where
    // there is room to read it.
    excerpt: (book) => book.genre ?? undefined,
    // The active filter already tells you the reading state. A large label on
    // the artwork took attention away from the cover, especially in the
    // default Completed view; the category remains available in its editor.
  },

  // Image fields take a pasted URL or an upload; uploads go to the photos
  // bucket, which avoids depending on a third-party URL staying alive.
  uploadFile: uploadPhoto,

  formLayout: 'wide',
  // The page moves often, so an old tab must not put an earlier one back.
  savesChangesOnly: true,
  formEnhancement: ({ values, onChange, mode }) => mode === 'edit'
    ? <BookMetadataLookup values={values} onChange={onChange} />
    : null,

  fields: [
    { name: 'title', label: 'Title', type: 'text', required: true },
    { name: 'author', label: 'Author', type: 'text', required: true },
    { name: 'category', label: 'Reading status', type: 'select', defaultValue: 'future' },
    {
      name: 'genre',
      label: 'Category',
      type: 'select',
      options: BOOK_CATEGORY_OPTIONS,
      defaultValue: 'Uncategorized',
      emptyOption: 'Uncategorized',
    },
    { name: 'current_page', label: 'Page now', type: 'number', shownWhen: ({ category }) => READING_FIELDS.current_page.on.includes(category) },
    { name: 'started_on', label: 'Started', type: 'date', shownWhen: ({ category }) => READING_FIELDS.started_on.on.includes(category) },
    { name: 'finished_on', label: 'Finished', type: 'date', shownWhen: ({ category }) => READING_FIELDS.finished_on.on.includes(category) },
    {
      name: 'rating',
      label: 'Rating',
      type: 'select',
      options: [{ key: 'none', label: 'Not rated' }, ...[1, 2, 3, 4, 5].map((stars) => ({ key: String(stars), label: `${stars} of 5` }))],
      emptyOption: 'none',
      placeholder: 'Not rated',
      shownWhen: ({ category }) => READING_FIELDS.rating.on.includes(category),
    },
    { name: 'takeaway', label: 'Takeaway', type: 'textarea', shownWhen: ({ category }) => READING_FIELDS.takeaway.on.includes(category) },
    { name: 'description', label: 'Description', type: 'textarea', advanced: true },
    { name: 'cover_url', label: 'Cover Image URL', type: 'image', advanced: true },
    { name: 'link', label: 'Purchase/Info Link', type: 'url', advanced: true },
    { name: 'isbn', label: 'ISBN', type: 'text', advanced: true, clean: (value) => toIsbn13(value) ?? value },
    { name: 'page_count', label: 'Pages', type: 'number', advanced: true },
  ],

  validate: (values) => bookFormErrors(values),

  detailPicture: (book, canEdit) => <OpenedBook book={book} canEdit={canEdit} />,

  detailSubtitle: (book) => <NameLink config={booksCollection} id={book.id} from="author" value={book.author} />,

  renderDetail: (book, onUpdate) => (
    <>
      <BookProgress book={book} onUpdate={onUpdate} />
      <BookVerdict book={book} onUpdate={onUpdate} />
      <RecipesFromBook bookId={book.id} />
      {book.cover_url?.startsWith('https://covers.openlibrary.org/') && <p className="text-xs text-muted-foreground">Cover from <a href="https://openlibrary.org" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">Open Library</a></p>}
      <p className="text-sm text-muted-foreground empty:hidden">
        {book.genre && <NameLink config={booksCollection} id={book.id} from="genre" value={book.genre} />}
        {book.page_count && book.category !== 'reading' ? `${book.genre ? ' · ' : ''}${book.page_count} pages` : null}
      </p>
      {book.description && <p className="whitespace-pre-wrap text-sm">{book.description}</p>}
      <DetailSection label="Find a copy">
        <div className="flex flex-wrap gap-4 text-sm">
          <a href={bookshopLinks(book.title, book.author).amazon} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-4 hover:decoration-2">Search Amazon UK</a>
          <a href={bookshopLinks(book.title, book.author).waterstones} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-4 hover:decoration-2">Search Waterstones</a>
        </div>
      </DetailSection>
    </>
  ),
};
