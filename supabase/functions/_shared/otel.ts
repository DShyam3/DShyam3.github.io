/**
 * Minimal, zero-dependency OTLP/HTTP JSON exporter for Supabase Edge Functions.
 *
 * Ships the three LGTM signals (Tempo traces, Loki logs, Mimir metrics) to
 * Grafana Cloud Free Tier (or a local `grafana/otel-lgtm` container) when
 * `OTEL_EXPORTER_OTLP_ENDPOINT` is configured as a Supabase secret.
 * Silent no-op when unset, and always fails open so telemetry never disrupts
 * live requests.
 */

export interface OtlpApiEvent {
  provider: string;
  endpoint: string;
  source: string;
  status_code: number | null;
  outcome: 'ok' | 'rate_limited' | 'error';
  duration_ms: number | null;
  request_count: number;
  error_message: string | null;
  trace_id: string | null;
}

function randomHex(bytes: number): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** 32-char lowercase hex W3C Trace Context trace ID. */
export const generateTraceId = (): string => randomHex(16);

/** 16-char lowercase hex W3C Trace Context span ID. */
export const generateSpanId = (): string => randomHex(8);

/**
 * Strips tokens, credentials, and query strings from an error message so
 * neither Postgres nor Grafana Cloud ever receives secrets or PII.
 */
export function sanitizeErrorMessage(raw: unknown): string | null {
  if (raw == null) return null;
  const text = raw instanceof Error
    ? `${raw.name}: ${raw.message}`
    : typeof raw === 'string'
      ? raw
      : String(raw);
  const cleaned = text
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, '$1 [redacted]')
    .replace(/\b(apikey|api_key|token|secret|password|authorization)=[^\s&;]+/gi, '$1=[redacted]')
    .replace(/\?[^\s)]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;
  return cleaned.slice(0, 240);
}

/** Parses standard `OTEL_EXPORTER_OTLP_HEADERS` (`Key=Value,Key2=Value2`). */
export function parseOtlpHeaders(raw: string | undefined): Record<string, string> {
  const headers: Record<string, string> = {};
  if (!raw) return headers;
  for (const part of raw.split(',')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key && value) headers[key] = value;
  }
  return headers;
}

const strAttr = (key: string, value: string) => ({ key, value: { stringValue: value } });
const intAttr = (key: string, value: number) => ({ key, value: { intValue: String(Math.round(value)) } });

const resourceOf = (serviceName: string, environment = 'production') => ({
  attributes: [
    strAttr('service.name', serviceName),
    strAttr('deployment.environment', environment),
  ],
});

const SCOPE = { name: 'dhyans-website.api-usage', version: '1.0.0' };

/** OTLP/HTTP JSON payload for Tempo (`/v1/traces`). */
export function buildOtlpTracesPayload(
  events: readonly OtlpApiEvent[],
  serviceName: string,
  nowMs = Date.now(),
  environment = 'production',
) {
  const endNs = BigInt(nowMs) * 1_000_000n;
  const spans = events.map((ev) => {
    const durMs = Math.max(1, ev.duration_ms ?? 1);
    const startNs = endNs - BigInt(durMs) * 1_000_000n;
    const attrs = [
      strAttr('api.provider', ev.provider),
      strAttr('api.endpoint', ev.endpoint),
      strAttr('api.source', ev.source),
      strAttr('api.outcome', ev.outcome),
      intAttr('api.request_count', ev.request_count),
    ];
    if (ev.status_code != null) attrs.push(intAttr('http.response.status_code', ev.status_code));
    if (ev.error_message) attrs.push(strAttr('error.message', ev.error_message));

    return {
      traceId: ev.trace_id ?? generateTraceId(),
      spanId: generateSpanId(),
      name: `${ev.provider} ${ev.endpoint}`,
      kind: 3, // SPAN_KIND_CLIENT
      startTimeUnixNano: startNs.toString(),
      endTimeUnixNano: endNs.toString(),
      attributes: attrs,
      status: ev.outcome === 'ok'
        ? { code: 1 } // STATUS_CODE_OK
        : { code: 2, message: ev.error_message ?? ev.outcome }, // STATUS_CODE_ERROR
    };
  });

  return {
    resourceSpans: [{
      resource: resourceOf(serviceName, environment),
      scopeSpans: [{ scope: SCOPE, spans }],
    }],
  };
}

