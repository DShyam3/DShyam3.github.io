import { useQuery } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { supabase } from '@/integrations/supabase/client';
import { CERTAINTY } from './belief';
import { BeliefBook, BeliefEntry } from './BeliefBook';
import { ViewSwitch } from './ViewSwitch';

/**
 * What a visitor may read, named column by column: the database refuses any other. The owner's own look at
 * this page asks for the same, so it shows exactly what a visitor gets.
 */
const publicQuery = (owner: boolean) => ({
  // The database answers a signed-in owner and a visitor by different rules.
  queryKey: ['beliefs', 'public', owner],
  queryFn: async () => {
    const { data, error } = await supabase
      .from('beliefs')
      .select('id, quote, author, why, certainty')
      .eq('is_public', true);
    if (error) throw error;
    // Surest first, then by wording: when each was written is not public.
    const rank = (certainty: string | null) => CERTAINTY.findIndex((option) => option.key === certainty);
    return data.sort((a, b) => rank(b.certainty) - rank(a.certainty) || a.quote.localeCompare(b.quote));
  },
});

export function PublicBeliefs({ owner }: { owner: boolean }) {
  const { data, isPending, isError, refetch } = useQuery(publicQuery(owner));

  return (
    <AppShell
      title="Beliefs"
      subtitle="My principles"
      toolbar={owner ? <div className="flex justify-end py-2"><ViewSwitch /></div> : undefined}
    >
      {isError ? (
        <div role="alert" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 py-4">
          Could not load beliefs.
          <Button variant="outline" className="min-h-11" onClick={() => void refetch()}>Retry</Button>
        </div>
      ) : isPending ? (
        <Skeleton className="mx-auto h-80 w-full max-w-4xl rounded-2xl" />
      ) : data.length === 0 ? (
        <p className="py-20 text-center font-serif text-lg text-muted-foreground">{owner ? 'Nothing public yet' : 'No beliefs here yet'}</p>
      ) : (
        <BeliefBook>
          {data.map((belief) => <li key={belief.id}><BeliefEntry belief={belief} /></li>)}
        </BeliefBook>
      )}
    </AppShell>
  );
}
