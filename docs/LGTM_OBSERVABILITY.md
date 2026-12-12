# LGTM Observability Setup (Grafana Cloud Free Tier)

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

## 3. Optional local sandbox (`grafana/otel-lgtm`)

To experiment locally with PromQL, LogQL, and TraceQL without a Grafana Cloud account:

```bash
docker run -p 3000:3000 -p 4318:4318 --rm -ti grafana/otel-lgtm
```

Then set `OTEL_EXPORTER_OTLP_ENDPOINT=http://host.docker.internal:4318` in `supabase/.env.local` and open `http://localhost:3000` (default login `admin` / `admin`).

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
