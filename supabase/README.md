# Supabase directory

Project ref: `yvtiybyuifkiwyrnjebe` (Personal_Website, eu-west-2, Postgres 17).

## Layout

```
supabase/
  schemas/        Declarative schema, one file per collection. The readable
                  source of truth: to know what a table looks like, open its
                  file.
  seed.sql        Local test fixture: an administrator account to sign in as.
                  Runs on `supabase db reset`; refuses to run against a
                  database that already holds any account.
  migrations/     Versioned migrations. Currently one baseline; new changes are
                  generated from schemas/ and land here.
  functions/      Deno edge functions, deployed separately from the frontend.
  config.toml     Project link config. Committed -- holds only project_id.
```

The repo can rebuild this database from empty. Compared on 2026-12-21, a rebuilt
stack matched production in every table, check, index, policy, grant and
trigger; three functions differ only in their comments.

## Schema files

| File | Contents |
|---|---|
| `00_admin_users.sql` | `admin_users` — who is an administrator. Sorts ahead of `00_extensions.sql` because `01_functions.sql` reads it |
| `00_extensions.sql` | extensions, `content_type` enum |
| `01_functions.sql` | `is_admin()`, the two watchlist trigger functions |
| `10_books` … `18_site_content` | one file per content collection |
| `20_watchlist.sql` | movies, shows, seasons, episodes, schedule, favourites, sync_log, dismissed suggestions, ratings (`watchlist_ratings`, public read, admin write), viewing orders (`viewing_orders`, `viewing_order_entries`), triggers, and the three RPCs `set_watched`, `import_watch_history` (ratings go to `watchlist_ratings`), `reorder_viewing_order` |
| `30_travel.sql` | visited countries + cities |
| `40_finance.sql` | the 37 `finance_*` tables |
| `90_privileges.sql` | schema-level grants and default privileges only |
| `91_realtime.sql` | the `supabase_realtime` publication |

Each collection file is self-contained: table, constraints, indexes, RLS
policies, grants, and any revokes.

Grouping follows the frontend collections, except where tables form one graph
joined by foreign keys (watchlist, travel, finance), which stay together. Files
run in lexicographic order, so numeric prefixes handle dependency order --
`is_admin()` must exist before any policy that references it.

Storage bucket policies and the pg_cron schedule are **not** in `schemas/`.
They live outside the `public` schema, are not covered by the schema diff, and
are maintained by hand in `migrations/`.

## From an empty project

Everything below is what `migrations/` cannot recreate on its own. Work down
the list; the database itself is one command.

### 1. Create the project and link it

```bash
npx supabase link <your-ref>
```

`config.toml` holds the project ref for the current project. Change it if you
are pointing at a new one.

### 2. Build the database

```bash
npx supabase db push --remote
```

These commands need CLI v3 or later, where `db push` without `--remote` goes to
the local stack. This replays `migrations/` from empty and produces the schema,
RLS policies, grants, triggers and the storage bucket policies. No Docker needed:
only the local stack and drafting a migration want it.

### 3. Create the storage buckets

Not covered by `migrations/`, because buckets live outside the `public` schema.
Two, both **public read**:

| Bucket | Holds | Written by |
|---|---|---|
| `photos` | Every uploaded image: photos, book covers, inventory shots, recipe images | `src/lib/storage.ts` -> `uploadPhoto` |
| `documents` | `cv.pdf`, served from the About page | `src/lib/storage.ts` -> `uploadDocument` |

Public read is deliberate: the site serves these URLs directly to anonymous
visitors. Writes are admin-only, enforced by the storage policies in the
baseline migration -- create the buckets before pushing, or re-run the policy
statements afterwards.

### 4. Create the admin account

`is_admin()` checks the caller's user id against `public.admin_users` (see
`00_admin_users.sql`), and every policy and admin-only edge function asks it.
So:

1. Create the account in Supabase Auth (Authentication -> Users -> Add user).
2. In the SQL editor, which runs as `postgres`, the table owner, add it:
   `INSERT INTO public.admin_users (user_id, email) SELECT id, email FROM auth.users WHERE email = '<address>';`
   No API session can write `admin_users`, an administrator's included.
3. Set `VITE_ADMIN_EMAIL` to the same address. It is only the account the
   `/auth` password box signs in as; it grants nothing.

Public signup should be off. A second account would be harmless today, since
`is_admin()` gates every write, but there is no reason to allow one.

### 5. Add the vault secret for the cron job

The `watchlist-daily-sync` cron job reads a vault secret named
`service_role_key`. Without it the job runs, calls the function, and the
function rejects the call -- a failure that looks like a working schedule.

Project Settings -> Vault -> new secret named `service_role_key`, value is the
project's service role key.

