# Site state
Updated 2026-12-27. What is left is in [PLAN.md](PLAN.md); the index of every app is [docs/README.md](../README.md).

## Last closed: Dev, Beliefs, About, Inventory, Watchlist, Finance and record links, published 2026-12-26
- `main` at `ae1ae65` is live on GitHub Pages: prices private, a public switch on each belief, joined seasons, several platforms, the printed CV, Dev's jobs and storage, everything named in Finance opens, the ISA figure by hand, Books' shelf, and an address for every record.
- Hosted has the ten migrations `20261227100000` to `20261227190000`, each run with `execute_sql` and recorded at its file's version. Both advisors show only notices of the kinds already accepted.
- The five functions deployed on 2026-12-26 are each one line importing the function from this repository at a fixed commit, so the dashboard shows only that line. `supabase functions deploy <name>` puts the full files back; do it at the next change.

## Live since 2026-12-27, `main` at `4580e69`
- Articles: unread, reading, finished, starred (ART-F2). Recipes: servings and times (REC-F1). Inventory: the cost a month. Pressed in Chromium at iPhone size on invented rows.
- Drawers no longer pin the page on an iPhone (`noBodyStyles`): a drawer closed by a link inside it left the pin on. It had no visible effect. Swiped in Chromium as an iPhone: the page behind keeps still and keeps its place. Not felt on a real one.
- `20261227200000_articles_reading_recipe_times.sql` is on hosted, run with `execute_sql` and recorded at its own version; the 5 articles saved until then are finished, with no day. `links-metadata` is deployed from that commit. Not tried on a real recipe page.

## Live since 2026-12-27, `main` at `af67920c`
- News: save a headline to Articles (NEW-F1), follow a site by its RSS feed. Articles: save from any tab or app through `/articles?save=` (ART-F5). Recipes: cook mode (REC-F2). No database change.
- `links-metadata` (version 10) and `news-sync` (version 12) are deployed from that commit; both start and refuse a caller with no sign-in. The 10:15 refresh ran on the new code and all 14 sources succeeded. No site has been followed on the live page yet.
- Two reviews (Opus), all findings fixed; the last fixes not reviewed again. Left on purpose: a shared link fills the form without a press, and never saves by itself.
- Checks: lint 0/0, typecheck, 5,109 tests, build, Impeccable 0 issues (3 advisories), CI, `check:layout` on News, Articles and Recipes, 0 faults. Pressed in Chromium at iPhone size on invented rows. Not tried on a real iPhone: the shortcut, the timer's sound (iOS may mute it on silent), the screen staying awake.

## Live since 2026-12-27, `main` at `04c2c1ae`
- News refreshes every hour: `20261227210000_news_sync_hourly` is on hosted, run with `execute_sql` and recorded at its own version; `cron.job` shows `15 * * * *`. NEW-B9 and TRA-B11 are fixed. `news-sync` differs from the deployed one by a comment only. Review (Opus): 5 findings, all fixed, not reviewed again.

## Live since 2026-12-27, `main` at `08486fcc`
- Recipes: change the servings (REC-F3). Books: stars and a takeaway (BOO-F3). Inventory: search every category (INV-F8). Finance: the emergency fund in months (FIN-F26).
- `20261227220000_books_rating` is on hosted, run with `execute_sql` and recorded at its own version. Signed out, Books reads with the new columns and a change is refused.
- Checks: lint 0/0, typecheck, 5,212 tests, build, Impeccable 0 issues (3 advisories), CI, `check:layout` on the four pages, 0 faults. Pressed in Chromium at iPhone size on invented rows. Review (Opus): 12 findings, all fixed, not reviewed again. Not on a real iPhone or signed in.
- Known: words are not made plural ("2 cup"), and an unusual ingredient line can still scale wrongly.

## Live since 2026-12-27, `main` at `9c93507a`
- Recipes: "Copy shopping list", `main` at `6bba75ec`. 5,228 tests, build, CI, `check:layout` on Recipes, 0 faults; pressed in Chromium at iPhone size.
- Recipes: "Compare measures", cups, ml and grams side by side. No database change. 5,227 tests, build, CI, `check:layout` on Recipes, 0 faults; pressed in Chromium at iPhone size on an invented recipe. Not reviewed separately, not on a real iPhone. Cup weights are the middle of published charts, read through search because the charts' sites are blocked here.

## Live since 2026-12-27, `main` at `139ed2fb`
- Recipes "Made it" (REC-F4). Inventory "Used today" (INV-F3) and gone things (INV-F4). Finance: dates a week ahead in Needs you (FIN-F3), a debt's rate end, Trading 212 costs in pence and dollars (FIN-F4). Messages: the close button is clear of the words and works over an open panel (SIT-B2).
- `20261227230000_recipe_cooks` and `20261227231000_inventory_uses_and_gone` are on hosted, run with `execute_sql` and recorded at their own versions. Signed out, Inventory reads with the new columns, and cooks and uses are refused.
- Checks: lint 0/0, typecheck, 5,263 tests, build, Impeccable 0 issues (3 advisories), CI, `check:layout` on Recipes, Inventory, Debts and Today, 0 faults; both migrations tried on a throwaway Postgres 16, and they agree with the schema files. Pressed in Chromium at iPhone size on invented rows. Review (Opus): 10 findings, all fixed, not reviewed again. Not on a real iPhone or signed in.

## Still open, same as what closed
- Live since 2026-12-27: the phone menu fits the screen without scrolling, and its list no longer slides over its frame. Tried in Chromium at nine phone sizes, not on a real iPhone. It still scrolls on a small or sideways phone and at the larger size. Reviewed (Opus): 4 findings on this and the pictures, all fixed, the fixes not reviewed again.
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
- `ship-check` 93 of 100 on 2026-12-25, no blockers: files over 300 lines, console lines in two sync functions. `npm audit`: 4 moderate, one build-time cause in Tailwind 3.4, no fix published.
- Review points left alone: hover looks stay after a tap, arrow keys do nothing in the choice pills, the highlight's spring is slower than 300ms (the owner's preset).
- Service worker fails to register in in-app browsers. The second try for a failed page file is tested, not seen live.
- Over 1,000 lines on purpose: `FinanceDataContext.tsx`, `DotMatrixGlobe.tsx` (one drawing routine), `holiday-planner.ts` (one search).

## Checks
| Check | Date | Result |
|---|---|---|
| Articles, recipes, cost a month, `4580e69` | 2026-12-27 | Lint 0/0, typecheck, 5,078 tests, build, Impeccable 0 issues (3 advisories), CI; `check:layout` on Articles, Recipes, Inventory, Travel, Links and Watchlist, standard size, 0 faults. Review (Opus): 4 findings, 3 fixed and not reviewed again; left: an old tab's "Finished today" can replace a day set elsewhere |
| Seven small changes, `1cee1dc6` | 2026-12-27 | Lint 0/0, typecheck, 5,067 tests, build, Impeccable 0 issues (3 advisories), CI; `check:layout` on Dev, Links, Books, Inventory, Articles and Travel, standard size, 0 faults; each pressed in Chromium at iPhone size on invented rows. Two reviews (Opus): 9 findings, all fixed, not reviewed again |
