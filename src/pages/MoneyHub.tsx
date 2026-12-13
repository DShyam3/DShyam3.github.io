import { lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Skeleton } from '@/components/ui/skeleton';

// The tax and cost tables are the heavy part, so they load when the page does.
const MoneyHub = lazy(() =>
  import('@/features/thoughts/MoneyHub').then((module) => ({ default: module.MoneyHub })),
);

const MoneyHubPage = () => (
  <AppShell title="Thoughts" subtitle="Money Hub">
    <div className="px-4 md:px-0 py-3 space-y-4">
      <Link
        to="/thoughts"
        className="inline-flex min-h-11 items-center gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        All thoughts
      </Link>
      <Suspense fallback={<Skeleton className="h-96 rounded-lg" />}>
        <MoneyHub />
      </Suspense>
    </div>
  </AppShell>
);

export default MoneyHubPage;
