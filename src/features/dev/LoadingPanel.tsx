import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { loads } from '@/lib/load-metrics';
import { reviewStorage } from './storage-review';

export function LoadingPanel() {
  const { ownerId } = useAuth();
  const scan = useQuery({
    queryKey: ['dev', 'storage-review', ownerId],
    queryFn: reviewStorage,
    enabled: false,
    gcTime: 0,
    retry: false,
  });
  const used = loads.reused + loads.joined;
  const metrics = [
    ['Other queries', loads.foreground], ['Preloads', loads.background],
    ['Preloads used', `${used} of ${loads.completed} completed`],
    ['Ready before use', loads.reused], ['Still loading at use', loads.joined],
    ['After invalidation', loads.invalidated], ['Fresh cache hits', loads.hits],
    ['Table writes · HTTP OK', loads.writes], ['Write errors', loads.writeErrors],
    ['Query errors', loads.errors], ['Finance ledger', loads.finance], ['First Finance visit', loads.financeEntry],
  ];
  return (
    <details className="min-w-0 rounded-xl bg-card shadow-card px-4">
      <summary className="min-h-11 cursor-pointer py-3 font-semibold focus-visible:outline-ring">
        Loading and storage
      </summary>
      <p className="text-sm text-muted-foreground">
        Each completed preload counts once when a view uses it in this tab. One query can make several requests.
        Finance tracks the ledger separately.
      </p>
      <dl className="grid grid-cols-2 gap-4 py-4 md:grid-cols-3">
        {metrics.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="font-mono text-sm tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <h3 className="font-semibold">Confirmed saves</h3>
      <p className="my-2 text-sm text-muted-foreground">
        From submit to confirmation, including uploads and queue time. Covers Leave bookings, Setup,
        Travel journal entries, Inventory forms and online Watchlist ratings.
      </p>
      <dl className="mb-4 space-y-1 text-sm">
        {Object.entries(loads.saves).map(([area, stats]) => (
          <div key={area} className="flex flex-wrap justify-between gap-x-3">
            <dt>{area}</dt>
            <dd className="tabular-nums">{stats.count
              ? `${stats.count} saved · last ${stats.lastMs} ms · mean ${Math.round(stats.totalMs / stats.count)} ms`
              : 'No saves yet'}</dd>
          </div>
        ))}
      </dl>
      <h3 className="font-semibold">Stored files</h3>
      <p className="my-2 text-sm text-muted-foreground">
        Compare documents with payslips and credit reports, photos with travel memories, and uploaded
        pictures with the lists that show them.
        Files without a match may be backups. Recheck before any cleanup. This review never deletes files.
      </p>
      <Button className="mb-4 min-h-11" variant="outline" disabled={scan.isFetching || !ownerId}
        onClick={() => void scan.refetch()}>
        {scan.isFetching ? 'Checking files…' : scan.data ? 'Check again' : 'Review files'}
      </Button>
      <div role="status">
        {scan.isError && <p className="mb-4 text-sm">The review was incomplete. Please try again.</p>}
        {!scan.isFetching && !scan.isError && scan.data?.map(group => (
          <div key={group.name} className="mb-4 space-y-2 text-sm">
            <h4 className="font-semibold">{group.name}</h4>
            <p>{group.review.length} unmatched after 7 days ({Math.round(group.bytes / 1024).toLocaleString()} KiB)
              {' · '}{group.recent} recent or undated · {group.missing.length} missing</p>
            <ul className="space-y-1 break-all font-mono text-xs text-muted-foreground">
              {group.review.map(file => <li key={file.path}>{file.path} · {file.modified.slice(0, 10)}</li>)}
              {group.missing.map(path => <li key={path}>Missing · {path}</li>)}
            </ul>
          </div>
        ))}
      </div>
    </details>
  );
}
