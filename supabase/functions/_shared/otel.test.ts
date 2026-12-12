import {
  buildOtlpLogsPayload,
  buildOtlpMetricsPayload,
  buildOtlpTracesPayload,
  generateSpanId,
  generateTraceId,
  parseOtlpHeaders,
  sanitizeErrorMessage,
  type OtlpApiEvent,
} from './otel.ts';
import { assertEquals, assertJsonEquals } from './test-assert.ts';

Deno.test('generateTraceId and generateSpanId return W3C hex lengths', () => {
  assertEquals(/^[0-9a-f]{32}$/.test(generateTraceId()), true);
  assertEquals(/^[0-9a-f]{16}$/.test(generateSpanId()), true);
});

Deno.test('sanitizeErrorMessage strips tokens, query strings and caps length', () => {
  const raw = 'Bearer eyJhbGciOi.secret.sig failed at https://api.example.com/v1?apikey=abc123&token=xyz';
  const cleaned = sanitizeErrorMessage(raw);
  assertEquals(cleaned, 'Bearer [redacted] failed at https://api.example.com/v1');
  assertEquals(sanitizeErrorMessage(new Error('HTTP 502 Bad Gateway')), 'Error: HTTP 502 Bad Gateway');
  assertEquals(sanitizeErrorMessage(null), null);
});

Deno.test('parseOtlpHeaders preserves base64 padding equals signs', () => {
  const parsed = parseOtlpHeaders('Authorization=Basic dXNlcjpwYXNz==, X-Scope=prod');
  assertEquals(parsed.Authorization, 'Basic dXNlcjpwYXNz==');
  assertEquals(parsed['X-Scope'], 'prod');
});

Deno.test('OTLP builders produce traces, metrics, and error-only logs with trace correlation', () => {
  const traceId = '0123456789abcdef0123456789abcdef';
  const events: OtlpApiEvent[] = [
    {
      provider: 'tmdb',
      endpoint: 'movie/:id',
      source: 'edge',
      status_code: 200,
      outcome: 'ok',
      duration_ms: 120,
      request_count: 3,
      error_message: null,
      trace_id: traceId,
    },
    {
      provider: 'openrouter',
      endpoint: 'models',
      source: 'cron',
      status_code: 502,
      outcome: 'error',
      duration_ms: 450,
      request_count: 1,
      error_message: 'HTTP 502 Bad Gateway',
      trace_id: traceId,
    },
  ];

  const traces = buildOtlpTracesPayload(events, 'test-svc', 1_700_000_000_000);
  const spans = traces.resourceSpans[0].scopeSpans[0].spans;
  assertEquals(spans.length, 2);
  assertEquals(spans[1].traceId, traceId);
  assertEquals(spans[1].status.code, 2);

  const logs = buildOtlpLogsPayload(events, 'test-svc', 1_700_000_000_000);
  const records = logs?.resourceLogs[0].scopeLogs[0].logRecords ?? [];
  assertEquals(records.length, 1);
  assertEquals(records[0].severityText, 'ERROR');
  assertEquals(records[0].traceId, traceId);

  const metrics = buildOtlpMetricsPayload(events, 'test-svc', 1_700_000_000_000);
  assertEquals(metrics.resourceMetrics[0].scopeMetrics[0].metrics.length, 2);
});

Deno.test('OTLP merges matching labels, excluding untimed calls from the latency mean', () => {
  const row: OtlpApiEvent = {
    provider: 'tmdb', endpoint: 'movie', source: 'cron', status_code: 200, outcome: 'ok',
    duration_ms: 100, request_count: 3, error_message: null, trace_id: null,
  };
  const result = buildOtlpMetricsPayload([
    row,
    { ...row, endpoint: 'tv', duration_ms: 200, request_count: 1 },
    { ...row, status_code: 204, duration_ms: null },
    { ...row, source: 'edge', duration_ms: null },
    { ...row, status_code: 500, outcome: 'error', duration_ms: 0 },
  ], 'test-svc');
  const [counter, gauge] = result.resourceMetrics[0].scopeMetrics[0].metrics as [
    { sum: { dataPoints: { asInt: string }[] } },
    { gauge: { dataPoints: { asDouble: number }[] } },
  ];
  assertJsonEquals(counter.sum.dataPoints.map(point => point.asInt), ['7', '3', '3']);
  assertJsonEquals(gauge.gauge.dataPoints.map(point => point.asDouble), [125, 0]);
});
