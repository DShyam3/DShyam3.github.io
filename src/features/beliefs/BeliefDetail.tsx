import { useQuery } from '@tanstack/react-query';
import { DetailSection } from '@/components/cards/CardDetailDialog';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { formatDateLong } from '@/lib/format-date';
import { certaintyLabel, type BeliefRow } from './belief';

/** Under the `beliefs` key, so saving a belief reads its earlier wordings again and none is kept on the device. */
const revisionsQuery = (beliefId: string) => ({
  queryKey: ['beliefs', 'revisions', beliefId],
  queryFn: async () => {
    const { data, error } = await supabase
      .from('belief_revisions')
      .select('id, quote, author, why, certainty, worded_at, replaced_at, change_note')
      .eq('belief_id', beliefId)
      .order('replaced_at', { ascending: false });
    if (error) throw error;
    return data;
  },
});

const PROSE = 'whitespace-pre-wrap [overflow-wrap:anywhere]';

/** Why it is believed, and each earlier wording with what changed it. */
export function BeliefDetail({ belief }: { belief: BeliefRow }) {
  const { data: earlier, isPending, isError, refetch } = useQuery(revisionsQuery(belief.id));

  return (
    <>
      <DetailSection label="Why">
        {belief.why ? <p className={PROSE}>{belief.why}</p> : <p className="text-muted-foreground">Not said yet.</p>}
      </DetailSection>

      <DetailSection label="This wording">
        <p>
          {belief.worded_at
            ? `Since ${formatDateLong(belief.worded_at)}.`
            : 'Saved before this page kept earlier wordings. If it was changed before then, that was not recorded.'}
        </p>
      </DetailSection>

      <DetailSection label="Earlier wordings">
        {isError ? (
          <div role="alert" className="flex flex-wrap items-center gap-2">
            Could not load them.
            <Button variant="outline" className="min-h-11" onClick={() => void refetch()}>Retry</Button>
          </div>
        ) : isPending ? (
          <p role="status" className="text-muted-foreground">Loading…</p>
        ) : earlier.length === 0 ? (
          <p className="text-muted-foreground">None kept.</p>
        ) : (
          <ol className="space-y-2 pt-1">
            {earlier.map((wording) => (
              <li key={wording.id} className="space-y-2 rounded-xl bg-well p-3">
                <p className={`font-serif ${PROSE}`}>"{wording.quote}"</p>
                {wording.author && wording.author !== belief.author && (
                  <p className={`text-muted-foreground ${PROSE}`}>— {wording.author}</p>
                )}
                <p className="text-xs text-muted-foreground">
                  {wording.worded_at
                    ? `${formatDateLong(wording.worded_at)} to ${formatDateLong(wording.replaced_at)}`
                    : `Until ${formatDateLong(wording.replaced_at)}. When it was written was not recorded.`}
                  {wording.certainty && ` ${certaintyLabel(wording.certainty)} when it was replaced.`}
                </p>
                <p className={PROSE}>
                  <span className="text-muted-foreground">What changed it: </span>
                  {wording.change_note ?? 'not said.'}
                </p>
                {wording.why && wording.why !== belief.why && (
                  <p className={PROSE}>
                    <span className="text-muted-foreground">Why, when it was replaced: </span>
                    {wording.why}
                  </p>
                )}
              </li>
            ))}
          </ol>
        )}
      </DetailSection>
    </>
  );
}
