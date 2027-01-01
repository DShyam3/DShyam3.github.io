/**
 * Fire-and-forget usage telemetry for Edge Functions calling public APIs.
 * Writes directly to `public.api_usage_events` via the service role, exports
 * OTLP traces/logs/metrics when configured, and fails open so logging never
 * disrupts a live request.
 */

import { exportOtlpEvents, generateTraceId, sanitizeErrorMessage, type OtlpApiEvent } from './otel.ts';

export type ApiUsageOutcome = 'ok' | 'rate_limited' | 'error';

export interface ApiUsageEvent {
  provider: string;
  endpoint: string;
  source?: 'edge' | 'cron';
  statusCode?: number | null;
  outcome?: ApiUsageOutcome;
  durationMs?: number | null;
  requestCount?: number;
  errorMessage?: string | null;
  traceId?: string | null;
}

/** Collapses numeric path segments (`movie/105/recommendations` -> `movie/:id/recommendations`)
 *  so per-endpoint metrics aggregate cleanly without leaking or exploding cardinality. */
export function normalizeEndpoint(raw: string): string {
  return raw
    .split('?')[0]
    .replace(/^\/+|\/+$/g, '')
    .replace(/(^|\/)\d+(?=\/|$)/g, '$1:id')
    .slice(0, 120) || 'root';
}

export function outcomeFromStatus(status: number | null | undefined, provider?: string): ApiUsageOutcome {
  if (status === 429) return 'rate_limited';
  // TMDB answers 404 for a title it has removed: an answer, the same one every night, not a failed call.
  if (status === 404 && provider === 'tmdb') return 'ok';
  if (status != null && status >= 200 && status < 400) return 'ok';
  return 'error';
}

function toRow(event: ApiUsageEvent): OtlpApiEvent {
  const outcome = event.outcome ?? outcomeFromStatus(event.statusCode, event.provider);
  return {
    provider: event.provider.slice(0, 40),
    endpoint: normalizeEndpoint(event.endpoint),
    source: event.source ?? 'edge',
    status_code: event.statusCode ?? null,
    outcome,
    duration_ms: event.durationMs != null ? Math.max(0, Math.round(event.durationMs)) : null,
    request_count: Math.max(1, Math.round(event.requestCount ?? 1)),
    error_message: outcome === 'ok' ? null : sanitizeErrorMessage(event.errorMessage),
    trace_id: event.traceId ?? generateTraceId(),
  };
}

async function postRows(rows: OtlpApiEvent[]): Promise<void> {
  if (rows.length === 0) return;
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  const tasks: Promise<unknown>[] = [];
  const exportTask = exportOtlpEvents(rows).catch(() => {});
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil?: (task: Promise<unknown>) => void } }).EdgeRuntime;
  if (typeof runtime?.waitUntil === 'function') runtime.waitUntil(exportTask);
  else tasks.push(exportTask);
  if (supabaseUrl && serviceRoleKey) {
    tasks.push(
      fetch(`${supabaseUrl}/rest/v1/api_usage_events`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
          Prefer: 'return=minimal',
        },
        body: JSON.stringify(rows),
      }),
    );
  }

  await Promise.allSettled(tasks);
}

export async function recordApiUsage(event: ApiUsageEvent): Promise<void> {
  await postRows([toRow(event)]);
}

/**
 * Aggregates many upstream calls inside a single Edge Function / cron run into
 * one batched write per `(provider, endpoint, source, outcome, statusCode)`.
 */
export function createUsageBatcher(defaultSource: 'edge' | 'cron' = 'edge', batchTraceId = generateTraceId()) {
  const buckets = new Map<
    string,
    {
      provider: string;
      endpoint: string;
      source: 'edge' | 'cron';
      statusCode: number | null;
      outcome: ApiUsageOutcome;
      durationSum: number;
      durationN: number;
      count: number;
      errorMessage: string | null;
      traceId: string;
    }
  >();

  return {
    traceId: batchTraceId,
    record(event: ApiUsageEvent) {
      const provider = event.provider.slice(0, 40);
      const endpoint = normalizeEndpoint(event.endpoint);
      const source = event.source ?? defaultSource;
      const statusCode = event.statusCode ?? null;
      const outcome = event.outcome ?? outcomeFromStatus(statusCode, provider);
      const count = Math.max(1, Math.round(event.requestCount ?? 1));
      const errorMessage = outcome === 'ok' ? null : sanitizeErrorMessage(event.errorMessage);
      const traceId = event.traceId ?? batchTraceId;
      const key = `${provider}|${endpoint}|${source}|${outcome}|${statusCode ?? 'err'}`;
      const existing = buckets.get(key);
      if (existing) {
        existing.count += count;
        if (event.durationMs != null) {
          existing.durationSum += Math.max(0, event.durationMs) * count;
          existing.durationN += count;
        }
        if (!existing.errorMessage && errorMessage) {
          existing.errorMessage = errorMessage;
        }
      } else {
        buckets.set(key, {
          provider,
          endpoint,
          source,
          statusCode,
          outcome,
          durationSum: event.durationMs != null ? Math.max(0, event.durationMs) * count : 0,
          durationN: event.durationMs != null ? count : 0,
          count,
          errorMessage,
          traceId,
        });
      }
    },
    async flush() {
      if (buckets.size === 0) return;
      const rows: OtlpApiEvent[] = [...buckets.values()].map((b) => ({
        provider: b.provider,
        endpoint: b.endpoint,
        source: b.source,
        status_code: b.statusCode,
        outcome: b.outcome,
        duration_ms: b.durationN > 0 ? Math.round(b.durationSum / b.durationN) : null,
        request_count: b.count,
        error_message: b.errorMessage,
        trace_id: b.traceId,
      }));
      buckets.clear();
      await postRows(rows);
    },
  };
}

export type UsageBatcher = ReturnType<typeof createUsageBatcher>;

/**
 * Wraps `fetchImpl` so every call is recorded. The endpoint defaults to the
 * hostname only, never a path or query string. For addresses the owner saved,
 * pass a constant instead: daily totals are kept forever.
 */
export function measuredFetch(
  fetchImpl: typeof fetch,
  usage: UsageBatcher,
  provider: string,
  endpointOf: (url: URL) => string = (u) => u.hostname,
): typeof fetch {
  return async (input, init) => {
    const startedAt = Date.now();
    let endpoint = 'unknown';
    try {
      endpoint = endpointOf(new URL(input instanceof Request ? input.url : String(input)));
    } catch {
      // Unparseable input: the call itself will fail or be refused; still count it.
    }
    try {
      const res = await fetchImpl(input, init);
      const outcome = outcomeFromStatus(res.status, provider);
      const errorMessage = outcome === 'ok'
        ? null
        : `HTTP ${res.status}`;
      usage.record({ provider, endpoint, statusCode: res.status, outcome, durationMs: Date.now() - startedAt, errorMessage });
      return res;
    } catch (err) {
      usage.record({
        provider,
        endpoint,
        statusCode: null,
        outcome: 'error',
        durationMs: Date.now() - startedAt,
        errorMessage: err instanceof DOMException && err.name === 'TimeoutError' ? 'Request timed out' : 'Fetch failed',
      });
      throw err;
    }
  };
}
