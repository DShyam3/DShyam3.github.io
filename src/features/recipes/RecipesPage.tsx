import { lazy, Suspense, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CollectionPage } from '@/collections/components/CollectionPage';
import type { CollectionConfig, CollectionViewContext } from '@/collections/types';
import { collectionQuery } from '@/collections/useCollection';
import { PillSwitch } from '@/components/shared/PillSwitch';
import { Skeleton } from '@/components/ui/skeleton';
import { useChoice } from '@/hooks/useChoice';
import { recipeFacets } from './recipe-facts';
import { recipesCollection, type RecipeRow } from './recipes';

const RecipeMap = lazy(() => import('./map/RecipeMap'));
const CookbookWall = lazy(() => import('./wall/CookbookWall'));

const VIEWS = ['list', 'map', 'books'] as const;
const OPTIONS = [{ key: 'list', label: 'List' }, { key: 'map', label: 'Map' }, { key: 'books', label: 'Books' }] as const;

const Recipes = () => {
  const [view, setView] = useChoice('view', VIEWS, 'list');
  // The page's own read, so the filters can offer only what the recipes use.
  const { data: rows } = useQuery(collectionQuery<RecipeRow>(recipesCollection));
  const config = useMemo((): CollectionConfig<RecipeRow> => {
    const View = view === 'map' ? RecipeMap : view === 'books' ? CookbookWall : null;
    return {
      ...recipesCollection,
      facets: [...recipesCollection.facets, ...recipeFacets(rows ?? [])],
      summary: () => <PillSwitch label="View" options={OPTIONS} value={view} onChange={setView} className="w-fit" />,
      customView: View
        ? (context: CollectionViewContext<RecipeRow>) => (
          <Suspense fallback={<Skeleton className="h-64 rounded-2xl" />}><View {...context} /></Suspense>
        )
        : undefined,
    };
  }, [rows, view, setView]);
  return <CollectionPage config={config} />;
};

export default Recipes;
