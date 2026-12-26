# Dev Status plan

The owner's private view of the site's health: outside services, errors, saves and stored files.
What it does today is in [FEATURES.md](FEATURES.md), closed decisions in [HISTORY.md](HISTORY.md), and the
log export in [OBSERVABILITY.md](OBSERVABILITY.md). Priorities and sizes are explained in the [index](../README.md#how-to-read-a-plan).

App folder: `src/features/dev/`.

## Next, in order

1. **DEV-B3**, apply its migration to the live database. Until then the live status cards all fail. No site deploy is needed.
2. **DEV-F1**, scheduled jobs. A sync that quietly stops is found by luck today.

## Bugs

None is open.

## Features

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| DEV-F1 | P1 | M | Every scheduled job: last run, how it went, how long, next run | read the scheduler's history through an owner-only function |
| DEV-F2 | P2 | S | Run a job now | DEV-F1; keep each job's cooldown |
| DEV-F3 | P2 | S | Which version is live, when it was built, a link to the run | the commit id added at build |
| DEV-F4 | P3 | S | Rows per app, storage used, room left on the free plan | nothing |

## Where it is going

- Watches every outside service the other apps use.
- **For taste:** Better Stack, Checkly, Grafana.

## Where it lives

`src/features/dev/`; calls are counted in `supabase/functions/_shared/api-usage.ts`. Table:
`supabase/schemas/03_api_usage.sql`.

## Not checked

- The status cards signed in on the live page since their migration was applied on 2026-12-26.
- The note at the 5,000-record cut-off has not been seen rendered.