/** OTLP/HTTP JSON payload for Loki (`/v1/logs`), emitted for warnings and errors. */
export function buildOtlpLogsPayload(
  events: readonly OtlpApiEvent[],
  serviceName: string,
  nowMs = Date.now(),
  environment = 'production',
) {
  const problems = events.filter((ev) => ev.outcome !== 'ok');
  if (problems.length === 0) return null;
  const timeNs = (BigInt(nowMs) * 1_000_000n).toString();

  const logRecords = problems.map((ev) => {
    const isRateLimit = ev.outcome === 'rate_limited';
    const attrs = [
      strAttr('api.provider', ev.provider),
      strAttr('api.endpoint', ev.endpoint),
      strAttr('api.source', ev.source),
      strAttr('api.outcome', ev.outcome),
      intAttr('api.request_count', ev.request_count),
    ];
    if (ev.status_code != null) attrs.push(intAttr('http.response.status_code', ev.status_code));
    if (ev.duration_ms != null) attrs.push(intAttr('api.duration_ms', ev.duration_ms));

    const body = ev.error_message
      ? `${ev.provider} ${ev.endpoint}: ${ev.error_message}`
      : `${ev.provider} ${ev.endpoint}: ${ev.outcome}${ev.status_code != null ? ` (${ev.status_code})` : ''}`;

    return {
      timeUnixNano: timeNs,
      severityNumber: isRateLimit ? 13 : 17, // WARN : ERROR
      severityText: isRateLimit ? 'WARN' : 'ERROR',
      body: { stringValue: body },
      attributes: attrs,
      traceId: ev.trace_id ?? '',
    };
  });

  return {
    resourceLogs: [{
      resource: resourceOf(serviceName, environment),
      scopeLogs: [{ scope: SCOPE, logRecords }],
    }],
  };
}

/** OTLP/HTTP JSON payload for Mimir (`/v1/metrics`): RED counters and latency gauge. */
export function buildOtlpMetricsPayload(
  events: readonly OtlpApiEvent[],
  serviceName: string,
  nowMs = Date.now(),
  environment = 'production',
) {
  const timeNs = (BigInt(nowMs) * 1_000_000n).toString();
  // Different endpoint and status buckets can share one metric series.
  const series = new Map<string, {
    attributes: ReturnType<typeof strAttr>[];
    calls: number;
    timed: number;
    totalMs: number;
  }>();
  for (const ev of events) {
    const key = JSON.stringify([ev.provider, ev.outcome, ev.source]);
    let point = series.get(key);
    if (!point) {
      point = {
        attributes: [
          strAttr('provider', ev.provider),
          strAttr('outcome', ev.outcome),
          strAttr('source', ev.source),
        ],
        calls: 0, timed: 0, totalMs: 0,
      };
      series.set(key, point);
    }
    const count = Math.max(1, ev.request_count);
    point.calls += count;
    if (ev.duration_ms != null) {
      point.timed += count;
      point.totalMs += ev.duration_ms * count;
    }
  }

  const points = [...series.values()];
  const countPoints = points.map(({ attributes, calls }) => ({
    attributes,
    startTimeUnixNano: timeNs,
    timeUnixNano: timeNs,
    asInt: String(calls),
  }));

  const durationPoints = points
    .filter(point => point.timed > 0)
    .map(({ attributes, totalMs, timed }) => ({
      attributes,
      timeUnixNano: timeNs,
      asDouble: totalMs / timed,
    }));

  const metrics: unknown[] = [
    {
      name: 'api_calls_total',
      unit: '1',
      sum: {
        aggregationTemporality: 1, // DELTA
        isMonotonic: true,
        dataPoints: countPoints,
      },
    },
  ];

  if (durationPoints.length > 0) {
    metrics.push({
      name: 'api_call_duration_ms',
      unit: 'ms',
      gauge: { dataPoints: durationPoints },
    });
  }

  return {
    resourceMetrics: [{
      resource: resourceOf(serviceName, environment),
      scopeMetrics: [{ scope: SCOPE, metrics }],
    }],
  };
}

/**
 * Ships batched API usage events to an OTLP/HTTP endpoint (Grafana Cloud LGTM
 * or local `grafana/otel-lgtm`). Fails open and never throws.
 */
export async function exportOtlpEvents(
  events: readonly OtlpApiEvent[],
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  if (events.length === 0) return;
  const endpoint = Deno.env.get('OTEL_EXPORTER_OTLP_ENDPOINT')?.replace(/\/+$/, '');
  if (!endpoint) return;

  const serviceName = Deno.env.get('OTEL_SERVICE_NAME') || 'dhyans-website-edge';
  const environment = Deno.env.get('OTEL_ENV') || 'production';
  const headers = {
    'Content-Type': 'application/json',
    ...parseOtlpHeaders(Deno.env.get('OTEL_EXPORTER_OTLP_HEADERS')),
  };

  const nowMs = Date.now();
  const posts: Array<[string, unknown]> = [
    [`${endpoint}/v1/traces`, buildOtlpTracesPayload(events, serviceName, nowMs, environment)],
    [`${endpoint}/v1/metrics`, buildOtlpMetricsPayload(events, serviceName, nowMs, environment)],
  ];
  const logsPayload = buildOtlpLogsPayload(events, serviceName, nowMs, environment);
  if (logsPayload) posts.push([`${endpoint}/v1/logs`, logsPayload]);

  await Promise.allSettled(
    posts.map(([url, body]) =>
      fetchImpl(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(3000),
      }),
    ),
  );
}
