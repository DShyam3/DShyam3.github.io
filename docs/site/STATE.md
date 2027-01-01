# Site state

Updated 2026-12-31 · `codex/loading-and-feature-audit` · HEAD `838edb63`.
[Site plan](PLAN.md) · [All apps](../README.md) · [Audit](../FEATURE_AUDIT.md) · [Roadmap](../ROADMAP.md)

## Voyager's Chart theme

Updated 2027-01-01 · pushed to `main` from `claude/voyagers-chart` at the owner's word. Check its Pages run before calling it live. No database change.
Done here: one map theme over every page, one icon set, one chart style, lighter paper, and the dashboard structure on Finance's Today and Cash flow. It closes SIT-F14 and SIT-F21. Rules and the owner's ten references are in [DESIGN_SYSTEM.md](../../DESIGN_SYSTEM.md#charts).
Seen only with invented data in Chrome. Not seen: real rows, a signed-in session, a real phone, Safari.
Left of FIN-F52: one list on Today, one breakdown under Cash flow's chart, Accounts and Income folded.
**Open branch to merge with care:** `claude/elegant-mccarthy-x2jil7` (not on `main` on 2027-01-01) changes 49 of the same files and has its own style guide and simpler pages. Where the two disagree on look, the owner decides. It may still import `lucide-react`, which is gone: use `src/components/ui/icons.tsx`.
Next: the owner looks at the live site.

## Hosted backfill follow-up
WAT-F27, NEW-F12 and DEV-F12 are committed in `140e38dd`. Hosted migration `20261231090000` is verified. `watchlist-cron-sync` v65 and `news-sync` v14 are active with JWT verification enabled.
The first overnight snapshot recorded all 16 measures and OMDb reservations matched logged calls before these worker updates. Streaming remains paused with no recorded calls since the pause.
The push to `main` including `140e38dd` passed [Pages](https://github.com/DShyam3/DShyam3.github.io/actions/runs/52935257115). The public bundle returned HTTP 200. Signed-in Dev matched hosted records for distinct work, quota status and title totals. Five scheduled News v14 runs included one partial refresh. The latest refreshed every source. The first scheduled Watchlist v65 run remains pending. No manual sync or historical episode repairs. Forecasts and real phones remain unverified.

## Hosted backfills
DEV-F6, DEV-F8 and DEV-F11 have a [verified hosted migration and five active functions](../dev/STATE.md#hosted-backfills).
All 16 measures matched the signed-in desktop dashboard in the prior release.
The push to `main` containing `c6eb4bdb` passed [Pages](https://github.com/DShyam3/DShyam3.github.io/actions/runs/52854782557). The public bundle returned HTTP 200 and includes Backfills and polling.

## Hosted API guards

The prior release at `f1570213` included `26b948fe`. The [Pages build and deployment](https://github.com/DShyam3/DShyam3.github.io/actions/runs/52746632552) passed.
Hosted migration `20261229193000` is applied with RLS enabled. That release activated `watchlist-cron-sync` v63 (now v65) and `tmdb-proxy` v36 with JWT settings preserved.
**Keep Streaming paused.** A read-only database check confirmed all three Watchlist jobs are active and Streaming has no budget row or claims. Verify the RapidAPI subscription, billing period and balance before enabling it with owner approval.
The [Streaming cap migration](../../supabase/migrations/20261231140000_streaming_quota.sql) raises the monthly limit to 990. OMDb stays at 900 per UTC day. Confirm deployment and the pause before any [activation](../dev/API_BUDGETS.md#activation-after-approval).

## Release and next decision

The [prior Pages release](https://github.com/DShyam3/DShyam3.github.io/actions/runs/52597108082) at `67575b43` included the Finance queue change and benchmark reports.
A fresh signed-in Dev session confirmed this version. Finance and TV returned HTTP 200. All preloads completed with no errors or table writes.
In this sample the ledger queued for less time, waited longer for headers and finished later overall. A live speedup remains unproven.
The earlier Finance spike remains unexplained. TV bypasses the Finance queue. WAT-F26 still needs a signed-in calendar test.
The ledger gets the next free Finance slot. The six-read limit, foreground promotion, TV and writes are unchanged.
The [local snapshot comparison](../../performance/finance-snapshot-plans.md) found mixed results at 8 MiB. The [local replay](../../performance/finance-constrained-replay.md) found CPU-sensitive loading order and no multi-second stall.
Confirm further work with the owner. FIN-F54 remains separate. Recipes and the app-by-app phone review follow.

[Dev](../dev/STATE.md) separates queue time from API time and shows concurrent reads and the latest table write.
The corrected [WAT-F26 benchmark](../../performance/dev-loading-baseline.md#corrected-browser-comparison) saw TV, Travel countries and Inventory items reach headers before navigation on all 20 successful calendar listings and none of the 20 refused listings after six seconds in Finance.
The browser-only experiment restored preloading during retry waits. A preload can still overlap the next retry.

## Release context and open checks

- [Watchlist](../watchlist/STATE.md) WAT-B12 and WAT-F23 are in this revision. Signed-in checks remain unconfirmed. WAT-F24 and WAT-F25 cover ranking and reasons.

## Checks

| Date | Scope | Result |
|---|---|---|
| 2026-12-31 | Local backfills | Lint 0/0, both typechecks, build, 5,285 app tests and 277 Edge tests passed. PostgreSQL 17 migration replay and contract passed in isolation. Graphify and Floorplan refreshed. |
| 2026-12-31 | Local Dev review | Mock Chrome passed five widths at both text sizes, quota states and two light polls followed by a recount. Impeccable found 0 source issues and 3 advisories. Rendered Home and signed-out Dev had the same four findings each. Ship-check scored 91/100, beta, 0 blockers. Semgrep skipped. |
| 2026-12-29 | WAT-F26 | 100 local Chrome sessions and 60 separate experimental sessions completed. 27 temporary simulations and 9 mock checks passed. |
| 2026-12-29 | Snapshot priority | Lint 0 errors and 0 warnings, both typechecks, build and 5,272 tests passed. Graphify and Floorplan refreshed. |

## Still unverified

- Real iPhone Safari keyboard, toolbar, drawers, shortcut, timer sound, screen wake, service worker and offline replay. Check iPad split view, larger text, 200% zoom and clipping beyond automated layout checks.
- Signed-in live saves, upload, shared link, RSS follow, recipe import, real HEIC, Dev jobs and cooldown, storage review and [backup on the phone](../dev/STATE.md). Restore and an empty database rebuild remain unverified.
- Owner runs of `truelayer-sync` and `watchlist-cron-sync` since the October probes. Finance “What if I spend”, Income filing and FIN-B5 with an authorised real Trading 212 export remain open.
- Service worker registration fails in some in-app browsers. Recovery from a failed page file was only tested locally.

## Known limits

- A stale Articles tab can replace a finish date. Unusual ingredient lines may scale incorrectly, units can stay singular and cup weights are approximate. HEIC type markers after the first 32 bytes may be refused.
- Hover can persist after touch, choice pills lack arrow-key handling and the selected highlight motion exceeds 300 ms. Earlier readiness notes also flagged large files and console lines in two sync functions.
