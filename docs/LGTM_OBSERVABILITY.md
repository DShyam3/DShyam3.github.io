# LGTM Observability Setup (Grafana Cloud Free Tier)

Every Supabase Edge Function that uses `supabase/functions/_shared/api-usage.ts` automatically exports standard **OpenTelemetry (OTLP/HTTP JSON)** telemetry when configured:

- **Tempo (`/v1/traces`)**: Client spans for every upstream API call (`TMDB`, `TrueLayer`, `OpenRouter`, `LMArena`, `RSS`, etc.) carrying `api.provider`, `api.endpoint`, `http.response.status_code`, and `error.message`.
- **Loki (`/v1/logs`)**: Structured `WARN` (429 rate-limit) and `ERROR` logs linked by W3C `traceId` so you can jump from a log line straight to its trace (and match any `trace_id` shown in `/dev`).
- **Mimir (`/v1/metrics`)**: `api_calls_total` (counter by `provider`, `outcome`, `source`) and `api_call_duration_ms` (latency gauge).

When the secrets below are unset, the exporter is a silent no-op.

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
- **PromQL (Mimir — p95 / max latency by provider):**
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