### 6. Deploy the edge functions

Pushing to `main` does not deploy these. See **Edge functions** below. Each
needs its own secrets set in the dashboard (`TMDB_API_KEY` for the proxy, the
TrueLayer credentials for the bank sync).

### 7. Set the frontend environment

`.env` locally, repository secrets for the GitHub Actions build:

| Variable | Purpose |
|---|---|
| `VITE_SUPABASE_URL` | Project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | The anon key |
| `VITE_ADMIN_EMAIL` | Which account the `/auth` password box signs in as |
| `VITE_TMDB_IMAGE_BASE_URL` | `https://image.tmdb.org/t/p/w500` |

**Everything with a `VITE_` prefix is compiled into the bundle and readable by
anyone.** That is fine for all four above: the URL and anon key are public by
design, and are safe only because RLS is correct. Nothing else may carry that
prefix. The TMDB API key belongs to the `tmdb-proxy` edge function, and the
service role key to the vault -- neither goes in `.env`.

## Making a change

```bash
# 1. edit the relevant file in supabase/schemas/
# 2. write the migration by hand, or generate a draft -- ALWAYS pass --schema public
npx supabase db schema declarative sync --schema public --no-apply -f describe_the_change
# 3. READ the generated SQL and delete what you did not change. See the warnings below.
# 4. preview, then apply to the hosted project
npx supabase db push --remote --dry-run
npx supabase db push --remote
```

The draft needs a running Docker daemon. It starts a throwaway Postgres, replays
`migrations/` into it, and compares that against your `schemas/` files. Your data
never touches it. CLI v3 took this job away from `db diff`, which now compares
`migrations/` with a live database and ignores `schemas/`.

A draft should hold only your change. Anything else in it means `schemas/` and
`migrations/` disagree, and either can be the wrong one. Where a migration lost
logic the schema file still holds, ship it in a new migration (as
`20261221205705` did); otherwise fix the schema file. Never just delete the line.

### Always pass `--schema public`

Without it, the diff also covers `storage`. Nothing in `schemas/` describes
storage, so the differ concludes the storage policies should not exist and
generates a `drop policy` for every one of them. That would break public image
and CV serving *and* remove the admin-only write protection.

This actually happened while dropping the `creators` table. The generated
migration was discarded, not pushed.

### Read every generated migration

The same discarded migration also contained:

```sql
grant select on table "public"."finance_truelayer_connection" to "anon";
```

…and the same for every other finance table. The cause: `pg_dump` emits `GRANT`
but never `REVOKE`, so the schema files did not record privileges this database
had deliberately taken away, and the differ "helpfully" tried to restore them.
Those revokes are now stated explicitly: each table's `anon` `REVOKE` sits
beside its grants (`40_finance.sql`, `30_travel.sql`, `20_watchlist.sql`,
`10_`–`19_`); `20_watchlist.sql` keeps `sync_log` and the sequences further down.

The lesson generalises: **the differ proposes, you dispose.** Two known limits
that matter for this schema in particular:

- RLS policy renames and DML are not tracked, and this schema is mostly RLS.
- Revoked privileges never appear on their own; state them by hand.

### File ordering matters

Schema files run in filename order, so anything that depends on a table must
sort after it:

- `01_functions.sql` holds functions only. The two watchlist **triggers** live
  in `20_watchlist.sql`, because `CREATE TRIGGER` needs its table to exist.
- Per-table `GRANT`s live in each collection file, not in a shared privileges
  file -- so deleting a collection removes everything about it at once, and
  grants can never run before their table.
- `90_privileges.sql` keeps only schema-level grants and default privileges.

### Migration timestamps

The baseline is stamped `20260904130000`. Generated migrations are named with
the current wall-clock time, so anything generated before 13:00 on 2026-09-04
sorted *before* the baseline and `db push` refused it. If that happens, rename
the file to a later timestamp rather than passing `--include-all`.

## History

The migration history was squashed to a single baseline on 2026-09-04
(`20260904130000_baseline.sql`).

Before that, the repo could not rebuild the database. Changes had been applied
through the dashboard without matching files, so replaying `migrations/` from
empty failed on `function public.is_admin() does not exist`. Timestamps in the
repo did not match the applied history, one applied migration had no file at
all, and several files had been applied without ever being recorded.

The baseline was dumped from production, verified with `db diff` (no schema
changes), and the twenty superseded versions were marked reverted so the local
and remote histories agree. Every superseded migration remains in git history;
their combined end state is what the baseline contains.

## Edge functions

Pushing to `main` does **not** deploy these. Each needs its own deploy:

```bash
npx supabase functions deploy <name>
```

