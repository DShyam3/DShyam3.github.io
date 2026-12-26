import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Play } from 'lucide-react';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { Button } from '@/components/ui/button';
import { InfoTip } from '@/components/ui/info-tip';
import { Skeleton } from '@/components/ui/skeleton';
import { supabase } from '@/integrations/supabase/client';
import { formatRelativeTime } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { formatDuration } from './api-status';
import { JOBS, NEEDS_ATTENTION, STATE_LABELS, canRun, evidenceNote, formatWait, jobName, jobState, nextRun, sortJobs, type JobState, type ScheduledJob } from './jobs';

const STATE_TONE: Record<JobState, string> = {
  worked: 'bg-positive/10 text-positive',
  partly: 'bg-chart-4/10 text-chart-4',
  failed: 'bg-destructive/10 text-destructive',
  missed: 'bg-destructive/10 text-destructive',
  off: 'bg-chart-4/10 text-chart-4',
  running: 'bg-muted text-foreground',
  unknown: 'bg-muted text-muted-foreground',
  never: 'bg-muted text-muted-foreground',
};

const formatDue = (ms: number, nowMs: number) =>
  new Date(ms).toLocaleString('en-GB', ms - nowMs < 6 * 24 * 60 * 60 * 1000
    ? { weekday: 'short', hour: '2-digit', minute: '2-digit' }
    : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function ScheduledJobs({ nowMs }: { nowMs: number }) {
  const queryClient = useQueryClient();
  // What the last press of each Run button came back with.
  const [notes, setNotes] = useState<Record<string, string>>({});
  const jobs = useQuery({
    queryKey: ['dev', 'jobs'],
    staleTime: 30_000,
    refetchInterval: 60_000,
    queryFn: async (): Promise<ScheduledJob[] | null> => {
      const { data, error } = await supabase.rpc('get_scheduled_jobs');
      if (error?.code === 'PGRST202') return null;
      if (error) throw error;
      return data ?? [];
    },
  });
  const run = useMutation({
    mutationFn: async (job: string) => {
      const { data, error } = await supabase.rpc('run_scheduled_job', { p_job: job });
      if (error) throw error;
      return data;
    },
    onSuccess: (wait, job) => {
      setNotes((current) => ({ ...current, [job]: wait ? `Ran recently. Try again in ${formatWait(wait)}.` : 'Started. It can take a few minutes.' }));
      void queryClient.invalidateQueries({ queryKey: ['dev'] });
    },
    onError: (_error, job) => setNotes((current) => ({ ...current, [job]: 'Could not start it.' })),
  });

  const rows = sortJobs(jobs.data ?? [], nowMs);
  const attention = rows.filter((row) => NEEDS_ATTENTION.includes(jobState(row, nowMs))).length;

  return (
    <section aria-labelledby="dev-jobs-heading" className="min-w-0 space-y-4 rounded-2xl bg-card shadow-card p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex items-center gap-2">
          <h2 id="dev-jobs-heading" className="text-[1.4rem] leading-none">
            <DotMatrixText text="SCHEDULED JOBS" size="sm" />
          </h2>
          <InfoTip title="Scheduled jobs">
            <p>
              Worked comes from what each job recorded. Failed also covers an error answer, or nothing recorded.
              Unknown means nothing shows how it went. Last and next run are the schedule's own: a run you start here
              is not listed as the last run.
            </p>
          </InfoTip>
        </div>
        {jobs.data && (
          <span className={cn('font-mono text-xs', attention ? 'text-destructive' : 'text-muted-foreground')}>
            {attention ? `${attention} need${attention === 1 ? 's' : ''} attention` : `${rows.length} jobs`}
          </span>
        )}
      </div>

      {jobs.isPending ? (
        <Skeleton className="h-40 w-full rounded-xl" />
      ) : jobs.isError ? (
        <p role="alert" className="rounded-xl bg-destructive/10 p-4 text-xs text-destructive">Could not read the scheduled jobs.</p>
      ) : jobs.data === null ? (
        <p className="rounded-xl bg-muted/25 p-4 text-xs text-muted-foreground">Not set up yet: the database change has not been applied.</p>
      ) : (
        <ul className="divide-y divide-border/40 rounded-xl border border-border/60 bg-background/40">
          {rows.map((row) => {
            const state = jobState(row, nowMs);
            const next = row.active ? nextRun(row.schedule, nowMs) : null;
            const unit = JOBS[row.job]?.unit;
            const last = [
              row.started_at ? `Ran ${formatRelativeTime(row.started_at, nowMs)}` : 'No run recorded',
              row.duration_ms != null && `took ${formatDuration(row.duration_ms)}`,
              unit && row.items != null && row.items > 0 && `${row.items.toLocaleString()} ${unit}`,
              next != null && `next ${formatDue(next, nowMs)}`,
            ].filter(Boolean).join(' · ');
            const note = notes[row.job] ?? evidenceNote(row) ?? JOBS[row.job]?.noRun;
            return (
              <li key={row.job} className="flex items-center gap-3 px-3 py-3">
                <div className="min-w-0 grow space-y-1">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="min-w-0 break-words text-xs font-semibold text-foreground">{jobName(row.job)}</span>
                    <span className={cn('inline-flex min-h-5 items-center rounded-full px-2 font-mono text-xs font-medium', STATE_TONE[state])}>
                      {STATE_LABELS[state]}
                    </span>
                  </p>
                  <p className="font-mono text-xs leading-relaxed text-muted-foreground">{last}</p>
                  {note && <p role="status" className="text-xs text-muted-foreground">{note}</p>}
                </div>
                {canRun(row.job) && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="shrink-0"
                    aria-label={`Run ${jobName(row.job)} now`}
                    disabled={run.isPending && run.variables === row.job}
                    onClick={() => run.mutate(row.job)}
                  >
                    <Play aria-hidden="true" />
                    Run
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
