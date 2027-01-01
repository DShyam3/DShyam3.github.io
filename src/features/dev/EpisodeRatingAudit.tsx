import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { formatCount, readEpisodeRatingAudit } from './backfill';

const utc = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
const score = (n: number | null) => n === null ? 'No score' : n.toFixed(1);

export function EpisodeRatingAudit({ finishedAt }: { finishedAt?: string | null }) {
  const { data, isPending, isError } = useQuery({
    queryKey: ['dev', 'episode-rating-audit', finishedAt],
    staleTime: 5 * 60_000,
    retry: 1,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc('get_episode_rating_audit').abortSignal(signal);
      if (error) throw error;
      return readEpisodeRatingAudit(data);
    },
  });
  if (isPending) return <p role="status">Reading episode changes…</p>;
  if (isError) return <p role="alert">Could not load episode changes. Try Refresh.</p>;
  return (
    <div className="space-y-2 [overflow-wrap:anywhere]">
      <p>
        <strong className="text-foreground">Shared IMDb IDs</strong> · {formatCount(data.groups)} groups · {formatCount(data.episodes)} aired episodes · {formatCount(data.shows)} shows.
        {' '}This includes rated episodes. A first check can also be held when a future episode shares the ID.
      </p>
      <p><strong className="text-foreground">Checked without a score</strong> · {formatCount(data.unavailable)} unique episode IDs checked directly since airing.</p>
      <p>
        <strong className="text-foreground">Last 24 hours</strong> · {formatCount(data.added)} scores added (including {formatCount(data.recovered)} recovered)
        {' '}· {formatCount(data.changed)} changed · {formatCount(data.cleared)} cleared · {formatCount(data.rematched)} IMDb IDs rematched.
        {' '}A rematch can also change a score.
      </p>
      {data.recent.length === 0 ? <p>No episode changes recorded yet.</p> : (
        <details>
          <summary className="min-h-11 cursor-pointer rounded py-3 font-medium text-foreground focus-visible:outline-ring">
            Latest episode changes ({data.recent.length})
          </summary>
          <ol className="divide-y divide-border/50">
            {data.recent.map(r => (
              <li key={[r.changed_at, r.show_title, r.season_number, r.episode_number].join('/')} className="py-2">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="font-medium text-foreground">{r.show_title} · S{r.season_number} E{r.episode_number}</span>
                  <time dateTime={r.changed_at}>{utc.format(new Date(r.changed_at))} UTC</time>
                </div>
                <span>{score(r.old_rating)} ({r.old_imdb_id ?? 'No ID'}) → {score(r.new_rating)} ({r.new_imdb_id ?? 'No ID'})</span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}
