import { useQuery } from '@tanstack/react-query';
import { DetailSection } from '@/components/cards/CardDetailDialog';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { formatDateLong } from '@/lib/format-date';
import { asWritten, certaintyLabel, type BeliefRow } from './belief';

/** Under the `beliefs` key, so saving a belief reads its earlier versions again and none is kept on the device. */
const revisionsQuery = (beliefId: string) => ({
  queryKey: ['beliefs', 'revisions', beliefId],
  queryFn: async () => {
    const { data, error } = await supabase
      .from('belief_revisions')
      .select('id, quote, author, why, certainty, worded_at, replaced_at, retired_at, change_note')
      .eq('belief_id', beliefId)
      .order('replaced_at', { ascending: false });
    if (error) throw error;
    return data;
  },
});

const PROSE = 'whitespace-pre-wrap [overflow-wrap:anywhere]';
const QUIET = 'text-xs text-muted-foreground';

/** Why it is believed, and what each earlier version said that the next one did not. */
export function BeliefDetail({ belief }: { belief: BeliefRow }) {
  const { data: earlier, isError, refetch } = useQuery(revisionsQuery(belief.id));

  return (
    <>
      {belief.why && <DetailSection label="Why"><p className={PROSE}>{belief.why}</p></DetailSection>}

      <DetailSection label={belief.retired_at ? 'Believed until' : 'Worded'}>
        <p>
          {belief.retired_at
            ? formatDateLong(belief.retired_at)
            : belief.worded_at ? formatDateLong(belief.worded_at) : 'Before history was kept, so no date'}
        </p>
      </DetailSection>

      {isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
          Could not load earlier versions.
          <Button variant="outline" className="min-h-11" onClick={() => void refetch()}>Retry</Button>
        </div>
      ) : earlier && earlier.length > 0 && (
        <DetailSection label="Earlier">
          <ol className="space-y-2 pt-1">
            {earlier.map((version, i) => {
              const next = earlier[i - 1] ?? belief;
              const reworded = version.quote !== next.quote;
              return (
                <li key={version.id} className="space-y-2 rounded-xl bg-well p-3">
                  <p className={QUIET}>
                    {reworded && `${version.worded_at ? formatDateLong(version.worded_at) : 'No start date'} to `}
                    {formatDateLong(version.replaced_at)}
                  </p>
                  {reworded && <p className={`font-serif ${PROSE}`}>{asWritten(version)}</p>}
                  {version.author && version.author !== next.author && <p className={`${QUIET} ${PROSE}`}>— {version.author}</p>}
                  {version.certainty && version.certainty !== next.certainty && (
                    <p>{certaintyLabel(version.certainty)} → {certaintyLabel(next.certainty) ?? 'not said'}</p>
                  )}
                  {version.why && version.why !== next.why && (
                    <p className={PROSE}><span className="text-muted-foreground">Why, then: </span>{version.why}</p>
                  )}
                  {!version.retired_at && next.retired_at && <p>No longer believed</p>}
                  {version.retired_at && !next.retired_at && <p>Believed again</p>}
                  {version.change_note && (
                    <p className={PROSE}><span className="text-muted-foreground">What changed: </span>{version.change_note}</p>
                  )}
                </li>
              );
            })}
          </ol>
        </DetailSection>
      )}
    </>
  );
}
