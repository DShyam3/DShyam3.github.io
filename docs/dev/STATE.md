# Dev state

Updated 2026-12-30 · `codex/loading-and-feature-audit` · HEAD `c6eb4bdb`
[Plan](PLAN.md) · [Site state](../site/STATE.md) · [Local baseline](../../performance/dev-loading-baseline.md)

## Hosted backfills

DEV-F6, DEV-F8 and DEV-F11 use hosted migration `20261230130000`, verified with the daily snapshot enabled at 07:30 UTC.
`books-nightly-fill` v2, `links-check` v9, `merchant-logo-cache` v33, `news-sync` v13 and `watchlist-cron-sync` v64 are active with JWT verification enabled.
No manual jobs ran. Verify signed-in [coverage](API_BUDGETS.md), job overlap and the next snapshot. Forecast accuracy needs daily history and observed completions. Phone hardware remains unverified.
Check Pages for the release push to `main` containing `c6eb4bdb`.

[Hosted release](../site/STATE.md#hosted-api-guards) includes API guards `26b948fe` and migration `20261229193000`. **Keep Streaming paused.** Verify the subscription, billing period and usage before seeking approval to enable it.

## Prior release diagnostics

DEV-F9 adds diagnostics to Loading and saves. It shows the latest Finance snapshot and TV library timings,
concurrent reads and the last table write. API timing starts at dispatch. Scheduling, bank sync,
storage and the database schema are unchanged.

The prior Finance release included the corrected [WAT-F26 benchmark](../../performance/dev-loading-baseline.md#corrected-browser-comparison).
After six seconds in Finance, TV, Travel countries and Inventory items reached response headers before
navigation on all 20 successful calendar listings and none of the 20 refused listings.
A browser-only experiment restored preloading during retry waits. A preload can still overlap the next retry.

## Next decision

The [read-only review](../site/STATE.md#release-and-next-decision) found substantial hosted latency on a likely match for a Finance spike.
Finance queries wrote temporary data. I/O time and exact SQL and browser phase timings per request remain unknown.
Older Finance API measurements included queue waits. Traffic bursts alone were inconclusive. WAT-F26 remains unproven.
The [local Finance comparison](../../performance/finance-snapshot-plans.md) did not explain the live spike.
Neither the CPU and memory replay nor one signed-in Dev warmup on `5c15122b` reproduced the spike.
Both reads succeeded. Most of the time passed before headers arrived. The Finance snapshot also waited behind
smaller reads. No Finance visit or calendar test. The prior Finance queue change gives a waiting snapshot
the next free background Finance slot within the existing limit of six. Foreground promotion, TV and writes are unchanged.
A signed-in Dev check confirmed the prior Finance release `67575b43`. Both reads returned HTTP 200 and all preloads finished without errors or table writes.
The queue wait fell, but headers took longer and the ledger finished later. One sample cannot establish a live improvement.

The departure-board look remains a suggestion.

## Prior releases and open checks

- DEV-F1 to F4 were recorded live on 2026-12-26. The one-button backup (SIT-F1) and folded sections
  (first part of DEV-F6) were recorded live on 2026-12-27.
- The backup used invented rows and files in Chromium at phone size. Saving the zip in Safari or
  from the Home Screen, opening it in Files, retrying a save and restoring from it remain unverified.
- Signed-in live checks are open for the panel, jobs list, Run cooldown and Room left.

## Checks

| Date | Scope | Result |
|---|---|---|
| 2026-12-30 | Local backfills | Lint 0/0, both typechecks, build, 5,282 app and 269 Edge tests passed. Isolated SQL contract passed. One of 12 concurrent workers admitted. Test database removed. Graphify and Floorplan refreshed. |
| 2026-12-30 | Local Dev review | Mock Chrome passed five widths at both text sizes and confirmed two lightweight polls followed by a full recount on completion. Impeccable source scan found 0 issues and 3 advisories. Rendered Home had 4 findings. Ship-check scored 92/100, beta, 0 blockers. Semgrep skipped. |
| 2026-12-29 | WAT-F26 | 100 local Chrome sessions and 60 separate experimental sessions completed. 27 temporary simulations and 9 mock checks passed. |
| 2026-12-29 | Snapshot priority | Lint 0 errors and 0 warnings, both typechecks, build and 5,272 tests passed. Graphify and Floorplan refreshed. |
| 2026-12-28 | DEV-F9 | Lint 0 errors and 0 warnings, both typechecks, build and 5,271 tests passed. Impeccable found 0 source issues and 3 advisories. Both builds had the same 3 rendered Home findings. |
| 2026-12-28 | Mock data in Chrome | No horizontal overflow in the open panel at 320, 402 or 1280 px. No real phone checks. |
| 2026-12-27 | Backup | 5,056 tests passed. Standard Dev layout had 0 faults. Python and unzip opened the zip. Six review findings were fixed without a second review. |
