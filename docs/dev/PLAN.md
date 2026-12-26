# Dev Status plan

The owner's private view of the site's health: outside services, errors, saves and stored files.
What it does today is in [FEATURES.md](FEATURES.md), closed decisions in [HISTORY.md](HISTORY.md), and the
log export in [OBSERVABILITY.md](OBSERVABILITY.md). Priorities and sizes are explained in the [index](../README.md#how-to-read-a-plan).

App folder: `src/features/dev/`.

## Next, in order

1. **Apply the migration** `supabase/migrations/20261227100000_dev_jobs_and_storage.sql` to hosted (`supabase db push --remote`, after `--dry-run`), then publish from the main chat. DEV-F1, DEV-F2 and DEV-F4 are built and wait on it.
2. **Check the live page** once it is applied: the jobs list, a Run press and its cooldown, and Room left. Confirm the hosted grants let the function read the scheduler, `net` and storage (see `STATE.md`).
3. **Decide the known limit** below: whether it becomes a row.

## Bugs

None is open.

Known limit, not yet a row: the Watchlist Sync button can start a full sync while a part run started from Dev is still going.

## Features

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| DEV-F1 | P1 | M | Built, migration not applied. Every scheduled job: last run, how it went, how long, next run | read the scheduler's history through an owner-only function; the migration above |
| DEV-F2 | P2 | S | Built, migration not applied. Run a job now, with each job's cooldown | DEV-F1; the migration above |
| DEV-F4 | P3 | S | Built, migration not applied. Rows per app, storage used, room left on the free plan | the migration above |
| DEV-F6 | P2 | M | **Show less at once.** First: what is wrong, or one line saying all is well. A healthy service or job is folded into that line. Today each failing service is listed twice, and the logs, traffic and storage are always open | the owner agrees; built with this app's look. The rule is *Show what is needed now* in [DESIGN_SYSTEM.md](../../DESIGN_SYSTEM.md#direction) |
| DEV-F7 | P3 | S | A service's name in a job or a call opens that service, and the bank sync row opens Finance | the rule *What stands for something opens it* in [DESIGN_SYSTEM.md](../../DESIGN_SYSTEM.md#direction); `?service=` exists |

## Where it is going

- Watches every outside service the other apps use.
- **For taste:** Better Stack, Checkly, Grafana.

## Where it lives

`src/features/dev/`; calls are counted in `supabase/functions/_shared/api-usage.ts`. Tables:
`supabase/schemas/03_api_usage.sql`, and `supabase/schemas/92_dev.sql` (`dev_job_presses`, the record of each Run press
that keeps the cooldown). The migration above carries both.

## Not checked

- The status cards signed in on the live page since their migration was applied on 2026-12-26.
- The note at the 5,000-record cut-off has not been seen rendered.
- The scheduled jobs list, Run and Room left have not been run against the live database or seen signed in.
