import { useMemo } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { CollectionPage } from '@/collections/components/CollectionPage';
import { collectionQuery } from '@/collections/useCollection';
import { CalendarDays } from '@/components/ui/icons';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { selectAllPages } from '@/integrations/supabase/select-all-pages';
import { photosCollection } from './photos';
import { byDateTaken } from './sorting';

const Photos = () => {
  const { isAdmin } = useAuth();
  // The page's own read, shared: a photo added or deleted changes the ids, and the dates are read again.
  const { data: photos } = useQuery(collectionQuery(photosCollection));
  const ids = photos?.map((photo) => photo.id).join();
  // The owner alone may ask. Its key is not one the browser saves (query-cache-persistence).
  const { data: dates } = useQuery({
    queryKey: ['photo_camera_details', 'taken', isAdmin, ids],
    enabled: isAdmin && Boolean(ids),
    placeholderData: keepPreviousData,
    gcTime: 0,
    queryFn: async () => {
      const { data, error } = await selectAllPages(
        (from, to) => supabase.from('photo_camera_details')
          .select('image_url, taken_at', { count: 'exact' }).order('image_url').range(from, to),
        (row) => row.image_url,
      );
      if (error) throw error;
      return data;
    },
  });

  const config = useMemo(() => {
    if (!isAdmin || !dates) return photosCollection;
    const taken = new Map(dates.flatMap((row) => (row.taken_at ? [[row.image_url, row.taken_at] as const] : [])));
    return {
      ...photosCollection,
      sortOptions: [
        ...(photosCollection.sortOptions ?? []),
        { key: 'taken', label: 'Date taken', icon: CalendarDays, compare: byDateTaken(taken) },
      ],
    };
  }, [isAdmin, dates]);

  return <CollectionPage config={config} />;
};

export default Photos;
