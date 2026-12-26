# Site state
Updated 2026-12-26. What is left is in [PLAN.md](PLAN.md); the index of every app is [docs/README.md](../README.md).

## Last closed: every app's bug fixes, published together on 2026-12-26
- `main` at `e3ef08a` is live on GitHub Pages: the bug fixes for all thirteen apps, and every app in its own folder.
- Hosted has all eight migrations, `20261226160000` to `20261227010000`, each run with `execute_sql` and recorded at its file's version. Both advisors show only the notices already accepted.
- Deployed: `truelayer-sync`, `news-sync`, `watchlist-cron-sync`, `links-check`, `links-metadata`. All five start and refuse a caller with no sign-in. `news-sync` was run once and worked.
- Those five were deployed without the CLI, as one line importing the function from this repository at `e3ef08a`. The dashboard shows only that line. `supabase functions deploy <name>` puts the full files back; do it at the next change.
- Public pictures and the CV still open, and none of the new private tables can be read signed out.

## Still open, same as what closed
- **Not seen running yet:** the bank sync, the Watchlist sync and `links-check` on the new code. First runs: 04:40 to 06:20 UTC on 2026-12-27.
- **The live pages were not opened from here** (the address is blocked in the container): the new page files, including `/watchlist` and `/thoughts`, which are both a file and a folder.
- Not run on the joined code: ship-check, graphify, floorplan.
- A bug left on a list: FIN-B5, FIN-B9, NEW-B9, TRA-B11. None loses data.

## Built, not live: `claude/elegant-mccarthy-x2jil7`
Dev, Beliefs, About, Inventory (private prices, new look), Watchlist (joined seasons, several platforms), Finance (everything named opens) and an address for every record. Joined on 2026-12-26, waiting for the owner's yes. In this order:
1. Apply `20261227100000`, `20261227110000`, `20261227111000`, `20261227130000` and `20261227170000`. Then both advisors.
2. Deploy `watchlist-cron-sync` from the commit to be published. It needs `20261227170000`.
3. Look for a role on hosted with a saved description the owner has not seen: publishing shows it.
4. Push `main`, and wait for the site to be live.
5. Reload open tabs, wait ten minutes, apply `20261227131000`. Then both advisors.
6. Signed out: `worded_at` on `beliefs`, any read of `belief_revisions` and Inventory's private details are refused, and no belief is public until the owner makes one so.
7. The owner joins Jury Duty: open it, "+ Season", "Jury Duty Presents: Company Retreat" (TMDB 312697).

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
| Everything above, joined | 2026-12-26 | Lint 0/0, typecheck, 5,008 tests, build, Impeccable 0 issues (3 advisories); `check:layout` on 235 page views, 0 faults, and at the larger size, 0 faults, both before the last small fixes; ship-check 93, 0 blockers; `typecheck:functions` in CI. All six migrations run in the order above on a throwaway Postgres 16 with the live site's schema files, then the SQL tests for Dev, Beliefs, Inventory and Watchlist, passed. Two reviews (Opus) of the whole join: no blocker, 9 findings, 8 fixed, 1 comment-level point left; the fixes were not reviewed again. Not run: graphify, floorplan |
