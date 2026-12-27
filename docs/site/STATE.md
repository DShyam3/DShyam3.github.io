# Site state
Updated 2026-12-27. What is left is in [PLAN.md](PLAN.md); the index of every app is [docs/README.md](../README.md).

## Last closed: Dev, Beliefs, About, Inventory, Watchlist, Finance and record links, published 2026-12-26
- `main` at `ae1ae65` is live on GitHub Pages: prices private, a public switch on each belief, joined seasons, several platforms, the printed CV, Dev's jobs and storage, everything named in Finance opens, the ISA figure by hand, Books' shelf, and an address for every record.
- Hosted has the ten migrations `20261227100000` to `20261227190000`, each run with `execute_sql` and recorded at its file's version. Both advisors show only notices of the kinds already accepted.
- `watchlist-cron-sync` (version 62) is deployed from that commit. It starts, and refuses a caller with no sign-in.
- Asked signed out on the live database: a belief's date, earlier versions, Inventory's private details and the owner's functions are refused.
- The five functions deployed on 2026-12-26 are each one line importing the function from this repository at a fixed commit, so the dashboard shows only that line. `supabase functions deploy <name>` puts the full files back; do it at the next change.

## Live since 2026-12-27, `main` at `1cee1dc6`
- The footer clock shows London's time anywhere (SIT-B1), Links says when an address is already saved (LIN-F1), and Dev's long sections are folded. Articles fill from a pasted link (ART-F1): `links-metadata` was deployed again from that commit, and has not been tried on a real article. Warranties, "Did this happen?" and the season question are in their apps' states. Tried in Chromium at iPhone size, set to New York, on invented rows. Not on a real iPhone or signed in.

## Live since 2026-12-27, `main` at `4580e69`
- Articles: unread, reading, finished, starred (ART-F2). Recipes: servings and times (REC-F1). Inventory: the cost a month. Pressed in Chromium at iPhone size on invented rows.
- Drawers no longer pin the page on an iPhone (`noBodyStyles`): a drawer closed by a link inside it left the pin on. It had no visible effect. Swiped in Chromium as an iPhone: the page behind keeps still and keeps its place. Not felt on a real one.
- `20261227200000_articles_reading_recipe_times.sql` is on hosted, run with `execute_sql` and recorded at its own version; the 5 articles saved until then are finished, with no day. `links-metadata` is deployed from that commit. Not tried on a real recipe page.

## Live since 2026-12-27, `main` at `af67920c`
- News: save a headline to Articles (NEW-F1), follow a site by its RSS feed. Articles: save from any tab or app through `/articles?save=` (ART-F5). Recipes: cook mode (REC-F2). No database change.
- `links-metadata` (version 10) and `news-sync` (version 12) are deployed from that commit; both start and refuse a caller with no sign-in. The 10:15 refresh ran on the new code and all 14 sources succeeded. No site has been followed on the live page yet.
- Two reviews (Opus), all findings fixed; the last fixes not reviewed again. Left on purpose: a shared link fills the form without a press, and never saves by itself.
- Checks: lint 0/0, typecheck, 5,109 tests, build, Impeccable 0 issues (3 advisories), CI, `check:layout` on News, Articles and Recipes, 0 faults. Pressed in Chromium at iPhone size on invented rows. Not tried on a real iPhone: the shortcut, the timer's sound (iOS may mute it on silent), the screen staying awake.

## Built, not live: on the branch only
- News refreshes every hour (`20261227210000_news_sync_hourly.sql`, not on hosted). NEW-B9: a model over 150B that does not say how it is built shows no speed. TRA-B11: a CSV of three-letter codes with no Type asks what it is. To publish: the migration, then `main`. `news-sync` differs by a comment only.

## Still open, same as what closed
- Live since 2026-12-27: the phone menu fits the screen without scrolling, and its list no longer slides over its frame. Tried in Chromium at nine phone sizes, not on a real iPhone. It still scrolls on a small or sideways phone and at the larger size. Reviewed (Opus): 4 findings on this and the pictures, all fixed, the fixes not reviewed again.
- The menu fix (smooth scrolling on a phone, Dev listed for the owner) is not felt on a real iPhone yet. With the menu open on Travel, Chromium's main thread went from 101% busy to about 10%.
- The first nightly runs on the new code, 2026-12-27: bank, Watchlist, Links, News and logos all finished without an error.
- **The live pages were not opened from here** (the address is blocked in the container), and nothing was tried signed in.
- One bug left on a list: FIN-B5, which needs a real Trading 212 export from the owner.
- Live since 2026-12-27: the first pictures of every collection load in the background for the owner (`src/hooks/warm-pictures.ts`). On a real build, opened on Thoughts with 60 invented books, all covers were in within about 10 s and Books opened with every cover drawn. Not included: Watchlist posters, Travel photos. Covers load from our own copies as BOO-F13 makes them.

## Next
1. Suggested to the owner first: stage 1 of SIT-F15, one whole task in each app on every iPhone size. Then Recipes and Photos. Each with its look (SIT-F26) and shown less at once (SIT-F27).
2. The one-button backup is live and waits for one try on the owner's phone: see [Dev](../dev/STATE.md).

## Not checked (carried forward)
- Real devices: iPhone Safari's toolbar and keyboard, iPad split view, the larger size, 200% zoom. `check:layout` does not see clipped words or one figure printed over another.
- A signed-in upload and a saved link on the live site; a real HEIC. `file-signature.ts` reads 32 bytes and refuses a HEIC that names its type late.
- `truelayer-sync` and `watchlist-cron-sync` run by a signed-in owner since the October probes.
- Rebuilding an empty database from `supabase/schemas/`.
- "What if I spend" pressed live; Income filing on real payments.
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
| Articles, recipes, cost a month, `4580e69` | 2026-12-27 | Lint 0/0, typecheck, 5,078 tests, build, Impeccable 0 issues (3 advisories), CI; `check:layout` on Articles, Recipes, Inventory, Travel, Links and Watchlist, standard size, 0 faults. Review (Opus): 4 findings, 3 fixed and not reviewed again; left: an old tab's "Finished today" can replace a day set elsewhere |
| Seven small changes, `1cee1dc6` | 2026-12-27 | Lint 0/0, typecheck, 5,067 tests, build, Impeccable 0 issues (3 advisories), CI; `check:layout` on Dev, Links, Books, Inventory, Articles and Travel, standard size, 0 faults; each pressed in Chromium at iPhone size on invented rows. Two reviews (Opus): 9 findings, all fixed, not reviewed again |
| All thirteen apps joined, `e3ef08a` | 2026-12-26 | Lint 0 errors, 0 warnings; typecheck; 4,967 tests; build; Impeccable 0 issues (3 advisories); `check:layout` on 235 page views at each display size, 0 faults, run before one last small fix to deleting stored files; `typecheck:functions` in CI, green; reviewer (Opus) on the whole join, no blocker, that last fix not reviewed again |
| This publish, joined, `3aa3442` | 2026-12-26 | Lint 0/0, typecheck, 5,008 tests, build, Impeccable 0 issues (3 advisories); `check:layout` on 235 page views, 0 faults, and at the larger size, 0 faults, both before the last small fixes; ship-check 93, 0 blockers; `typecheck:functions` in CI. All six migrations run in the order above on a throwaway Postgres 16 with the live site's schema files, then the SQL tests for Dev, Beliefs, Inventory and Watchlist, passed. Two reviews (Opus) of the whole join: no blocker, 9 findings, 8 fixed, 1 comment-level point left; the fixes were not reviewed again. Not run: graphify, floorplan |
