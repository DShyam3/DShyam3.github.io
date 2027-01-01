# Dev Status plan

The owner's private view of the site's health: outside services, errors, saves and stored files.
What it does today is in [FEATURES.md](FEATURES.md), closed decisions in [HISTORY.md](HISTORY.md), and the
log export in [OBSERVABILITY.md](OBSERVABILITY.md). Priorities and sizes are explained in the [index](../README.md#how-to-read-a-plan).

App folder: `src/features/dev/`.

## Next, in order

1. Check the signed-in page on a phone. Verify Backfills, Scheduled jobs, a Run press and its cooldown, and Room left.
2. Compare estimates with actual first passes once enough daily readings exist.
3. **DEV-F7**, links to each service and Finance.

## Bugs

None is open.

## Features

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| DEV-F7 | P3 | S | A service's name in a job or a call opens that service, and the bank sync row opens Finance | the rule *What stands for something opens it* in [DESIGN_SYSTEM.md](../../DESIGN_SYSTEM.md#direction); `?service=` exists |

## Where it is going

- Watches every outside service the other apps use.
- **For taste:** Better Stack, Checkly, Grafana.

## Where it lives

`src/features/dev/`; calls are counted in `supabase/functions/_shared/api-usage.ts`. Tables:
`supabase/schemas/03_api_usage.sql`, and `supabase/schemas/92_dev.sql` (`dev_job_presses`, the record of each Run press
that keeps the cooldown) and `supabase/schemas/93_backfill.sql` for job claims and daily coverage.

## Not checked

- The status cards signed in on the live page since their migration was applied on 2026-12-26.
- The note at the 5,000-record cut-off has not been seen rendered.
- The scheduled jobs list, Run and Room left have not been run against the live database or seen signed in.
