import { loads } from '@/lib/load-metrics';
import { Fold } from './Fold';

export function LoadingPanel() {
  const { reads } = loads;
  const requests = [['Finance snapshot', reads.finance], ['TV library', reads.tv]] as const;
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
    <Fold id="dev-loading" title="Loading & saves" alert={loads.writeErrors > 0} note={loads.writeErrors > 0 && `${loads.writeErrors} failed`}>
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
      <h3 className="font-semibold">Database requests</h3>
      <p className="text-sm text-muted-foreground">
        Active reads {reads.active} · Peak {reads.peak}.
        Time to headers includes the network and server. Queue time is separate.
      </p>
      <dl className="space-y-2 text-sm tabular-nums">
        {requests.map(([name, read]) => (
          <div key={name}>
            <dt className="flex flex-wrap justify-between gap-x-3">
              {name}
              {read && <span className="font-mono">{read.outcome}</span>}
            </dt>
            <dd className="text-muted-foreground">
              {read ? <>
                {read.wait}&nbsp;ms queued · {read.concurrent} other {read.concurrent === 1 ? 'read' : 'reads'} at start
                <br />
                {read.headers !== undefined && <>{read.headers}&nbsp;ms to headers · </>}
                {read.body !== undefined ? <>{read.body}&nbsp;ms download</> : <>{read.duration}&nbsp;ms after dispatch</>}
              </> : 'No completed request yet'}
            </dd>
          </div>
        ))}
        <div>
          <dt>Last table write</dt>
          <dd className="font-mono text-muted-foreground [overflow-wrap:anywhere]">{loads.lastWrite || 'No writes yet'}</dd>
        </div>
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
    </Fold>
  );
}
