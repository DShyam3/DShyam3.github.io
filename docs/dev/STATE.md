# Dev state

Updated 2027-01-01 · `codex/loading-and-feature-audit` · HEAD `eee354bb`
[Plan](PLAN.md) · [Site state](../site/STATE.md) · [Local baseline](../../performance/dev-loading-baseline.md)

DEV-F13 is checked locally. After the approved release of migration `20270101123000`, Watchlist and Pages, verify the signed-in episode audit against the next scheduled run. History starts at deployment.

## Hosted follow-up

DEV-F12 adds distinct work, held episodes and quota status. Hosted migration `20261231090000` is verified. The [main release](../site/STATE.md#hosted-backfill-follow-up) including `140e38dd` passed Pages. Signed-in Dev matched hosted records for distinct work, quota status and title totals.

## Hosted backfills
DEV-F6, DEV-F8 and DEV-F11 use hosted migration `20261230130000`, verified with the daily snapshot enabled at 07:30 UTC.
`books-nightly-fill` v2, `links-check` v9, `merchant-logo-cache` v33, `news-sync` v14 and `watchlist-cron-sync` v66 are active with JWT verification enabled.
The prior signed-in desktop dashboard matched all 16 measures. Before the worker updates, the first overnight snapshot covered all 16 and OMDb reservations matched logged calls. No manual jobs ran. Five scheduled News v14 runs included one partial refresh. All sources refreshed on the latest run. Watchlist v66 ran on 2027-01-01. Verify overlap, forecasts and real phones.
The push to `main` containing `c6eb4bdb` passed [Pages](https://github.com/DShyam3/DShyam3.github.io/actions/runs/52854782557). The public bundle returned HTTP 200 and includes Backfills and polling.
The last read-only audit found no recorded Streaming calls after rollout.

[Hosted release](../site/STATE.md#hosted-api-guards) at `9524bcaa` passed Pages. Verified migration `20261231140000` raises Streaming to 990 per billing month and keeps OMDb at 900 per UTC day. **Keep Streaming paused.** No budget row or claims. Verify UTC billing boundaries and fresh usage before seeking separate activation approval. Compare provider readings after activation.

## Prior release diagnostics

DEV-F9 adds diagnostics to Loading and saves. It shows the latest Finance snapshot and TV library timings,
concurrent reads and the last table write. API timing starts at dispatch. Scheduling, bank sync,
storage and the database schema are unchanged.

The prior Finance release included the corrected [WAT-F26 benchmark](../../performance/dev-loading-baseline.md#corrected-browser-comparison).
After six seconds in Finance, TV, Travel countries and Inventory items reached response headers before
navigation on all 20 successful calendar listings and none of the 20 refused listings.
A browser-only experiment restored preloading during retry waits. A preload can still overlap the next retry.

## Next decision

The [read-only review](../site/STATE.md#finance-queue) found substantial hosted latency on a likely match for a Finance spike.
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
- Signed-in checks remain open for the jobs list, Run cooldown and Room left.

## Checks

| Date | Scope | Result |
|---|---|---|
| 2027-01-01 | Episode ratings | Lint 0/0, both typechecks, build, 5,391 app tests and 278 Edge tests passed. Isolated PostgreSQL 17 upgrade, fresh schema and concurrent claims passed. Graphify and Floorplan refreshed. |
| 2027-01-01 | Episode audit | Mock Chrome passed five widths at both text sizes, including empty history and errors. Impeccable found 0 source issues, 3 advisories and the four existing signed-out findings. Ship-check scored 91/100, beta, 0 blockers. Semgrep skipped. |
