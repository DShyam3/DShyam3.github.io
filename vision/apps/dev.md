# Dev (`/dev`)

**Access:** Private (admin-only RLS + 2FA)  
**Tier:** Private Operator Tool

## Purpose
Your private mission control for the entire site—external API health, rate limits, error debugging, background syncs, storage budgets, and live deployments.

## Already Built
- Focal Hero Health Banner with active alerts strip, `1h / 24h / 7d / 30d` traffic & error charts.
- Searchable & expandable **Logs & Debugger** (`Errors & 429s` / `All calls` / `This tab`) with actionable debug hints, Copy Debug JSON, and Grafana Cloud LGTM (TraceQL/LogQL) OTLP export.
- Per-API status cards covering TMDB, TrueLayer, Book Catalogues, Streaming Availability, News sources, Saved links, and browser cross-origin media/tiles.

## What Completes It
- **Cron & Background Job Control Panel:** One table showing every scheduled job (Watchlist 3-part sync, TrueLayer nightly sync, News ingest, Daily Link Check, Future Semantic Indexer) with last run, next run, duration, status, and a **1-click manual trigger** (respecting cooldowns).
- **Supabase & Storage Gauges:** Quick readout of DB row counts by app, storage bucket size (cutouts, travel photos, archived payslips), and free-tier headroom.
- **Deploy & Build Strip:** Current live commit SHA, build timestamp, and direct links to GitHub Actions & Supabase dashboard.

## Cross-App Connections
- Observes every external API and scheduled job across `Finance`, `Watchlist`, `Travel`, `News`, `Links`, `Books`, and `Inventory`.

## Inspiration
- **Better Stack / Checkly** — crisp incident & heartbeat clarity.
- **Grafana LGTM** — clean trace/log correlation.
- **Linear / Raycast** — dense, keyboard-first operator ergonomics.
