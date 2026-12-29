# Observability in Dev and Grafana

**Without a Grafana account**, use **Dev → Loading and saves** for the current tab and the Dev service history for recorded API calls. The optional local stack in section 3 can verify the exporter on your computer. Only configure hosted secrets if you have an OTLP destination reachable from Supabase.

The preload figures count completed query fetches. A view can reuse a fresh result or join a preload already in progress. Each counts at most once. Unused results can include data prepared for offline use, expired data and reads outside the tracked views. The first Finance visit is tracked separately because its ledger lives outside the query cache. Confirmed saves measure submission through acknowledgement, including queue time and uploads, for the actions listed on the panel. Reloading or signing out clears these tab-only measurements. They are never sent to Grafana.

### Reading the database timings

[Local comparison](../../performance/dev-loading-baseline.md) · [Dev features](FEATURES.md)

- Database requests shows the last completed Finance snapshot and packed TV request. A retry or another page replaces the previous sample. The result describes that HTTP request. A fallback can still make a page usable after a failure.
- Queued time starts when the database wrapper receives the read and ends at dispatch. It excludes waiting for the preload task to start, sign-in and rendering. API duration starts at dispatch. A queued read discarded at logout never reaches API telemetry.
- Time to headers includes the browser, network and server. Download ends when the existing timeout handler finishes reading the response body. If the response fails partway, the panel shows elapsed time after dispatch and any available header timing.
- The peak counts overlapping tracked database GET and HEAD requests. The count beside a sample excludes that read itself. The most recent table write shows only method, table and outcome. A timeout leaves server completion uncertain.
- These extra details stay in this tab and clear at sign-out or reload. They add no network calls. Existing aggregate usage reporting still runs.

### Edge telemetry

Supabase Edge Functions and scheduled jobs using `supabase/functions/_shared/api-usage.ts` can send OpenTelemetry over HTTP to Grafana. Browser calls in `/dev` go directly to Postgres. A browser trace ID alone cannot locate an Edge span.

- **Tempo (`/v1/traces`)** receives one span per reported usage row. In a batch each row groups calls by provider, endpoint, source, outcome and status. Its duration represents the average reported latency and its end time is the export time. Check `api.request_count` when diagnosing a slow job.
- **Loki (`/v1/logs`)** receives warnings for rate limits and errors for other failures. The trace ID links each record to its Edge trace when both reach Grafana.
- **Mimir (`/v1/metrics`)** receives one counter delta per provider, outcome and source per export. The latency gauge for that series averages the timed rows, weighted by call count. Untimed rows count toward volume only. Individual request percentiles cannot be recovered from the gauge.

The exporter stays off until the endpoint is set. Supabase Edge Runtime uses `waitUntil` for delivery. Other runtimes wait for the export alongside the database write. Each signal has a three-second timeout. Delivery is best effort and failures do not trigger retries or fail the business request. Verify receipt in Grafana independently of the rows in `/dev`.

## 1. Create a Grafana Cloud Free Tier stack

1. Sign up at [grafana.com](https://grafana.com/) (Free Forever tier: 50 GB Loki logs, 50 GB Tempo traces, 10k Mimir metric series).
2. In your Grafana Cloud Portal, open **OpenTelemetry → Configure**.
3. Generate an API token and copy:
   - **OTLP Endpoint** (e.g. `https://otlp-gateway-prod-eu-west-2.grafana.net/otlp`)
   - **Authorization header** (`Authorization=Basic <base64(instanceId:token)>`)

## 2. Set Supabase Edge Function secrets

Run once against your linked Supabase project:

```bash
supabase secrets set \
  OTEL_EXPORTER_OTLP_ENDPOINT="https://otlp-gateway-prod-eu-west-2.grafana.net/otlp" \
  OTEL_EXPORTER_OTLP_HEADERS="Authorization=Basic <your-base64-token>" \
  OTEL_SERVICE_NAME="dhyans-website-edge"
```

Re-deploy any Edge Function to pick up the updated `_shared/api-usage.ts` and `_shared/otel.ts`.

## 3. Local Grafana without a cloud account

The [local LGTM image](https://grafana.com/docs/opentelemetry/docker-lgtm/) uses Prometheus for metrics. Enable [delta conversion](https://prometheus.io/docs/guides/opentelemetry/#delta-temporality) so the request counter is retained. Run this from a terminal and leave it open during the check.

```bash
docker run --rm -it -p 127.0.0.1:3000:3000 -p 127.0.0.1:4318:4318 \
  -e PROMETHEUS_EXTRA_ARGS=--enable-feature=otlp-deltatocumulative grafana/otel-lgtm
```

Once the stack is ready, run this synthetic check in a second terminal at the repository root. It sends no site records and clears any inherited OTLP credentials for this process.

```bash
deno eval '
import { exportOtlpEvents, generateTraceId } from "./supabase/functions/_shared/otel.ts";
Deno.env.set("OTEL_EXPORTER_OTLP_ENDPOINT", "http://127.0.0.1:4318");
Deno.env.delete("OTEL_EXPORTER_OTLP_HEADERS");
Deno.env.set("OTEL_SERVICE_NAME", "dshyam-local-check");
Deno.env.set("OTEL_ENV", "test");
const trace_id = generateTraceId();
await exportOtlpEvents([{ source: "edge", provider: "sample", endpoint: "probe", status_code: 503,
  outcome: "error", duration_ms: 150, request_count: 3, error_message: "Synthetic telemetry check", trace_id }]);
console.log(trace_id);'
```

Open [Grafana Explore](http://localhost:3000/explore). Paste the printed ID into Tempo. In Loki, search for `{service_name="dshyam-local-check"}` and check that the log has the same trace ID. In Prometheus, query `{provider="sample"}`. A fresh stack should show a counter of 3 and a duration of 150 ms. The local exporter can append the unit to the gauge name, producing `api_call_duration_ms_milliseconds`. Stop the stack with Ctrl+C when finished. Local storage is temporary. Hosted Supabase cannot send to this loopback address.

## 4. Starter queries to practice LGTM

- **PromQL (Mimir — error rate by provider over 24h):**
  ```promql
  sum by (provider) (increase(api_calls_total{outcome="error"}[24h]))
  ```
- **PromQL (Mimir — highest latest batch mean across series for each provider):**
  ```promql
  max by (provider) (api_call_duration_ms)
  ```
- **LogQL (Loki — all errors and rate limits):**
  ```logql
  {service_name="dhyans-website-edge"} | detected_level=~"error|warn"
  ```
- **TraceQL (Tempo — slow or failing calls, or paste a `trace_id` from `/dev`):**
  ```traceql
  { resource.service.name = "dhyans-website-edge" && (status = error || duration > 3s) }
  ```
