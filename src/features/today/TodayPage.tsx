import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { recordAddress } from '@/collections/record-address';
import { collectionQuery } from '@/collections/useCollection';
import { AppShell } from '@/components/layout/AppShell';
import { NotOwner } from '@/components/layout/NotOwner';
import { PageLoader } from '@/components/layout/PageLoader';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { booksCollection, type BookRow } from '@/features/books/books';
import { ReadingNow } from '@/features/books/ReadingNow';
import { FinancePart } from '@/features/finance/FinanceSession';
import { nextTrip } from './next-trip';
import { TodayCard, TodayList, TodayRow } from './pieces';
import { Tonight } from './Tonight';
import { useToDos } from './useToDos';

const DAY = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

/** The owner's day, from every app's own rows. It keeps no copy and works nothing out that an app does not. */
export default function TodayPage() {
  const { isAdmin, isAuthLoading } = useAuth();
  if (isAuthLoading) return <PageLoader />;
  if (!isAdmin) return <NotOwner />;
  return <TodayView />;
}

function TodayView() {
  const navigate = useNavigate();
  const { rows, journal, loading, failed, retry } = useToDos();
  const books = useQuery(collectionQuery(booksCollection));
  const trip = journal && nextTrip(journal, new Date());
  const reading = ((books.data ?? []) as BookRow[]).filter((book) => book.category === 'reading');

  return (
    <AppShell title="Today" subtitle={DAY.format(new Date())}>
      <div className="grid grid-cols-1 items-start gap-4 py-4 lg:grid-cols-2 lg:gap-6">
        <div className="flex min-w-0 flex-col gap-4 lg:gap-6">
          {(loading || rows.length > 0 || failed.length > 0) && (
            <TodayCard app="today" title="Needs you">
              {rows.length > 0 && <TodayList>{rows.map(({ key, ...row }) => <TodayRow key={key} {...row} />)}</TodayList>}
              {loading && rows.length === 0 && <div role="status" aria-label="Loading what needs you"><Skeleton className="h-11 rounded-xl" /></div>}
              {failed.length > 0 && (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
                  <p>{new Intl.ListFormat('en-GB').format(failed)} did not load.</p>
                  <Button variant="outline" className="h-11" onClick={retry}>Try again</Button>
                </div>
              )}
            </TodayCard>
          )}
          <FinancePart />
        </div>
        <div className="flex min-w-0 flex-col gap-4 lg:gap-6">
          {trip && (
            <TodayCard app="travel" title={trip.label} to={trip.to}>
              <h3 className="text-2xl font-bold [overflow-wrap:anywhere]">{trip.title}</h3>
              <p className="text-sm text-muted-foreground">{trip.line}</p>
              {trip.booking && <p className="text-sm [overflow-wrap:anywhere]">{trip.booking.title} · {trip.booking.when}</p>}
            </TodayCard>
          )}
          <Tonight />
          <ReadingNow books={reading} onOpen={(id) => navigate(recordAddress('/books', id))} onShowAll={() => navigate('/books')} />
        </div>
      </div>
    </AppShell>
  );
}
