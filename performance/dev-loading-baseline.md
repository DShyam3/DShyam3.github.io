# Switching between Finance and Watchlist

28 December 2026 · Local production builds from `0d6c76e1` before and after DEV-F9 · [Dev guide](../docs/dev/OBSERVABILITY.md) · [Roadmap](../docs/ROADMAP.md)

**When starting in Watchlist, waiting six seconds gave Finance a head start.** With 80 ms added to each database GET, the original build's median time from navigation to the Today figures fell from 352 ms to 105 ms. In all 20 paused Watchlist starts on that build the snapshot response had arrived before the switch. In all 20 paused Finance starts the TV response still arrived after the switch. The instrumented build repeated both patterns.

**Correction after WAT-F26** — the original Finance-to-Watchlist runs measured a calendar lookup failure. The successful case warmed the library as intended. The six-second result does not demonstrate a slow TV query on the live site.

## Why the TV read started late

29 December 2026 · Local WAT-F26 investigation, using the same production build with DEV-F9.

The [calendar file listing](../src/features/finance/calendar-feed-storage.ts) reads the names of stored feeds through a POST. The benchmark mock refused it as a write. The [calendar query](../src/features/finance/next/calendar/useCalendarFeed.ts) remained pending during its retries. After the initial Finance reads settled, that query was the only remaining reason the [site warmup](../src/hooks/useSiteWarmup.ts) waited. The [queue](../src/hooks/site-queue.ts) lets link intent through, while automatic loads wait for foreground work.

Two fresh Chrome contexts recorded the queue state and request times with an 80 ms delay on database GETs. One kept the mock refusal and stayed in Finance longer to see when loading resumed. The other returned a successful empty calendar list. All times below are **milliseconds since page start**, before either context navigated. They are individual observations.

| Calendar list | Finance figures visible | TV request started | TV headers arrived | TV time to headers | Travel countries started | Inventory started |
|---|---:|---:|---:|---:|---:|---:|
| Empty list, HTTP 200 | 749 | 947 | 1,034 | 87 | 1,097 | 1,244 |
| Refused, HTTP 403 | 738 | 7,829 | 7,917 | 88 | 7,982 | 8,134 |

- The refused calls started at 687, 1,719, 3,728 and 7,739 ms. The waits match the browser's one, two and four second retries. The TV read began 90 ms after the last attempt started. Travel and Inventory waited on the same queue.
- In both traces the packed TV request and favourites each ran once across preload, navigation and a return visit. Movies requested offsets 0 and 1,000 once each. [The second page is speculative](../src/features/watchlist/library-query.ts) even with 12 fixture films. There was no nested TV fallback. The initial benchmark's extra movie call on a different route remains separate from these two requests.
- 52 repository tests passed for the queue, library, save coordination, offline edits, metrics and pagination. A temporary Node probe added 13 checks with simulated time, the actual queue and library query, and a model of the pending-query check. It confirmed recovery after retries, intent during backoff, joining an unfinished read, cached return, a transient TV failure and the missing-view fallback.
- The two traces used invented data. The connection check and telemetry remained refused in both. No live storage permissions or database execution times were checked.

## Corrected browser comparison

29 December 2026 · Local production build with DEV-F9. The [runner](../scripts/benchmark-loading.mjs) gives the exact calendar list POST an empty successful response in the baseline and HTTP 403 in the failure case. The [mock](../scripts/layout-check-backend.mjs) handles requests locally, refuses table and file writes, and keeps the layout checker's missing-view fallback separate.

The runner completed 100 fresh Chrome sessions. Each row shows **median / slowest in milliseconds** for ten sessions. Library time starts at page load for direct visits and at navigation otherwise. The last column measures the second visit to Library after opening Finance again. Direct visits ran alone. Matching successful and denied cases ran in pairs.

