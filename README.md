# Dhyan's Website - Personal Portfolio & Tracker

Welcome to my personal corner of the web. This site serves as a central hub to showcase my personal interests, curated collections, and ongoing trackers.

## 🌟 About This Site

This platform is more than just a tracker; it's a window into what I value and how I spend my time. It features:

- **Inventory**: A curated showcase of my technology, wardrobe, and kitchen essentials.
- **Watchlist**: My personal tracking for TV shows and movies, including release schedules and progress monitoring.
- **Finance**: A private income/tax/budget dashboard, including live bank sync via TrueLayer.
- **Insights**: Collections of books, articles, and inspirations that shape my perspective.
- **Personal Touch**: A glimpse into my beliefs, favorite recipes, and photography.

Every app has its own folder in `src/features/` and its own documents in `docs/`:
what it does, what is next, and why it is the way it is. Start at [docs/README.md](docs/README.md).

## 🛠️ Technology Stack

- **Frontend**: Vite, TypeScript, React, shadcn-ui, Tailwind CSS
- **Backend**: Supabase (Postgres + Row Level Security + Auth + Storage + Edge Functions + pg_cron)
- **Data Integration**: TMDB API (media metadata), TrueLayer (open banking, Finance page only)
- **Deployment**: GitHub Pages, via a GitHub Actions workflow (`.github/workflows/deploy.yml`)

## 🚀 Getting Started

```sh
# Clone the repository
git clone https://github.com/DShyam3/DShyam3.github.io.git

# Install dependencies
npm i

# Start the development server
npm run dev        # http://localhost:8080

# Other useful scripts
npm run build       # production build
npm run lint         # eslint -- 0 errors and 0 warnings required
npm run typecheck    # application TypeScript check (runs in CI)
npm run typecheck:functions # Deno check for Supabase Edge Functions (runs in CI)
```

## 🔐 Environment Setup (local `.env`)

Copy [`.env.example`](.env.example) to `.env` and replace only its placeholder values. Do not add server secrets to this file or give them a `VITE_` prefix.

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY` — the anon key. Meant to be public; RLS is what actually protects data, not this key.
- `VITE_TMDB_IMAGE_BASE_URL` — just the TMDB image CDN base (`https://image.tmdb.org/t/p/w500`), not a secret.
- `VITE_ADMIN_EMAIL` — the Supabase Auth account the `/auth` password box signs in as. It grants nothing; admin rights come from `public.admin_users`.

**Not needed / intentionally removed**: `VITE_TMDB_API_KEY`, `VITE_TMDB_BASE_URL`, `VITE_ADMIN_PASSWORD` used to exist here but were removed — the TMDB key is server-side only now (see Edge Functions below), and `VITE_ADMIN_PASSWORD` was dead, unused config that only ever risked shipping `"admin"` into the client bundle.

## 🧭 How everything is wired

### Frontend → Supabase

