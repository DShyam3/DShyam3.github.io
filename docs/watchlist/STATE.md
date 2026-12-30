# Watchlist state
Updated 2026-12-30 · `codex/loading-and-feature-audit` · API release `26b948fe` · [Plan](PLAN.md)

## Hosted API guards

The owner approved the backend release and push to main. Check the Pages run for the release revision.
Hosted migration `20261229193000` is applied with RLS enabled. `watchlist-cron-sync` v63 and `tmdb-proxy` v36 are active with JWT settings preserved.
**Keep Streaming paused.** No budget row or claims exist for Streaming. Verify the RapidAPI subscription, billing period and balance before enabling it with owner approval.
[API budgets](../dev/API_BUDGETS.md) allow 900 per billing month for Streaming and 900 per UTC day for OMDb. No manual sync ran. Provider readings, the next scheduled run and phone layout remain unverified.

## Local investigation
The prior Finance release included the corrected [WAT-F26 benchmark](../../performance/dev-loading-baseline.md#corrected-browser-comparison).
All 100 sessions fetched TV once, including return visits. With 80 ms added per database GET and six seconds
in Finance, the median Library switch took 75.5 ms with a successful calendar list and 145 ms with a refusal.
The retry experiment ran only in Chrome. The Finance queue change leaves TV loading unchanged.

The [read-only review](../site/STATE.md#release-and-next-decision) confirmed TV bypasses the Finance queue. Its worst recorded request predates retained
gateway data. Live calendar retries remain unproven. WAT-F26 stays open for direct signed-in verification.
The best load order varied with CPU. One signed-in Dev warmup on `5c15122b` completed both reads without a spike.
On prior Finance release `67575b43`, a fresh signed-in Dev warmup completed both reads successfully. No Finance visit or calendar test.

| Date | Scope | Result |
|---|---|---|
| 2026-12-30 | Local API budgets | Lint 0/0, both typechecks, build, 5,276 app tests, 258 Edge tests, SQL contract and concurrency checks passed. Graphify and Floorplan refreshed. |
| 2026-12-30 | Local Dev review | Mock Chrome passed five widths at both text sizes. Impeccable source scan found 0 issues and 3 advisories. Rendered Home had 4 findings. Ship-check scored 92/100, beta, 0 blockers. Semgrep skipped. |
| 2026-12-29 | WAT-F26 | 100 local Chrome sessions and 60 separate experimental sessions completed. 27 temporary simulations and 9 mock checks passed. |
| 2026-12-29 | Snapshot priority | Lint 0 errors and 0 warnings, both typechecks, build and 5,272 tests passed. Graphify and Floorplan refreshed. |

## Now
- WAT-B12 and WAT-F23 are checked locally in the release checkout based on upgraded `origin/main`.
  Signed-in verification remains pending. Check Films after switching from Series, then press
  Show more twice and verify that existing cards stay in order. No database changes.
- WAT-F3, the rewatch log, remains the first feature in the plan.
  WAT-F24 and WAT-F25 cover trend ranking and explanations.
- WAT-F1, WAT-F2 and WAT-F14 are live. Chromium at phone size covered marking the next episode,
  Undo, duplicate presses and the finished season confirmation. Offline and signed-in checks remain open.
- WAT-F20 and WAT-F22 are live with hosted migration `20261227170000_watchlist_joined_shows`.
  TMDB can mark a joined show ended before a new season appears. A manual status lasts until TMDB changes it.
- WAT-B1 through WAT-B11 are live. All three parts of the first nightly sync passed on 2026-12-27.

## Not checked
- The eleven fixes signed in on a phone: an edit made during a library refresh, marking a season still airing
  "watched so far", a date changed in the Diary, watch dates after Resync. A real failed episode-group call from
  TMDB.
- A real iPhone or Safari, for all of December's work: two lines of filters on a phone, the Diary and Stats beside
  the app rail, the heatmap tiles, shelves and filters that come back for a day.
- A keyboard on a phone-width window; a live sync; adding a title signed in.
- The add dialog's status live; Discover's Revert, batch skip and a second device; which streaming service leads
  on a phone.
- Parting a real joined show, signed in, and joining one that already has its own entry.
- The platform switches on a real phone.
- The longer list is in `PLAN.md`, *Not checked*.

## Known
- Under 640px the eye goes Filters, search, then the shelf and Add; a keyboard goes the other way (`order-*`).
  Favourites takes three lines at 320px, in the larger size, and with two or more languages.
- Discover's Series can reach twelve before later pages load.

Discover layout previously passed both display sizes at five widths. The six earlier SQL checks and seven simulated sync cases last passed on 2026-12-26. See [site checks](../site/STATE.md).
