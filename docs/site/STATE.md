# Site state
Updated 2026-12-26. What is left is in [PLAN.md](PLAN.md); the index of every app is [docs/README.md](../README.md).

## Last closed: Dev, Beliefs, About, Inventory, Watchlist, Finance and record links, published 2026-12-26
- `main` at `3aa3442` is live on GitHub Pages: prices private, a public switch on each belief, joined seasons, several platforms, the printed CV, Dev's jobs and storage, everything named in Finance opens, and an address for every record.
- Hosted has `20261227100000`, `20261227110000`, `20261227111000`, `20261227130000` and `20261227170000`, each run with `execute_sql` and recorded at its file's version. `20261227131000` (removes the old public prices) is **not applied yet**. Both advisors show only notices of the kinds already accepted.
- `watchlist-cron-sync` (version 62) is deployed from that commit. It starts, and refuses a caller with no sign-in.
- Asked signed out on the live database: a belief's date, earlier versions, Inventory's private details and the owner's functions are refused.
- The five functions deployed on 2026-12-26 are each one line importing the function from this repository at a fixed commit, so the dashboard shows only that line. `supabase functions deploy <name>` puts the full files back; do it at the next change.

## Still open, same as what closed
- **Not seen running yet:** the bank sync, the Watchlist sync and `links-check` on the new code. First runs: 04:40 to 06:20 UTC on 2026-12-27.
- **The live pages were not opened from here** (the address is blocked in the container), and nothing was tried signed in.
- The owner joins Jury Duty: open it, "+ Season", "Jury Duty Presents: Company Retreat" (TMDB 312697).
- A bug left on a list: FIN-B5, FIN-B9, NEW-B9, TRA-B11. None loses data.

## Next
1. Read the results of the first nightly runs.
2. Books, when the owner says so, then Recipes and Photos. Each with its look (SIT-F26) and shown less at once (SIT-F27).
3. SIT-F1.

## Not checked (carried forward)
- Real devices: iPhone Safari's toolbar and keyboard, iPad split view, the larger size, 200% zoom. `check:layout` does not see clipped words or one figure printed over another.
- A signed-in upload and a saved link on the live site; a real HEIC. `file-signature.ts` reads 32 bytes and refuses a HEIC that names its type late.
- `truelayer-sync` and `watchlist-cron-sync` run by a signed-in owner since the October probes.
- Rebuilding an empty database from `supabase/schemas/`.
- "What if I spend" pressed live; Income filing on real payments.
- The nightly logo job (05:20 UTC) had not been seen to run on 2026-12-25.
- Service worker on iOS Safari and replaying offline edits: untested.

## Still open, carried forward
- At 1440px the page's side gutter measures about 20px because it scales with the window. On Home at 1440x1000 the fact cards need a small scroll. Both left alone.
- `ship-check` 93 of 100 on 2026-12-25, no blockers: files over 300 lines, console lines in two sync functions. `npm audit`: 4 moderate, one build-time cause in Tailwind 3.4, no fix published.
- Review points left alone: hover looks stay after a tap, arrow keys do nothing in the choice pills, the highlight's spring is slower than 300ms (the owner's preset).
- Older worktrees still say `major_version = 15` for the local database.
- A 3 s wait can still be hit on two loads within 20 s. The 2026-12-17 News table write is unexplained.
- Service worker fails to register in in-app browsers. The second try for a failed page file is tested, not seen live.
- Over 1,000 lines on purpose: `FinanceDataContext.tsx`, `DotMatrixGlobe.tsx` (one drawing routine), `holiday-planner.ts` (one search).

## Checks
| Check | Date | Result |
|---|---|---|
| All thirteen apps joined, `e3ef08a` | 2026-12-26 | Lint 0 errors, 0 warnings; typecheck; 4,967 tests; build; Impeccable 0 issues (3 advisories); `check:layout` on 235 page views at each display size, 0 faults, run before one last small fix to deleting stored files; `typecheck:functions` in CI, green; reviewer (Opus) on the whole join, no blocker, that last fix not reviewed again |
| This publish, joined, `3aa3442` | 2026-12-26 | Lint 0/0, typecheck, 5,008 tests, build, Impeccable 0 issues (3 advisories); `check:layout` on 235 page views, 0 faults, and at the larger size, 0 faults, both before the last small fixes; ship-check 93, 0 blockers; `typecheck:functions` in CI. All six migrations run in the order above on a throwaway Postgres 16 with the live site's schema files, then the SQL tests for Dev, Beliefs, Inventory and Watchlist, passed. Two reviews (Opus) of the whole join: no blocker, 9 findings, 8 fixed, 1 comment-level point left; the fixes were not reviewed again. Not run: graphify, floorplan |
