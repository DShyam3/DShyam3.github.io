import { useMemo } from 'react';
import { LayoutGrid, Library } from '@/components/ui/icons';
import { CollectionPage } from '@/collections/components/CollectionPage';
import type { CollectionConfig } from '@/collections/types';
import { ActionButton } from '@/components/shared/ActionButton';
import { useChoice } from '@/hooks/useChoice';
import { booksCollection, type BookRow } from './books';
import { BooksShelf } from './BooksShelf';
import { YearInBooks } from './YearInBooks';

const VIEWS = ['shelf', 'list'] as const;

const Books = () => {
  const [view, setView] = useChoice('view', VIEWS, 'shelf');
  const config = useMemo((): CollectionConfig<BookRow> => ({
    ...booksCollection,
    summary: () => view === 'shelf'
      ? <ActionButton icon={LayoutGrid} label="List" aria-label="Show as a list" onClick={() => setView('list')} />
      : <ActionButton icon={Library} label="Shelf" aria-label="Show as a shelf" onClick={() => setView('shelf')} />,
    customView: view === 'shelf' ? (context) => <BooksShelf {...context} /> : undefined,
    customViewSorts: true,
    footer: (all, canEdit) => <YearInBooks books={all} canEdit={canEdit} />,
  }), [view, setView]);
  return <CollectionPage config={config} />;
};

export default Books;
