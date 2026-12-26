# Dev state

Built. Features are on `claude/elegant-mccarthy-x2jil7`; the small tidy-ups are on
`claude/fix-dev-bugs`, ahead of it. Not live.

## Checks (2026-12-26, reported by the building session)

- `lint`, `typecheck`, `build`, `impeccable detect src/`: green; 4994 tests passing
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

- A departure-board look, with DEV-F6 (show less at once). The small tidy-ups are done.
