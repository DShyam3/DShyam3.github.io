# Dev Status plan

The owner's private view of the site's health: outside services, errors, saves and stored files.
What it does today is in [FEATURES.md](FEATURES.md), closed decisions in [HISTORY.md](HISTORY.md), and the
log export in [OBSERVABILITY.md](OBSERVABILITY.md). Priorities and sizes are explained in the [index](../README.md#how-to-read-a-plan).

App folder: `src/features/dev/`.

## Next, in order

1. **DEV-F6** with **DEV-F8**, a short page on a phone that shows the background work as it happens.
2. **Check the live page** signed in: the jobs list, a Run press and its cooldown, and Room left.
3. **Decide the known limit** below: whether it becomes a row.

## Bugs

None is open.

Known limit, not yet a row: the Watchlist Sync button can start a full sync while a part run started from Dev is still going.

## Features

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| DEV-F6 | P1 | M | **Show less at once.** On a phone the page is one endless scroll. First: what is wrong, or one line saying all is well. The long sections are folded to one line each since 2026-12-27. Left: the headline speaks for the services only, so a failing job, a nearly full store and an old backup should count in it too | agreed by the owner, 2026-12-27; built with this app's look. The rule is *Show what is needed now* in [DESIGN_SYSTEM.md](../../DESIGN_SYSTEM.md#direction) |
| DEV-F8 | P2 | M | **Watch the background work as it happens.** What is running now and how far it has got ("Covers, 12 of 45"), then what it did, each line opening the app it belongs to. Asked for by the owner, 2026-12-27 | each job writes its progress to one shared table as it goes; the page listens only while it is open. Built with DEV-F6: one line when nothing runs |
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
