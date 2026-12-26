# Dev state

DEV-F1 to F4 are on `main` and live since 2026-12-26, and `20261227100000_dev_jobs_and_storage` is on hosted.

## Checks (2026-12-26, reported by the building session)

- `lint`, `typecheck`, `build`, `impeccable detect src/`: green; 4994 tests passing
- `check:layout -- /dev`: green, phone and laptop
- `supabase/sql-tests/dev_jobs.sql`: passed on a throwaway database, with stand-ins for the scheduler's tables

## Next

1. On the live `/dev` page: jobs list, a Run press and its cooldown, Room left.

## Not checked

- The functions have not run on the live database, and nothing was checked signed in. The live
  database does let their owner read cron, net, storage and vault.
- Watchlist Sync can start a full sync during a part run from Dev (known limit).

## Suggestions awaiting the owner

- A departure-board look, with DEV-F6 (show less at once). The small tidy-ups are done.
