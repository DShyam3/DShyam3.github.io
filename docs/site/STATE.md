# Site state

Updated 2027-01-01 · `claude/elegant-mccarthy-x2jil7` at `f94cca34` · [Site plan](PLAN.md) · [All apps](../README.md) · [Audit](../FEATURE_AUDIT.md) · [Roadmap](../ROADMAP.md)

## Latest release

Batch of 2027-01-01 on `claude/elegant-mccarthy-x2jil7` at `f94cca34`. Live since 2027-01-01, `main` at `eee354bb`. Migration `20270101120000` (recipes) was applied to hosted first and recorded at its version; a signed-out read of the new columns and both tables works. The [Pages run](https://github.com/DShyam3/DShyam3.github.io/actions/runs/53133255683) and CI passed. Two reviews are done and their findings fixed. Most of it was pressed in Chromium at iPhone size with invented rows; not signed in, not on a real phone.

Touched apps: Finance (FIN-F5, F55, F32, F52 built), Inventory (INV-F14), Recipes (REC-F6, F8, F9 and F10 built; REC-F11 folded into REC-F12), Watchlist (WAT-F19), News (NEW-F10), Thoughts (THO-F13), Travel (TRA-F28), Articles (ART-F8), Projects (PRO-F8), Photos (PHO-F7 all but the camera and date), Inspiration (INS-F6), Links (LIN-F10), and the site (SIT-F27 built across apps; SIT-F32 kept, reworded).

Next: the owner looks at the trip picture (SIT-F32) and tries the batch signed in.

## Hosted backfill follow-up

WAT-F27, NEW-F12 and DEV-F12 are committed in `140e38dd`. Hosted migration `20261231090000` is verified. `watchlist-cron-sync` v65 and `news-sync` v14 are active with JWT verification on.
The first overnight snapshot recorded all 16 measures, and OMDb reservations matched logged calls. Streaming stays paused with no recorded calls since the pause.
The push to `main` with `140e38dd` passed [Pages](https://github.com/DShyam3/DShyam3.github.io/actions/runs/52935257115); the public bundle returned HTTP 200. Signed-in Dev matched hosted records. Five scheduled News v14 runs included one partial refresh; the latest refreshed every source. The first scheduled Watchlist v65 run is pending. Forecasts and real phones remain unverified.

## Hosted backfills

DEV-F6, DEV-F8 and DEV-F11 have a [verified hosted migration and five active functions](../dev/STATE.md#hosted-backfills). All 16 measures matched the signed-in desktop dashboard in the prior release. The push to `main` with `c6eb4bdb` passed [Pages](https://github.com/DShyam3/DShyam3.github.io/actions/runs/52854782557), and the public bundle returned HTTP 200.

## Hosted API guards

Hosted migration `20261229193000` is applied with RLS enabled. It activated `watchlist-cron-sync` v63 (now v65) and `tmdb-proxy` v36, with JWT settings preserved.
**Keep Streaming paused.** A read-only check confirmed all three Watchlist jobs are active and Streaming has no budget row or claims. Verify the RapidAPI subscription, billing period and balance before enabling it, with owner approval. The [Streaming cap migration](../../supabase/migrations/20261231140000_streaming_quota.sql) raises the monthly limit to 990; OMDb stays at 900 per UTC day. Confirm deployment and the pause before any [activation](../dev/API_BUDGETS.md#activation-after-approval).

## Finance queue

The [Pages release](https://github.com/DShyam3/DShyam3.github.io/actions/runs/52597108082) at `67575b43` included the Finance queue change. A signed-in Dev session confirmed it: Finance and TV returned HTTP 200, and all preloads completed with no errors or table writes. In this sample the ledger queued less, waited longer for headers and finished later overall. A live speedup remains unproven, and the earlier Finance spike is unexplained. TV bypasses the queue. WAT-F26 still needs a signed-in calendar test. The ledger gets the next free Finance slot; the six-read limit, foreground promotion, TV and writes are unchanged. The [snapshot comparison](../../performance/finance-snapshot-plans.md) and [replay](../../performance/finance-constrained-replay.md) found CPU-sensitive loading order and no multi-second stall. [Dev](../dev/STATE.md) separates queue time from API time; the [WAT-F26 benchmark](../../performance/dev-loading-baseline.md#corrected-browser-comparison) saw preloads reach headers before navigation on every successful calendar listing. A preload can still overlap the next retry.

## Release context

- [Watchlist](../watchlist/STATE.md) WAT-B12 and WAT-F23 are in this revision; signed-in checks remain unconfirmed. WAT-F24 and WAT-F25 cover ranking and reasons.

## Checks

| Date | Scope | Result |
|---|---|---|
| 2027-01-01 | Batch `f94cca34`, docs close-out | `npm run lint`: 0 errors, 0 warnings. `npm run typecheck`: passed. `npx vitest run`: 334 files, 5,389 tests passed. Build passed. Impeccable: 0, 3 advisories. `check:layout` on all 13 changed apps: 0 faults. `typecheck:functions` not run: no function changed. |
| 2026-12-31 | Local backfills | Lint 0/0, both typechecks, build, 5,285 app tests and 277 Edge tests passed. PostgreSQL 17 migration replay and contract passed in isolation. |
| 2026-12-31 | Local Dev review | Mock Chrome passed five widths at both text sizes, quota states and two light polls. Impeccable: 0 source issues, 3 advisories. Ship-check 91/100, beta, 0 blockers. Semgrep skipped. |
| 2026-12-29 | WAT-F26 | 100 local Chrome sessions and 60 separate experimental sessions completed. 27 temporary simulations and 9 mock checks passed. |
| 2026-12-29 | Snapshot priority | Lint 0/0, both typechecks, build and 5,272 tests passed. |

## Still unverified

- Real iPhone Safari: keyboard, toolbar, drawers, shortcut, timer sound, screen wake, service worker and offline replay. iPad split view, larger text, 200% zoom and clipping beyond the automated layout check.
- Signed-in live saves, upload, shared link, RSS follow, recipe import, real HEIC, Dev jobs and cooldown, storage review and [backup on the phone](../dev/STATE.md). Restore and an empty database rebuild.
- This batch signed in or on a real phone. INV-F14 on a real shop link, and the recipe import, map and wall on real recipes.
- Owner runs of `truelayer-sync` and `watchlist-cron-sync` since the October probes. Finance "What if I spend", Income filing, and FIN-B5 with a real Trading 212 export.
- Service worker registration fails in some in-app browsers. Recovery from a failed page file was only tested locally.

## Known limits

- A stale Articles tab can replace a finish date. Unusual ingredient lines may scale wrongly, units can stay singular, and cup weights are approximate. HEIC type markers after the first 32 bytes may be refused.
- Hover can persist after touch, choice pills lack arrow-key handling, and the selected highlight motion exceeds 300 ms. Readiness notes also flagged large files and console lines in two sync functions.
