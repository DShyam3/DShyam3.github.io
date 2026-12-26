# Dev Status state

Rewritten 2026-12-26. Plan: [PLAN.md](PLAN.md).

**Branch:** `claude/fix-dev-bugs`, head `54dc2df5`. Not merged, not deployed.

## Checks (reported green 2026-12-26, not re-run here)

- `npm run lint`, `npm run typecheck`, `npm run build`: green
- `npm test`: green, 4841+ tests
- `npm run check:layout -- /dev`: green

## Done in the tree, not live

- DEV-B1 and DEV-B2 are committed on the branch.
- DEV-B3 is committed on the branch, with migration `supabase/migrations/20261227010000_dev_api_status_more_services.sql`. **That migration is not applied to the live database,** so the live status cards still fail.

## Next

1. Apply the DEV-B3 migration to the live database (`supabase db push --remote`, `--dry-run` first). No site deploy needed.
2. Merge and publish with the other apps; the owner publishes them together.
3. DEV-F1, scheduled jobs.

## Unverified

- Nothing was checked signed in on the live `/dev` page.
- The 5,000-record cut-off note has not been seen rendered.
- The live status cards are not confirmed fixed until step 1 is done.
