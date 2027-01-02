import { Link } from 'react-router-dom';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { recordAddress } from '@/collections/record-address';
import { collectionQuery } from '@/collections/useCollection';
import { Skeleton } from '@/components/ui/skeleton';
import { booksCollection, type BookRow } from '@/features/books/books';
import { projectAddress, projectsCollection, type ProjectRow } from '@/features/projects/projects';
import { thoughtAddress, londonToday } from '@/features/thoughts/piece';
import { useVisitedCities } from '@/features/travel/useVisitedCities';
import { latestCity, newestOf } from './fact-cards';

/** The series of the last episode watched. Under the diary's key, so marking an episode refreshes both. */
const lastSeriesQuery = queryOptions({
  queryKey: ['watchlist', 'diary', 'last-series'],
  queryFn: async () => {
    const { data, error } = await supabase
      .from('tv_show_episodes')
      .select('id, tv_show_seasons!inner(tv_shows!inner(title))')
      .eq('watched', true)
      .lte('watched_at', new Date().toISOString())
      .eq('tv_show_seasons.tv_shows.library_state', 'active')
      .order('watched_at', { ascending: false })
      .limit(1);
    if (error) throw error;
    return data[0]?.tv_show_seasons.tv_shows.title ?? null;
  },
});

/** One title, not the collection's read, which carries every thought's whole text. */
const lastEssayQuery = queryOptions({
  queryKey: ['thoughts', 'last-essay'],
  queryFn: async () => {
    const { data, error } = await supabase
      .from('thoughts')
      .select('title, slug')
      .eq('category', 'essay')
      // The owner may read drafts too, and Home shows none.
      .lte('published_on', londonToday())
      .order('published_on', { ascending: false })
      .limit(1);
    if (error) throw error;
    return data[0] ?? null;
  },
});

/** What the owner has been up to, from rows any visitor can read. A part with nothing to say is left out. */
export function LatelyRow() {
  const books = useQuery(collectionQuery(booksCollection));
  const projects = useQuery(collectionQuery(projectsCollection));
  const essay = useQuery(lastEssayQuery);
  const series = useQuery(lastSeriesQuery);
  const { visitedCities, loading: citiesLoading } = useVisitedCities();

  const book = newestOf((books.data ?? []) as BookRow[], (row) => row.category === 'reading');
  const project = newestOf((projects.data ?? []) as ProjectRow[], (row) => row.status === 'in-progress');
  const city = latestCity(visitedCities, new Date());

  const items = [
    book && { label: 'Reading', value: book.title, to: recordAddress('/books', book.id) },
    series.data && { label: 'Last series watched', value: series.data, to: '/watchlist/diary' },
    project && { label: 'Building', value: project.title, to: projectAddress(project) },
    city && { label: 'Latest city on my map', value: city.city_name, to: '/travel' },
    essay.data && { label: 'Latest essay', value: essay.data.title, to: thoughtAddress(essay.data) },
  ].filter((item) => !!item);

  // All at once: parts arriving one by one would push the page down each time.
  const loading = [books, projects, essay, series].some((query) => query.isLoading) || citiesLoading;
  if (!loading && items.length === 0) return null;

  return (
    <section aria-label="Lately">
      <div className="home-section-header">
        <span className="home-section-eyebrow">Lately</span>
      </div>
      {loading ? <Skeleton className="h-16 w-full rounded-2xl" /> : (
        <ul role="list" className="lately-row surface-card">
          {items.map((item) => (
            <li key={item.label}>
              <Link to={item.to} data-section={item.to.split(/[/?]/)[1]} className="lately-item">
                <span className="lately-label">{item.label}</span>
                <span className="lately-value">{item.value}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