The browser talks to Supabase directly via `@supabase/supabase-js` (`src/integrations/supabase/client.ts`) using the anon key. **Row Level Security is the actual authorization boundary** — every table has an `is_admin()`-gated policy. Content tables (books, links, articles, etc.) are publicly readable by design (it's a portfolio); finance and TrueLayer tables are admin-only for both read and write. The full policy set lives in `supabase/migrations/20260904130000_baseline.sql` and the migrations after it.

> **Who is an administrator is a table, not an email.** `is_admin()` checks
> the caller's user id against `public.admin_users`, and once that account has
> a verified second factor (the `/auth` page enrols TOTP), also requires a
> session that presented a code:
>
> ```sql
> SELECT EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid())
> AND (
>   coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
>   OR NOT EXISTS (SELECT 1 FROM auth.mfa_factors
>                  WHERE user_id = auth.uid() AND status = 'verified')
> );
> ```
>
> A lost authenticator is recovered by deleting its row in `auth.mfa_factors`
> from the SQL editor; the account is then password-only until a new factor is
> enrolled on the `/auth` page.
>
> The edge functions ask the same function (`supabase/functions/_shared/require-admin.ts`),
> so there is one rule. `VITE_ADMIN_EMAIL` is only the address the `/auth`
> password box signs in as; it grants nothing. To add or remove an
> administrator, insert or delete an `admin_users` row in the SQL editor, which
> runs as `postgres`, the table owner -- no API session can write that table.

Table-level `GRANT`s are a second, independent layer. Supabase's defaults hand
`anon` full write privileges on every table in `public`; migration
`20260905160000` revokes those on the content, watchlist and travel tables and
grants back only `SELECT`. This matters because `TRUNCATE` is **not** filtered
by RLS — Postgres applies row-level security to `SELECT`/`INSERT`/`UPDATE`/
`DELETE` only. Finance migrations also revoke every `anon` grant from each
`finance_*` table, including the token and OAuth-state tables.

### Edge Functions (`supabase/functions/`)

Server-side Deno functions, deployed independently of the frontend — **pushing to `main` does NOT deploy these**, they need their own `supabase functions deploy <name>` (see Deployment below).

| Function | Purpose | Required secrets | Callable by |
|---|---|---|---|
| `tmdb-proxy` | Proxies TMDB API calls so the TMDB key never reaches the browser. Endpoint allow-listed (only the shapes the app actually uses) to stop it being used as a free generic proxy. Rate-limited to 60 requests a minute per IP in the `rate_limits` table; passes TMDB's status code through. | `TMDB_API_KEY`, `SITE_ORIGIN` | Public (needed for anonymous visitors browsing the Watchlist page), origin-restricted CORS |
| `truelayer-sync` | Finance page's bank connection: OAuth exchange, balance/transaction sync via TrueLayer, using the service role key to write `finance_*` tables directly (bypasses RLS, which is fine since the function itself checks the caller is the admin). OAuth state is generated server-side, hash-stored against the profile with a 10-minute expiry, exact-redirect allow-listed and consumed before token exchange; the browser keeps its own copy per state in localStorage, so a callback that returns in a fresh tab (a bank's app on a phone) still matches. A manual sync is refused (429) within 15 minutes of the last one; linking a bank clears that. | `TRUELAYER_CLIENT_ID`, `TRUELAYER_CLIENT_SECRET`, `SITE_ORIGIN` (+ auto-injected `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY`/`SUPABASE_ANON_KEY`) | Admin session (`is_admin()`) or the service role for the scheduled sync |
| `watchlist-cron-sync` | The watchlist sync (see below). Refreshes status, episodes, seasons, streaming platform from TMDB for every watchlist item, or for one title when the body names `{ category, id }`, and asks OMDb for IMDb, Rotten Tomatoes and Metacritic scores in the nightly parts and one-title resyncs. A manual full sync is refused (429) within 10 minutes of the last; single-title resyncs are capped at 20 a minute. | `TMDB_API_KEY`, `SITE_ORIGIN`, `OMDB_API_KEY` (optional: without it no scores) (+ auto-injected Supabase vars) | Service role key (pg_cron) or an admin session (the Sync buttons) |
| `merchant-logo-cache` | Finance transaction logos. Resolves a merchant the directory in source already names, sending Brandfetch only its normalised slug, and caches the mark under a random name in a public bucket, so the browser never asks a logo host about the user's spending. | `BRANDFETCH_CLIENT_ID`, `SITE_ORIGIN` (+ auto-injected Supabase vars) | Admin session (`is_admin()`) |
| `trading212-sync` | Reads the owner's Trading 212 account for Investments: names, shares, cost and worth in pounds, and cash. Stores nothing; the page shows the change and saves it. Refused (429) within a minute of the last read. | `TRADING212_API_KEY`, `TRADING212_API_SECRET` (a view-only key), `SITE_ORIGIN` (+ auto-injected Supabase vars) | Admin session (`is_admin()`) |
| `travel-photo` | Travel journal photo upload. Accepts one JPEG up to 8 MB (checked by magic bytes), strips EXIF, GPS and other metadata, and stores it under a UUID name in the private `travel-photos` bucket, which browsers cannot write to directly. | `SITE_ORIGIN` (+ auto-injected Supabase vars) | Admin session (`is_admin()`), origin-restricted CORS |

`SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically into every edge function's environment by the platform — never set those manually. `SITE_ORIGIN` is the deployed site's https origin, with no path or trailing slash; it builds the CORS allow-list (and, for `truelayer-sync`, the OAuth redirect allow-list). When it is unset or not a valid origin the functions fail closed to localhost only, so the deployed site is refused, and an invalid value logs a warning. Everything else needs:

```sh
supabase secrets set TMDB_API_KEY=... TRUELAYER_CLIENT_ID=... TRUELAYER_CLIENT_SECRET=... BRANDFETCH_CLIENT_ID=... TRADING212_API_KEY=... TRADING212_API_SECRET=... SITE_ORIGIN=https://<your-site-origin>
supabase functions deploy tmdb-proxy
supabase functions deploy truelayer-sync
supabase functions deploy trading212-sync
supabase functions deploy watchlist-cron-sync
supabase functions deploy travel-photo
supabase functions deploy merchant-logo-cache
```

### One watchlist sync, server-side

`supabase/functions/watchlist-cron-sync/index.ts` is the only implementation. pg_cron calls it nightly; the Library page's **Sync now** and a detail card's resync call it with the admin's session through `watchlist-sync.ts`'s `syncWatchlist` / `syncSingleItem`. Opening News or Library never starts one.

The browser used to run its own copy through `tmdb-proxy`. At 60 requests a minute per IP against a library of well over a thousand titles, that copy failed most titles on every run, so it was removed. `getPlatform` in `src/features/watchlist/sync-logic.ts` is still mirrored in the function for the add flow; change both together.

### Spam protection on the edge functions

A disabled button stops a double click, not a second tab, a reload or a script, so every function that spends a third-party call enforces its own limit. All of them keep state in `rate_limits` (service-role only, no policies):

| Function | Limit | Mechanism |
|---|---|---|
| `tmdb-proxy` | 60 a minute per IP | `check_rate_limit` fixed window |
| `watchlist-cron-sync` full sync | one per 10 minutes | sliding cooldown, `_shared/cooldown.ts` |
| `watchlist-cron-sync` single title | 20 a minute | `check_rate_limit` fixed window |
| `truelayer-sync` `sync_transactions` | one per 15 minutes | sliding cooldown; cleared by `exchange_code` |
| `trading212-sync` | one a minute | sliding cooldown; cleared when the key is refused |
| `merchant-logo-cache` | two runs per 5 minutes | `check_rate_limit` fixed window |

The service-role callers (pg_cron) are exempt. A refused call answers 429 with `retry_after` in seconds, and the Sync buttons show when the next run is allowed.

### Scheduled sync (pg_cron)

The `cron.schedule` call at the end of `supabase/migrations/20260904130000_baseline.sql` runs `watchlist-cron-sync` daily at 06:00 UTC via `pg_cron`/`pg_net`; `20260908200000_truelayer_cron_sync.sql` runs `truelayer-sync` at 05:00 UTC. Each authenticates with the service role key fetched from **Supabase Vault** at run time — the key is never written into a migration file or git history.

To set this up on a fresh project (one-time, run directly in the Supabase SQL Editor — **never commit the second command to git**):

```sql
-- 1. Only if Vault doesn't already have this (modern Supabase projects usually do by default)
select vault.create_secret('<service role key from Project Settings > API>', 'service_role_key');
```

Then apply the migrations with `supabase db push --remote`.

To check it's actually running: query `sync_log` (`sync_type = 'auto'`) or `cron.job_run_details` in the SQL Editor after the scheduled time passes. Known caveat: the schedule is UTC, so it drifts an hour relative to UK local time across the BST/GMT boundary — not worth over-engineering for a "keep it roughly fresh" job.

### Applying SQL migrations

```bash
supabase db push --remote --dry-run   # preview
supabase db push --remote
```

CLI v3 or later. Without `--remote` it pushes to the local stack, not the hosted project.

Migration history is reconciled: everything lives in `supabase/migrations/`,
starting from a baseline that reproduces production, and hosted
matches it apart from comments inside three functions (compared 2026-12-21). There are no loose `.sql` files at the top of
`supabase/` any more, and nothing needs pasting into the SQL Editor. See
`supabase/README.md` for the directory layout and the declarative schema
files.

## 📦 Deployment

**Frontend** (GitHub Pages): pushing to `main` triggers `.github/workflows/deploy.yml` — installs, runs lint plus application and Edge Function typechecks, tests, builds, and deploys `dist/` to Pages. Required repo secrets: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_TMDB_IMAGE_BASE_URL`, `VITE_ADMIN_EMAIL`.

**Edge functions**: CI typechecks them, but deployment remains manual. Deploy `truelayer-sync` with the OAuth-state migration as one change (`supabase db push --remote` followed by `supabase functions deploy truelayer-sync`).

**Database changes**: not part of CI either. Run `supabase db push --remote` after adding a migration to `supabase/migrations/`.

## 🔡 Dot-matrix text system

The pixel/LED-style headings and labels ("DHYAN SHYAM", nav links, etc.) render as real text set in [Doto](https://fonts.google.com/specimen/Doto), a Google Font self-hosted from `@fontsource/doto` (imported in `src/theme/fonts.ts`, applied through `--font-matrix` in `src/index.css`) — `DotMatrixText` is just a `<span>` with that font applied, no per-character data or generation step involved. Doto is a variable font where the "dots" are literally circles that grow and fuse together as weight increases, so low weights (400-600, see `DotMatrixText.css`) read as distinct dots and heavy weights read as solid strokes — reach for weight, not font-size, if the dot-matrix look isn't obvious enough.

The flip-style footer clock uses the hand-authored dot-grid approach (`DotMatrixClock` → `DotMatrixGlyph`, backed by `src/data/dot-matrix.json`'s `charPatterns` for `0-9`/`:`), while shell and card icons render genuine Apple SF Symbols (`src/components/ui/sf-symbols.tsx` and `src/components/ui/icon.tsx`).

## 🧠 Codebase knowledge graph (graphify)

This repo has a graphify knowledge graph at `graphify-out/` (gitignored, local-only). If you're an AI agent working in this repo, see `GEMINI.md`/`CLAUDE.md` for the rules — in short: read `graphify-out/GRAPH_REPORT.md` before architecture questions, and run `graphify update .` after making code changes to keep it current.

## 🗄️ Database schema / recreating the backend from scratch

See [supabase/README.md](supabase/README.md) — the schema layout, how to make a
change, and a step-by-step build from an empty Supabase project.

## ⚖️ License

MIT