| Function | Purpose | Auth |
|---|---|---|
| `tmdb-proxy` | Keeps the TMDB key server-side | Public, restricted to an endpoint allowlist |
| `truelayer-sync` | Open-banking pull for Finance | Verifies JWT + `is_admin()`, or service role |
| `trading212-sync` | Reads the owner's Trading 212 account for Investments; stores nothing | Verifies JWT + `is_admin()` |
| `merchant-logo-cache` | Caches merchant logos into the `merchant-logos` bucket | Verifies JWT + `is_admin()`, or service role |
| `watchlist-cron-sync` | The watchlist sync, nightly and from the Sync buttons | Verifies JWT + `is_admin()`, or service role |

All read a shared `SITE_ORIGIN` secret for their CORS allowlist (and
`truelayer-sync` also for its OAuth redirect allowlist) -- see
`_shared/site-origins.ts`. Set it once, before the first deploy of any of
them:

| Secret | Purpose | Used by |
|---|---|---|
| `SITE_ORIGIN` | The deployed site's own origin, e.g. `https://dshyam3.github.io` | `tmdb-proxy`, `truelayer-sync`, `trading212-sync`, `merchant-logo-cache`, `watchlist-cron-sync` |

```bash
npx supabase secrets set SITE_ORIGIN=https://dshyam3.github.io
```

Left unset, `corsAllowOrigin` fails closed: every production browser's request
is refused, and only the local dev origins still work.

Four functions fetch from fixed hosts outside our own infrastructure, never
from a URL a caller supplies: `tmdb-proxy` and `watchlist-cron-sync` call
`api.themoviedb.org`, `trading212-sync` calls `live.trading212.com`, `watchlist-cron-sync` also calls `www.omdbapi.com` for
IMDb, Rotten Tomatoes and Metacritic scores, and `merchant-logo-cache` talks to
`cdn.brandfetch.io` and, for a brand with no icon there, `itunes.apple.com`,
`is*-ssl.mzstatic.com` and `t3.gstatic.com`; those three need no key. See the
SSRF note in `SECURITY.md`.

`watchlist-cron-sync` reads an OMDb key (free at omdbapi.com, 1,000 requests a
day; the sync asks for at most 300 titles per nightly part). Left unset, the
sync skips the score pass and everything else runs:

```bash
npx supabase secrets set OMDB_API_KEY=<key>
```

`merchant-logo-cache` needs one secret:

```bash
npx supabase secrets set BRANDFETCH_CLIENT_ID=<client id>
```

Brandfetch issues both an API key and a client ID; this wants the **client
ID**, which is what Logo Link authenticates with. The
API key is for their Brand API and is not used here.

It is called after a sync pressed in the app, and by the cron job
`merchant-logo-nightly` at 05:20, after the bank sync. Only merchants named in
`src/lib/finance/merchant-directory.ts` are looked up, each by the domain the
function states for it. At most 60 per run, since Brandfetch allows 200 requests per 5 minutes per IP;
a run that hits the cap reports a `remaining` count and finishes on the next
call. Every run also deletes cached logos whose slug the directory no longer
names, reported as `purged`. `{"refresh": true}` re-tries merchants previously
recorded as having no findable logo; do not put that on a schedule, since it
re-walks every miss. Left alone, a miss is asked about again after 30 days.

The cron job `watchlist-daily-sync` calls `watchlist-cron-sync` at 06:00 daily.
It reads a vault secret named `service_role_key`, which must exist on any fresh
project or the job will run but the function will reject the call.


## Running a local stack

The finance page is behind the administrator gate, so it cannot be smoke-tested
against production without handing over the real password. A local stack solves
that: it has its own account, and the synthetic `Demo` profile that migration
`20260907090000_demo_profile.sql` creates gives it something to render.

```bash
supabase start          # first run pulls images, runs the migrations, then seed.sql
supabase db reset       # later, to wipe the data and rebuild
npm run dev:test        # vite against localhost:54321
```

The stack copies the hosted project's exact versions (Postgres, API, sign-in,
storage) from `supabase/.temp`, which only `supabase link` refreshes. After a
hosted upgrade, link again and rebuild, or the old version comes back whatever
`major_version` in `config.toml` says:

```bash
supabase link yvtiybyuifkiwyrnjebe
supabase stop --no-backup   # deletes the local data
supabase start
```

`npm run dev:test` generates `.env.localstack.local` from `supabase status`, so
the publishable key is never committed or guessed. The committed
`.env.localstack` holds only the loopback URL and the account address.

Sign in at `/auth` with the password in `seed.sql`
(`local-test-only-password`). Administrator rights come from the `admin_users`
row the seed inserts, not from the address — see `00_admin_users.sql`.

The seed refuses to run if `auth.users` holds any account, which is what keeps a
file that creates an administrator from ever being applied to something real.
