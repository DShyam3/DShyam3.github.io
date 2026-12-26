import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { reviewStorage } from './storage-review';

/** Looks for stored files no list shows, and lists that point at no file. Never deletes. */
export function FileReview() {
  const { ownerId } = useAuth();
  const scan = useQuery({
    queryKey: ['dev', 'storage-review', ownerId],
    queryFn: reviewStorage,
    enabled: false,
    gcTime: 0,
    retry: false,
  });

  return (
    <div className="min-w-0">
      <h3 className="text-sm font-semibold">Check stored files</h3>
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
    </div>
  );
}
