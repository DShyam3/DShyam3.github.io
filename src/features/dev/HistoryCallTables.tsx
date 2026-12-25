import { getSessionUsageSamples } from '@/integrations/supabase/api-usage-fetch';
import { cn } from '@/lib/utils';
import {
  callsIn,
  describeResult,
  formatDuration,
  labelForProvider,
  serviceForProvider,
  type UsageRow,
} from '@/features/dev/api-status';

const CALL_LOG_ROWS = 100;

const callTime = (iso: string) => {
  const date = new Date(iso);
  const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return date.toDateString() === new Date().toDateString()
    ? time
    : `${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${time}`;
};

interface CallLogTableProps {
  historyRows: UsageRow[];
  historyQuery: { isPending: boolean };
  historyTimeoutMs: (row: UsageRow) => number | null;
}

export function CallLogTable({ historyRows, historyQuery, historyTimeoutMs }: CallLogTableProps) {
  return (
    <div className="space-y-4 rounded-xl border border-border/60 bg-card/40 p-4">
      <p className="text-xs text-muted-foreground">
        Newest {CALL_LOG_ROWS} records in this range.
      </p>
      {historyRows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{historyQuery.isPending ? 'Loading…' : 'No calls recorded in this range.'}</p>
      ) : (
        <div className="app-scroll overflow-x-auto overflow-y-hidden overscroll-y-auto">
          <table className="w-full text-left font-mono text-xs">
            <thead className="border-b border-border/60 text-muted-foreground">
              <tr>
                <th className="py-2 pr-3 font-medium">Time</th>
                <th className="py-2 pr-3 font-medium">API</th>
                <th className="py-2 pr-3 font-medium">Endpoint</th>
                <th className="py-2 pr-3 font-medium">Result</th>
                <th className="py-2 pr-3 text-right font-medium">Calls</th>
                <th className="py-2 text-right font-medium">Time taken</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {historyRows.slice(0, CALL_LOG_ROWS).map((row) => (
                <tr key={row.id}>
                  <td className="whitespace-nowrap py-2 pr-3 text-muted-foreground">{callTime(row.occurred_at)}</td>
                  <td className="whitespace-nowrap py-2 pr-3">{labelForProvider(row.provider)}</td>
                  <td className="break-all py-2 pr-3">{row.endpoint}</td>
                  <td className={cn('whitespace-nowrap py-2 pr-3', row.outcome === 'error' ? 'text-destructive' : row.outcome === 'rate_limited' ? 'text-chart-4' : '')}>
                    {describeResult(row, historyTimeoutMs(row))}
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums">{callsIn(row)}</td>
                  <td className="whitespace-nowrap py-2 text-right tabular-nums text-muted-foreground">{formatDuration(row.duration_ms) || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function SessionCallsTable({ sessionSamples }: { sessionSamples: ReturnType<typeof getSessionUsageSamples> }) {
  return (
    <div className="space-y-4 rounded-xl border border-border/60 bg-card/40 p-4">
      <p className="text-xs text-muted-foreground">
        Latest 30 calls made in this tab ({sessionSamples.length} captured).
      </p>
      {sessionSamples.length === 0 ? (
        <p className="text-sm text-muted-foreground">No calls captured in this tab yet.</p>
      ) : (
        <div className="app-scroll overflow-x-auto overflow-y-hidden overscroll-y-auto">
          <table className="w-full text-left font-mono text-xs">
            <thead className="border-b border-border/60 text-muted-foreground">
              <tr>
                <th className="py-2 pr-3 font-medium">Time</th>
                <th className="py-2 pr-3 font-medium">API</th>
                <th className="py-2 pr-3 font-medium">Endpoint</th>
                <th className="py-2 pr-3 text-right font-medium">Status</th>
                <th className="py-2 text-right font-medium">Time taken</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {sessionSamples.map((sample, idx) => (
                <tr key={`${sample.occurredAt}-${idx}`}>
                  <td className="whitespace-nowrap py-2 pr-3 text-muted-foreground">{callTime(sample.occurredAt)}</td>
                  <td className="whitespace-nowrap py-2 pr-3">{labelForProvider(sample.provider)}</td>
                  <td className="break-all py-2 pr-3">{sample.endpoint}</td>
                  <td
                    className={cn(
                      'whitespace-nowrap py-2 pr-3 text-right tabular-nums',
                      sample.outcome === 'error'
                        ? 'text-destructive'
                        : sample.outcome === 'rate_limited'
                          ? 'text-chart-4'
                          : '',
                    )}
                  >
                    {describeResult(
                      {
                        outcome: sample.outcome,
                        status_code: sample.statusCode,
                        duration_ms: sample.durationMs,
                      },
                      serviceForProvider(sample.provider)?.timeoutMs ?? null,
                    )}
                  </td>
                  <td className="py-2 text-right tabular-nums text-muted-foreground">{formatDuration(sample.durationMs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
