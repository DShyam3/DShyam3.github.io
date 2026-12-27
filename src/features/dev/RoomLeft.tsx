import { useQuery } from '@tanstack/react-query';
import { Skeleton } from '@/components/ui/skeleton';
import { supabase } from '@/integrations/supabase/client';
import { cn } from '@/lib/utils';
import { Fold } from './Fold';
import { FileReview } from './FileReview';
import { DATABASE_LIMIT_BYTES, FILES_LIMIT_BYTES, formatBytes, summariseStorage } from './storage-usage';

const NEARLY_FULL = 0.8;

function Meter({ label, used, limit }: { label: string; used: number; limit: number }) {
  const share = Math.min(1, used / limit);
  return (
    <div className="space-y-2">
      <p className="flex flex-wrap justify-between gap-x-3 font-mono text-xs">
        <span className="font-semibold text-foreground">{label}</span>
        <span className="tabular-nums text-muted-foreground">
          {formatBytes(used)} of {formatBytes(limit)} · {formatBytes(Math.max(0, limit - used))} left
        </span>
      </p>
      <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)} className="h-2 overflow-hidden rounded-full bg-muted">
        <div className={cn('h-full rounded-full', share > NEARLY_FULL ? 'bg-destructive' : 'bg-positive')} style={{ width: `${share * 100}%` }} />
      </div>
    </div>
  );
}

function Lines({ rows }: { rows: ReadonlyArray<{ name: string; detail: string }> }) {
  return (
    <ul className="divide-y divide-border/40 font-mono text-xs">
      {rows.map((row) => (
        <li key={row.name} className="flex flex-wrap justify-between gap-x-3 py-2">
          <span className="min-w-0 break-words text-foreground">{row.name}</span>
          <span className="tabular-nums text-muted-foreground">{row.detail}</span>
        </li>
      ))}
    </ul>
  );
}

export function RoomLeft() {
  const usage = useQuery({
    queryKey: ['dev', 'storage-usage'],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_storage_usage');
      if (error?.code === 'PGRST202') return null;
      if (error) throw error;
      return summariseStorage(data ?? []);
    },
  });

  const fullest = usage.data ? Math.max(usage.data.databaseBytes / DATABASE_LIMIT_BYTES, usage.data.fileBytes / FILES_LIMIT_BYTES) : 0;

  return (
    <Fold
      id="dev-room"
      title="ROOM LEFT"
      alert={fullest > NEARLY_FULL}
      note={usage.isError ? 'Could not read the sizes' : usage.data && `${Math.round(fullest * 100)}% used`}
    >
      {usage.isPending ? (
        <Skeleton className="h-24 w-full rounded-xl" />
      ) : usage.isError ? (
        <p role="alert" className="rounded-xl bg-destructive/10 p-4 text-xs text-destructive">Could not read the sizes.</p>
      ) : usage.data === null ? (
        <p className="rounded-xl bg-muted/25 p-4 text-xs text-muted-foreground">Not set up yet: the database change has not been applied.</p>
      ) : (
        <>
          <Meter label="Database" used={usage.data.databaseBytes} limit={DATABASE_LIMIT_BYTES} />
          <Meter label="Files" used={usage.data.fileBytes} limit={FILES_LIMIT_BYTES} />
          <details>
            <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold focus-visible:outline-ring">
              By app and by folder
            </summary>
            <Lines rows={usage.data.apps.map((app) => ({ name: app.app, detail: `${app.rows.toLocaleString()} rows · ${formatBytes(app.bytes)}` }))} />
            {usage.data.buckets.length > 0 && (
              <>
                <h3 className="pt-3 text-sm font-semibold">Stored files</h3>
                <Lines rows={usage.data.buckets.map((bucket) => ({ name: bucket.name, detail: `${(bucket.items ?? 0).toLocaleString()} files · ${formatBytes(bucket.bytes)}` }))} />
              </>
            )}
          </details>
        </>
      )}
      <FileReview />
    </Fold>
  );
}
