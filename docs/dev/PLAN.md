# Dev Status plan

The owner's private view of the site's health: outside services, errors, saves and stored files.
What it does today is in [FEATURES.md](FEATURES.md), closed decisions in [HISTORY.md](HISTORY.md), and the
log export in [OBSERVABILITY.md](OBSERVABILITY.md). Priorities and sizes are explained in the [index](../README.md#how-to-read-a-plan).

App folder: `src/features/dev/`.

## Next, in order

1. **DEV-B3**, apply its migration to the live database. Until then the live status cards all fail. No site deploy is needed.
2. **DEV-F1**, scheduled jobs. A sync that quietly stops is found by luck today.

## Bugs

Found by reading the code on 2026-12-25. DEV-B1 and DEV-B2 are fixed in the tree and not yet merged or deployed.

| ID | Pri | Size | What goes wrong | Where and how |
|---|---|---|---|---|
| DEV-B3 | P1 | S | Fixed in the tree, migration not applied. The database groups at most 12 services; there are 13 now and the live database takes 12, so the live status cards all fail | Migration `supabase/migrations/20261227010000_dev_api_status_more_services.sql` raises the bound to 20. Schema `supabase/schemas/03_api_usage.sql:113` |

## Features

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| DEV-F1 | P1 | M | Every scheduled job: last run, how it went, how long, next run | read the scheduler's history through an owner-only function |
| DEV-F2 | P2 | S | Run a job now | DEV-F1; keep each job's cooldown |
| DEV-F3 | P2 | S | Which version is live, when it was built, a link to the run | the commit id added at build |
| DEV-F4 | P3 | S | Rows per app, storage used, room left on the free plan | nothing |
| DEV-F5 | P2 | S | Include the public `photos` bucket in Review private files | with SIT-B2 |

## Where it is going

- Watches every outside service the other apps use.
- **For taste:** Better Stack, Checkly, Grafana.

## Where it lives

`src/features/dev/`; calls are counted in `supabase/functions/_shared/api-usage.ts`. Table:
`supabase/schemas/03_api_usage.sql`.
