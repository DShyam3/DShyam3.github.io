# Watchlist state
Updated 2027-01-01 · `codex/loading-and-feature-audit` · HEAD `838edb63` · [Plan](PLAN.md). Branch `claude/elegant-mccarthy-x2jil7` at `f94cca34` brought WAT-F19, live.

WAT-F27 holds ambiguous episode IDs across seasons. No historical ratings corrected. The [main release](../site/STATE.md#hosted-backfill-follow-up) including `140e38dd` passed Pages. Signed-in Dev matched the hosted title totals.

## Hosted backfills
`watchlist-cron-sync` v65 is active with JWT verification enabled. It groups due IMDb lookups and records direct episode checks. WAT-F15 remains open for unavailable scores.
See [Dev](../dev/STATE.md#hosted-backfills) for the verified migration and daily snapshot. No manual jobs ran. The first overnight snapshot recorded all 16 measures and OMDb reservations matched logged calls before the worker update. The first automatic v65 run, forecasts and phone layout remain unverified. No Streaming calls recorded since the guard.
The push to `main` containing `c6eb4bdb` passed [Pages](https://github.com/DShyam3/DShyam3.github.io/actions/runs/52854782557). The public bundle returned HTTP 200 and includes Backfills and polling.

[Hosted release](../site/STATE.md#hosted-api-guards) includes API guards `26b948fe` and migration `20261229193000`. **Keep Streaming paused.** Verify the subscription, billing period and usage before seeking approval to enable it.

## Local investigation
The prior Finance release included the corrected [WAT-F26 benchmark](../../performance/dev-loading-baseline.md#corrected-browser-comparison).
All 100 sessions fetched TV once, including return visits. With 80 ms added per database GET and six seconds
in Finance, the median Library switch took 75.5 ms with a successful calendar list and 145 ms with a refusal.
The retry experiment ran only in Chrome. The Finance queue change leaves TV loading unchanged.

The [read-only review](../site/STATE.md#finance-queue) confirmed TV bypasses the Finance queue. Its worst recorded request predates retained
gateway data. Live calendar retries remain unproven. WAT-F26 stays open for direct signed-in verification.
The best load order varied with CPU. One signed-in Dev warmup on `5c15122b` completed both reads without a spike.
On prior Finance release `67575b43`, a fresh signed-in Dev warmup completed both reads successfully. No Finance visit or calendar test.

| Date | Scope | Result |
|---|---|---|
| 2026-12-31 | Local backfills | Lint 0/0, both typechecks, build, 5,285 app tests and 277 Edge tests passed. PostgreSQL 17 migration replay and contract passed in isolation. Graphify and Floorplan refreshed. |
| 2026-12-31 | Local Dev review | Mock Chrome passed five widths at both text sizes, quota states and two light polls followed by a recount. Impeccable found 0 source issues and 3 advisories. Rendered Home and signed-out Dev had the same four findings each. Ship-check scored 91/100, beta, 0 blockers. Semgrep skipped. |
| 2026-12-29 | WAT-F26 | 100 local Chrome sessions and 60 separate experimental sessions completed. 27 temporary simulations and 9 mock checks passed. |

## Now
- WAT-B12 and WAT-F23 are checked locally in the release checkout based on upgraded `origin/main`.
  Signed-in verification remains pending. Check Films after switching from Series, then press
  Show more twice and verify that existing cards stay in order. No database changes.
- WAT-F3, the rewatch log, is first in the plan; WAT-F24 and WAT-F25 cover ranking and explanations.
- WAT-F19 (Today leaves out empty sections, Library's filters in one row, Diary folds older weeks) is committed at `f94cca34` on `claude/elegant-mccarthy-x2jil7`. Live since 2027-01-01, `main` at `eee354bb`. `check:layout` found 0 faults; not signed in.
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