| First visit | Added per GET | Calendar | Finance figures | Library title | Library again |
|---|---:|---|---:|---:|---:|
| Direct Library | 0 ms | — | — | 218 / 275 | 28.5 / 31 |
| Immediate switch | 0 ms | Empty | 537.5 / 621 | 79 / 90 | 32.5 / 39 |
| Immediate switch | 0 ms | Refused | 517 / 595 | 80 / 88 | 32.5 / 53 |
| After six seconds | 0 ms | Empty | 549.5 / 822 | 76 / 89 | 31 / 34 |
| After six seconds | 0 ms | Refused | 527 / 784 | 102.5 / 107 | 29.5 / 37 |
| Direct Library | 80 ms | — | — | 300.5 / 310 | 28.5 / 58 |
| Immediate switch | 80 ms | Empty | 650 / 696 | 130 / 136 | 33.5 / 37 |
| Immediate switch | 80 ms | Refused | 628.5 / 676 | 130.5 / 184 | 33.5 / 64 |
| After six seconds | 80 ms | Empty | 641 / 696 | 75.5 / 78 | 29 / 36 |
| After six seconds | 80 ms | Refused | 620.5 / 677 | 145 / 160 | 27.5 / 30 |

On all 20 healthy paused visits, the TV, Travel countries and Inventory item responses reached headers before navigation. None did on the 20 refused paused visits or the 40 immediate switches. The browser made one packed TV request per session across all 100 sessions, including return visits, with no fallback or page exception. These measurements use invented data and visible text as the finish line. They do not establish hosted database speed or how often a real calendar listing fails.

### Can unrelated work continue while a calendar retry waits?

A separate set of **60 fresh Chrome sessions** compared three contexts side by side per trial. Each stayed in Finance for six seconds. The experimental context changed only the copy of the queue check served to that browser. It ignored a pending Finance calendar listing after a failure, only while no calendar request was waiting for headers. It left retries, foreground checks for other queries, queue limits and write tracking in place. No scheduling change is in the app or the runner.

Each cell shows **median / slowest** milliseconds to the first Library title, ten sessions per cell. The last column counts sessions where the TV, Travel countries and Inventory item responses all reached headers before the switch, combining the two delays.

| Calendar and queue | No added delay | 80 ms per GET | All three ready to headers |
|---|---:|---:|---:|
| Empty list, current | 73.5 / 83 | 61.5 / 85 | 20 of 20 |
| Refused, current | 120.5 / 180 | 170.5 / 209 | 0 of 20 |
| Refused, experiment | 76 / 87 | 58 / 83 | 20 of 20 |

Each refusal case made three listing attempts before navigation. Every session fetched the packed TV view once, favourites once and movie offsets 0 and 1,000 once each, including the return visit. There were no page exceptions. The small timing difference between the experiment and a successful listing is within run-to-run variation. Compare within a batch because concurrent browser load differs between batches.

**Why a retry count alone is unsafe.** The count remains positive during the next request. In a temporary test with a slow second attempt, checking only the count started four Library reads while the listing was active. Tracking the attempt kept those reads waiting. A 900 ms TV preload started during a one-second wait could still overlap the next attempt. Checking response headers also misses time spent reading the response body.

The 27 temporary simulated-time checks used the real query observer, queue and Library read with a model of the blocking rule. They covered recovery, slow requests, cached returns, retry timing, fallback, a tracked write, other pending or retrying queries, a hidden tab, offline mode, Data Saver and stopping the queue. They did not test real save latency or a signed-in profile change.

**Recommendation.** Keep the current TV view and queue for now. First check whether the calendar listing actually fails or retries during ordinary signed-in use. If it does, investigate that failure and consider a calendar-only exception covering the full lifetime of each attempt. Avoid a blanket exemption for retrying queries. Confirm before changing behaviour.

### Reproduce the corrected comparison

Use Node 22+ and an installed Playwright accessible to Node. For a global install set `NODE_PATH` to the global npm module directory. Omit `CHROME_CHANNEL=chrome` for Playwright's own Chromium. Run in a local checkout. The build replaces `dist/` with a fixture build that must stay local.

```sh
export VITE_SUPABASE_URL=https://layoutcheck.supabase.co
export VITE_SUPABASE_PUBLISHABLE_KEY=layout-check
npm run build
CHROME_CHANNEL=chrome node scripts/benchmark-loading.mjs 10 > /tmp/library-loads.jsonl
```

The runner starts a loopback preview on port 5321. Each line records one fresh session. Group by `delay`, `pause` and `calendar`. A null pause opens Library directly. For Finance starts, `first` marks visible figures and `at` marks the switch. Compare `reads[].end` with `at` for preload headers. `switchMs` measures time to a visible fixture title. After 320 ms the runner visits Finance again, waits for figures and opens Library a second time (`reMs`). It watches for another 250 ms. The browser experiment above was temporary and is excluded from this command.

