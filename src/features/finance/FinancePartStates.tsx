import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { TodayCard } from '@/features/today/pieces';

/** The card Finance fills on the Today page, before it can, and when it could not. */
export const FinanceCard = ({ aside, children }: { aside?: ReactNode; children: ReactNode }) => (
  <TodayCard app="finance" title="Bills and pay" to="/finance" aside={aside}>{children}</TodayCard>
);

export const FinancePartLoading = () => (
  <FinanceCard><div role="status" aria-label="Loading bills and pay"><Skeleton className="h-40 rounded-xl" /></div></FinanceCard>
);

export const FinancePartFailed = ({ onRetry }: { onRetry: () => void }) => (
  <FinanceCard>
    <p role="alert" className="text-sm text-muted-foreground">Finance did not load.</p>
    <Button variant="outline" className="h-11 self-start" onClick={onRetry}>Try again</Button>
  </FinanceCard>
);
