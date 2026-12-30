# Site state

Updated 2026-12-30 · `codex/loading-and-feature-audit` · API release `26b948fe`.
[Site plan](PLAN.md) · [All apps](../README.md) · [Audit](../FEATURE_AUDIT.md) · [Roadmap](../ROADMAP.md)

## Hosted API guards

The owner approved the backend release and push to main. Check the Pages run for the release revision.
Hosted migration `20261229193000` is applied with RLS enabled. `watchlist-cron-sync` v63 and `tmdb-proxy` v36 are active with JWT settings preserved.
**Keep Streaming paused.** No budget row or claims exist for Streaming. Verify the RapidAPI subscription, billing period and balance before enabling it with owner approval.
[API budgets](../dev/API_BUDGETS.md) allow 900 per billing month for Streaming and 900 per UTC day for OMDb. No manual sync ran. Provider readings, the next scheduled run and phone layout remain unverified.

## Release and next decision

The [prior Pages release](https://github.com/DShyam3/DShyam3.github.io/actions/runs/52597108082) at `67575b43` included the Finance queue change and benchmark reports.
A fresh signed-in Dev session confirmed this version. Finance and TV returned HTTP 200. All preloads completed with no errors or table writes.
In this sample the ledger queued for less time, waited longer for headers and finished later overall. A live speedup remains unproven.
The earlier Finance spike remains unexplained. TV bypasses the Finance queue. WAT-F26 still needs a signed-in calendar test.
The ledger gets the next free Finance slot. The six-read limit, foreground promotion, TV and writes are unchanged.
The [local snapshot comparison](../../performance/finance-snapshot-plans.md) found mixed results at 8 MiB. The [local replay](../../performance/finance-constrained-replay.md) found CPU-sensitive loading order and no multi-second stall.
Confirm further work with the owner. FIN-F54 remains separate.

## Included in the prior release

[Dev](../dev/STATE.md) separates queue time from API time and shows concurrent reads and the latest table write.
The corrected [WAT-F26 benchmark](../../performance/dev-loading-baseline.md#corrected-browser-comparison) saw TV, Travel countries and Inventory items reach headers before navigation on all 20 successful calendar listings and none of the 20 refused listings after six seconds in Finance.
The browser-only experiment restored preloading during retry waits. A preload can still overlap the next retry.

Keep DEV-F6 and DEV-F8 together for health and server jobs. Recipes and the app-by-app phone review follow.

## Release context and open checks

- [Watchlist](../watchlist/STATE.md) WAT-B12 and WAT-F23 are in this revision. Signed-in checks remain unconfirmed. WAT-F24 and WAT-F25 cover ranking and reasons.
- At this revision, Recipes “Made it”, Inventory “Used today” and gone items, Finance week-ahead reminders, debt rate ends, Trading 212 fee handling and the message close fix are in the tree.
- At the prior Finance release all 190 hosted migration versions matched, including `20261227230000_recipe_cooks` and `20261227231000_inventory_uses_and_gone`.
- The 2026-12-27 handoff recorded hosted migrations through `20261227220000_books_rating`, hourly News refresh at minute 15, `links-metadata` v10 and `news-sync` v12. Five functions deployed on 2026-12-26 used pinned imports. Check their deployed source before replacing them.
- The prior release included shopping lists, recipe measures, phone menu changes and collection picture warmup. Watchlist posters and Travel photos were outside that picture test.

## Checks

| Date | Scope | Result |
|---|---|---|
| 2026-12-30 | Local API budgets | Lint 0/0, both typechecks, build, 5,276 app tests, 258 Edge tests, SQL contract and concurrency checks passed. Graphify and Floorplan refreshed. |
| 2026-12-30 | Local Dev review | Mock Chrome passed five widths at both text sizes. Impeccable source scan found 0 issues and 3 advisories. Rendered Home had 4 findings. Ship-check scored 92/100, beta, 0 blockers. Semgrep skipped. |
| 2026-12-29 | WAT-F26 | 100 local Chrome sessions and 60 separate experimental sessions completed. 27 temporary simulations and 9 mock checks passed. |
| 2026-12-29 | Snapshot priority | Lint 0 errors and 0 warnings, both typechecks, build and 5,272 tests passed. Graphify and Floorplan refreshed. |
| 2026-12-29 | Release checks | 248 Edge tests passed. Source scan found 0 issues and 3 advisories. Ship-check scored 93/100 with no blockers. Semgrep skipped. |
| 2026-12-28 | DEV-F9 | Lint 0 errors and 0 warnings, both typechecks, build and 5,271 tests passed. Impeccable found 0 source issues and 3 advisories. The same 3 rendered Home findings appeared on both builds. Mock Dev panel passed width checks in Chrome. Ship-check 93/100, beta only, 0 blockers, Semgrep skipped. |
| 2026-12-28 | Documentation audit | All 256 IDs across 18 plans accounted for exactly once at audit time. Local links, anchors, changed tables and `git diff --check` passed. 118 manifest and Discover tests passed. No full build or live checks. |

## Still unverified

- Real iPhone Safari keyboard, toolbar, drawers, shortcut, timer sound, screen wake, service worker and offline replay. Check iPad split view, larger text, 200% zoom and clipping beyond automated layout checks.
- Signed-in live saves, upload, shared link, RSS follow, recipe import, real HEIC, Dev jobs and cooldown, storage review and [backup on the phone](../dev/STATE.md). Restore and an empty database rebuild remain unverified.
- Owner runs of `truelayer-sync` and `watchlist-cron-sync` since the October probes. Finance “What if I spend”, Income filing and FIN-B5 with an authorised real Trading 212 export remain open.
- Service worker registration fails in some in-app browsers. Recovery from a failed page file was only tested locally.

## Known limits

- A stale Articles tab can replace a finish date. Unusual ingredient lines may scale incorrectly, units can stay singular and cup weights are approximate. HEIC type markers after the first 32 bytes may be refused.
- Hover can persist after touch, choice pills lack arrow-key handling and the selected highlight motion exceeds 300 ms. Earlier readiness notes also flagged large files and console lines in two sync functions.