## Unchanged build

These original measurements include the refused calendar lookup. Each row has ten fresh owner sessions. Times are **median / slowest in ms**. Cold means the first page, switch means the other app and return means going back to the first. Peak is the largest number of concurrent database reads observed in any of the ten sessions. The final column is the number of selected reads per session on both builds.

| First page | Added per GET | Pause | Cold | Switch | Return | Peak | Reads |
|---|---:|---:|---:|---:|---:|---:|---:|
| Finance | 0 ms | 0 s | 512 / 846 | 74 / 91 | 67 / 72 | 14 | 39 |
| Finance | 0 ms | 6 s | 464 / 579 | 67 / 94 | 60 / 69 | 13 | 39 |
| Finance | 80 ms | 0 s | 582.5 / 598 | 119 / 125 | 61 / 104 | 32 | 39 |
| Finance | 80 ms | 6 s | 583 / 627 | 124 / 133 | 60 / 70 | 32 | 39 |
| Watchlist | 0 ms | 0 s | 289 / 552 | 263 / 316 | 32.5 / 39 | 15 | 39 |
| Watchlist | 0 ms | 6 s | 285.5 / 387 | 101 / 116 | 29.5 / 35 | 8 | 40 |
| Watchlist | 80 ms | 0 s | 326.5 / 380 | 352 / 385 | 29 / 99 | 32 | 39 |
| Watchlist | 80 ms | 6 s | 315 / 448 | 105 / 146 | 31.5 / 47 | 12 | 40 |

## Did measurement change the work?

The two builds made identical numbers of selected reads per endpoint for every scenario. All 160 sessions returned one successful Finance snapshot and one successful packed TV response each. The extra read after a pause on Watchlist was a movies request. Requests to the same table can ask for different fields. This alone does not prove waste.

The first comparison ran the two directions in parallel, with the original build first and other local checks running during part of the instrumented batch. Some instrumented medians were higher. For example, the immediate switch from Watchlist without added delay rose from 263 to 310 ms. A second comparison ran one session at a time and alternated the build order, ten runs per cell. It repeated the immediate Watchlist to Finance switch.

| Added per GET | Original switch, median / slowest | With DEV-F9, median / slowest | Selected reads on each |
|---|---:|---:|---:|
| 0 ms | 184 / 217 ms | 183.5 / 238 ms | 39 |
| 80 ms | 335.5 / 352 ms | 329.5 / 349 ms | 39 |

These samples show no consistent penalty for the immediate switch. The small differences do not establish a speed improvement. The diagnostics did not change the queue limits or how the apps fetch their data.

## How the original comparison was run

- Use a local Vite production preview in headless Chrome, 1280 × 900, reduced motion and service workers blocked. Use a fresh browser context with an invented owner and intercept all external requests. The [layout fixtures](../scripts/layout-check-rows.mjs) supply the owner, 167 transactions, 12 films and eight shows. Pack the transaction tuples and season columns as the current readers expect, and include a default budget preset. Refuse table writes. This used a temporary browser harness. The normal layout checker deliberately exercises older fallback paths.
- Open `/finance` or `/watchlist/library?shelf=to-watch`. Check the visible main content every animation frame for “Owed on cards” or a fixture title. Navigate within the app immediately or after six seconds without hovering a link. Return 350 ms after the second page is ready. Observe another 250 ms. These markers measure visible data, not full interactivity or all background work.
- Count GET and HEAD requests at browser fetch dispatch for Finance endpoints, movies, favourites and the packed TV view. The peak covers all database reads through response headers. Dev's own active count continues through the buffered body, so the peaks need not match exactly. The benchmark delay applies to database GETs only. No bank, database, file or LGTM service was contacted by the mock.
- Across all 200 sessions, both targeted responses always returned HTTP 200, with no attempted table writes on the populated fixtures. Some unrelated requests have no mock response and the Dev panel reported query errors. The comparison cannot demonstrate live database speed, genuine save latency or mobile Safari behaviour.

## A separate empty-list check

When the mock returned an empty budget preset list, [Finance](../src/features/finance/FinanceDataContext.tsx) attempted to populate it during background loading. The mock refused the write and Dev showed `POST finance_budget_presets · HTTP 403`. This is the existing empty-list behaviour. It warrants a separate decision about when initialisation should occur. No real data was read or changed, and no change to that behaviour was made.
