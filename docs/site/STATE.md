# Site state

Updated 2026-12-29 · `codex/loading-and-feature-audit` · deployed base `5c15122b`.
[Site plan](PLAN.md) · [All apps](../README.md) · [Audit](../FEATURE_AUDIT.md) · [Roadmap](../ROADMAP.md)

## Release and next decision

Verified `origin/main` and a successful GitHub Pages deployment at `5c15122b`. The release includes the
audit and DEV-F9 in `dfab3cbd` and the checkpoint rule in `5c15122b`.
A prior Finance spike likely included substantial hosted latency. Its cause is open. Older Finance timings included
queue waits. TV bypasses the Finance queue and its slowest request predates retained gateway logs.
One signed-in Dev warmup on the deployed build completed both reads. Most time went to waiting for headers.
Finance also queued behind smaller reads. The spike did not recur. No Finance visit or calendar test. WAT-F26 stays open.
The change in this revision of `src/integrations/supabase/write-tracking-fetch.ts` gives a waiting ledger the next free
background Finance slot. The six-read limit, foreground promotion, TV and writes are unchanged.
The [local snapshot comparison](../../performance/finance-snapshot-plans.md) found mixed results at 8 MiB.
The [local replay](../../performance/finance-constrained-replay.md) found CPU-sensitive loading order and no multi-second stall.
Verify the signed-in Dev warmup after Pages deploys this revision. FIN-F54 remains separate.

## Included in this revision

The audit covers 16 apps, the shared site and Ideas. [Dev](../dev/STATE.md) separates queue time from API time
and shows concurrent reads and the latest table write. Bank sync, storage and the schema are unchanged.
The corrected [WAT-F26 benchmark](../../performance/dev-loading-baseline.md#corrected-browser-comparison) saw TV, Travel countries and Inventory items reach headers before
navigation on all 20 successful calendar listings and none of the 20 refused listings after six seconds in Finance.
The browser-only experiment restored preloading during retry waits. A preload can still overlap the next retry.

Keep DEV-F6 and DEV-F8 together for health and server jobs. Recipes and the app-by-app phone review follow.

## Release status to verify

- [Watchlist](../watchlist/STATE.md) WAT-B12 and WAT-F23 are in this revision. Signed-in checks remain unconfirmed. WAT-F24 and WAT-F25 cover ranking and reasons.
- At this revision, Recipes “Made it”, Inventory “Used today” and gone items, Finance week-ahead reminders, debt rate ends, Trading 212 fee handling and the message close fix are in the tree.
- All 190 hosted migration versions match, including `20261227230000_recipe_cooks` and `20261227231000_inventory_uses_and_gone`.
- The 2026-12-27 handoff recorded hosted migrations through `20261227220000_books_rating`, hourly News refresh at minute 15, `links-metadata` v10 and `news-sync` v12. Five functions deployed on 2026-12-26 used pinned imports. Check their deployed source before replacing them.
- The prior release included shopping lists, recipe measures, phone menu changes and collection picture warmup. Watchlist posters and Travel photos were outside that picture test.

## Checks

| Date | Scope | Result |
|---|---|---|
| 2026-12-29 | WAT-F26 | 100 local Chrome sessions and 60 separate experimental sessions completed. 27 temporary simulations and 9 mock checks passed. |
| 2026-12-29 | Snapshot priority | Lint 0 errors and 0 warnings, both typechecks, build and 5,272 tests passed. Graphify and Floorplan refreshed. |
| 2026-12-28 | DEV-F9 | Lint 0 errors and 0 warnings, both typechecks, build and 5,271 tests passed. Impeccable found 0 source issues and 3 advisories. The same 3 rendered Home findings appeared on both builds. Mock Dev panel passed width checks in Chrome. Ship-check 93/100, beta only, 0 blockers, Semgrep skipped. |
| 2026-12-28 | Documentation audit | All 256 IDs across 18 plans accounted for exactly once at audit time. Local links, anchors, changed tables and `git diff --check` passed. 118 manifest and Discover tests passed. No full build or live checks. |
| 2026-12-27 | Prior release candidate | Lint 0/0, typecheck, tests, build and Impeccable 0 issues with 3 advisories. Both migrations tried on disposable PostgreSQL 16 and compared with schemas. Chromium at iPhone size on invented data. Ten review findings fixed without a second review. |
| 2026-12-27 | Recipe shopping list | 5,228 tests, build, CI and Recipes layout check passed. |
| 2026-12-25 | Prior readiness review | Ship-check 93/100, no blockers. Four moderate npm advisories attributed to the Tailwind 3.4 build chain then. |

## Still unverified

- Real iPhone Safari keyboard, toolbar, drawers, shortcut, timer sound, screen wake, service worker and offline replay. Check iPad split view, larger text, 200% zoom and clipping beyond automated layout checks.
- Signed-in live saves, upload, shared link, RSS follow, recipe import, real HEIC, Dev jobs and cooldown, storage review and [backup on the phone](../dev/STATE.md). Restore and an empty database rebuild remain unverified.
- Owner runs of `truelayer-sync` and `watchlist-cron-sync` since the October probes. Finance “What if I spend”, Income filing and FIN-B5 with an authorised real Trading 212 export remain open.
- Service worker registration fails in some in-app browsers. Recovery from a failed page file was only tested locally.

## Known limits

- A stale Articles tab can replace a finish date. Unusual ingredient lines may scale incorrectly, units can stay singular and cup weights are approximate. HEIC type markers after the first 32 bytes may be refused.
- Hover can persist after touch, choice pills lack arrow-key handling and the selected highlight motion exceeds 300 ms. Earlier readiness notes also flagged large files and console lines in two sync functions.
