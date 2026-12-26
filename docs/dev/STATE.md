# Dev state

Built, on `claude/elegant-mccarthy-x2jil7`, joined with the other three new features. Not live.

## Checks (2026-12-26, reported by the building session)

- `lint`, `typecheck`, `build`, `impeccable detect src/`: green; 4975 tests passing
- `check:layout -- /dev`: green, phone and laptop
- `supabase/sql-tests/dev_jobs.sql`: local throwaway database only

## Built, not live

- DEV-F1, DEV-F2, DEV-F4: built, **migration not applied**
  (`supabase/migrations/20261227100000_dev_jobs_and_storage.sql`).
- DEV-F3: built, row removed from the plan.

## Next

1. Apply the migration to hosted (`--dry-run` first), then publish from the main chat.
2. On the live `/dev` page: jobs list, a Run press and its cooldown, Room left.

## Not checked

- The functions have not run on the live database, and nothing was checked signed in. The live
  database does let their owner read cron, net, storage and vault.
- Watchlist Sync can start a full sync during a part run from Dev (known limit).

## Suggestions awaiting the owner

- Drop the History dialog's "This tab", which the log panel already shows; move stored-files review into Room left; a departure-board look.
