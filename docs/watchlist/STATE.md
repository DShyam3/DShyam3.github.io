# Watchlist state
Updated 2027-01-01 · `main` at `85c513f4` · [Plan](PLAN.md)

WAT-F28, WAT-B13 and WAT-B14 are live since 2027-01-01, `main` at `85c513f4`, [Pages run](https://github.com/DShyam3/DShyam3.github.io/actions/runs/53139188449) passed. `watchlist-cron-sync` v67 and `tmdb-proxy` v37 are deployed from that commit; migration `20270101123000` was applied first. A removed title asked through the live proxy answered 404 and was recorded as ok.

Not yet seen: the next 06:00 UTC run. Check for no TMDB `HTTP 404` errors, `imdb_checked_at` set on the refused OMDb episode, and episode rating repairs in Dev. Earlier losses cannot be reconstructed. The outage guard added after review was not reviewed again.

WAT-F27 holds ambiguous episode IDs across seasons. No historical ratings corrected. The [main release](../site/STATE.md#hosted-backfill-follow-up) including `140e38dd` passed Pages. Signed-in Dev matched the hosted title totals.

## Hosted backfills
`watchlist-cron-sync` v66 (now v67) has JWT verification enabled. It groups due IMDb lookups and records direct episode checks. WAT-F15 remains open for unavailable scores.
See [Dev](../dev/STATE.md#hosted-backfills) for the verified migration and daily snapshot. No manual jobs ran. The first overnight snapshot recorded all 16 measures and OMDb reservations matched logged calls before the worker update. Watchlist v66 ran on 2027-01-01. Forecasts and real phones remain unverified. No Streaming calls recorded since the guard.
The push to `main` containing `c6eb4bdb` passed [Pages](https://github.com/DShyam3/DShyam3.github.io/actions/runs/52854782557). The public bundle returned HTTP 200 and includes Backfills and polling.

[Hosted release](../site/STATE.md#hosted-api-guards) at `9524bcaa` passed Pages. Verified migration `20261231140000` raises Streaming to 990 per billing month and keeps OMDb at 900 per UTC day. **Keep Streaming paused.** No budget row or claims. Verify UTC billing boundaries and fresh usage before seeking separate activation approval. Compare provider readings after activation.

## Local investigation
The prior Finance release included the corrected [WAT-F26 benchmark](../../performance/dev-loading-baseline.md#corrected-browser-comparison).
All 100 sessions fetched TV once, including return visits. With 80 ms added per database GET and six seconds
in Finance, the median Library switch took 75.5 ms with a successful calendar list and 145 ms with a refusal.
The retry experiment ran only in Chrome.
The [read-only review](../site/STATE.md#finance-queue) confirmed TV bypasses the Finance queue. Its worst recorded request predates retained
gateway data. Live calendar retries remain unproven. WAT-F26 stays open for direct signed-in verification.
The best load order varied with CPU. One signed-in Dev warmup on `5c15122b` completed both reads without a spike.
On prior Finance release `67575b43`, a fresh signed-in Dev warmup completed both reads successfully. No Finance visit or calendar test.

| Date | Scope | Result |
|---|---|---|
| 2027-01-01 | Episode ratings | Lint 0/0, both typechecks, build, 5,391 app tests and 278 Edge tests passed. Isolated PostgreSQL 17 upgrade, fresh schema and concurrent claims passed. Graphify and Floorplan refreshed. |
| 2027-01-01 | Episode audit | Mock Chrome passed five widths at both text sizes, including empty history and errors. Impeccable found 0 source issues, 3 advisories and the four existing signed-out findings. Ship-check scored 91/100, beta, 0 blockers. Semgrep skipped. |

## Now
- WAT-B12 and WAT-F23 are checked locally in the release checkout based on upgraded `origin/main`.
  Signed-in verification remains pending. Check Films after switching from Series, then press
  Show more twice and verify that existing cards stay in order. No database changes.
- WAT-F3, the rewatch log, is first in the plan. WAT-F24 and WAT-F25 cover ranking and explanations.
- WAT-F19 reached main in `eee354bb`. Signed-in checks remain open for Today, Library filters and Diary.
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
