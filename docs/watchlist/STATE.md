# Watchlist state
Updated 2027-01-02 · `main` at `c6ce43d6` · [Plan](PLAN.md)

WAT-F28, WAT-B13 and WAT-B14 are live since 2027-01-01, `main` at `85c513f4`, [Pages run](https://github.com/DShyam3/DShyam3.github.io/actions/runs/53139188449) passed. `watchlist-cron-sync` v67 and `tmdb-proxy` v37 are deployed from that commit; migration `20270101123000` was applied first. A removed title asked through the live proxy answered 404 and was recorded as ok.

Seen at 06:00 UTC on 2027-01-02, on v69: all three parts finished with no failed title, TMDB's 404s were recorded as ok, the refused OMDb episode has `imdb_checked_at`, and 15 episode ratings changed by 0.2 at most with none lost. One OMDb and one Wikidata call failed; whether the next run picks them up is not checked. The rating panel in Dev was not seen signed in. Earlier losses cannot be reconstructed. The outage guard added after review was not reviewed again.

WAT-F27 holds ambiguous episode IDs across seasons. No historical ratings corrected. The [main release](../site/STATE.md#hosted-backfill-follow-up) including `140e38dd` passed Pages. Signed-in Dev matched the hosted title totals.

## Hosted backfills
`watchlist-cron-sync` v66 (now v67) has JWT verification enabled. It groups due IMDb lookups and records direct episode checks. WAT-F15 remains open for unavailable scores.
See [Dev](../dev/STATE.md#hosted-backfills) for the verified migration and daily snapshot. No manual jobs ran. The first overnight snapshot recorded all 16 measures and OMDb reservations matched logged calls before the worker update. Watchlist v66 ran on 2027-01-01. Forecasts and real phones remain unverified. No Streaming calls recorded since the guard.
The push to `main` containing `c6eb4bdb` passed [Pages](https://github.com/DShyam3/DShyam3.github.io/actions/runs/52854782557). The public bundle returned HTTP 200 and includes Backfills and polling.

[Hosted release](../site/STATE.md#hosted-api-guards) at `9524bcaa` passed Pages. Verified migration `20261231140000` raises Streaming to 990 per billing month and keeps OMDb at 900 per UTC day. **Keep Streaming paused.** No budget row or claims. Verify UTC billing boundaries and fresh usage before seeking separate activation approval. Compare provider readings after activation.

## Loading investigation
Signed-in Chrome on `a12a2d7` went from Dev to Watchlist to Library. TV data was ready before navigation with no queue wait or errors. Finance stayed closed. A separate hosted calendar listing succeeded. WAT-F26 remains open because live retries are unverified.
WAT-B12 and WAT-F23 passed signed in. Films filled after switching from Series. The first two Show more presses were quick. A later refill stalled and arrived in two waves. Cards stayed in order without duplicates. Original filters restored.
All observed proxy requests succeeded. A local replay of the rolling page limit matched both delays, though the browser queue was not measured directly. WAT-F29 is checked locally. Background recommendation requests yield to clicks and a slow genre page can show early matches. Deployment and the signed-in timing comparison are pending. Switch from Series to Films, repeat Show more, check order and duplicates, then restore the filters.
The [local WAT-F26 benchmark](../../performance/dev-loading-baseline.md#corrected-browser-comparison) simulated calendar refusal in Chrome. The best load order varied with CPU. TV bypasses the [Finance queue](../site/STATE.md#finance-queue). The earlier spike predates retained gateway data.

| Date | Scope | Result |
|---|---|---|
| 2027-01-02 | WAT-F5 and WAT-F7 local | Lint 0/0, both typechecks, build, 5,761 app and 282 Edge tests passed. New SQL test passed on the local database, rolled back. Layout passed on Lists (both text sizes), Library and Franchises at five widths. Review (Opus) found no privacy fault and five small ones, all fixed. Ship check 90/100, no blockers. |
| 2027-01-02 | WAT-F4 and WAT-F8 | Lint 0/0, typecheck, build and 5,725 app tests passed. Both SQL tests passed on the local database, rolled back. Layout passed on Diary and Stats at five widths. Review (Opus) found six faults, all fixed. |
| 2027-01-02 | WAT-F16 local | Lint 0/0, typecheck, build and 5,685 app tests passed. Layout passed on Stats at five widths and both text sizes. Review findings fixed. Impeccable 0 issues, two old advisories. Ship check 90/100, no blockers. |
| 2027-01-02 | WAT-F24 and WAT-F25 local | Lint 0/0, both typechecks, build, 5,526 app and 279 Edge tests passed. Graphify and Floorplan refreshed. Mock owner and visitor passed. Layout passed at five widths and both text sizes. Impeccable found 0 source issues and three existing preview findings. Ship check 90/100, no blockers. |
| 2027-01-01 | Discover | Mock delayed responses and empty batches passed. Layout passed at five widths and both text sizes. Impeccable found zero source issues and the same three preview findings as main. Ship check 90/100, no blockers. Semgrep skipped. |

## Now
- WAT-F5, pinning a countdown, and WAT-F7, custom lists, went to `main` on 2027-01-02. Hosted migration `20270102170000_watchlist_lists_and_pin` was applied first. Lists are viewing orders of another kind, so there are no new tables. Parting a joined show can bring an old pin back. Tried only with invented rows: not signed in on the live site, on a real phone or in Safari.
- WAT-F4, a note on a title, and WAT-F8, the export, went to `main` on 2027-01-02. Hosted migration `20270102150000_watchlist_notes` was applied first. Tried only with invented rows: not signed in on the live site, on a real phone or in Safari.
- WAT-F16, When you watch, is live and was opened there signed out on 2027-01-02. Not seen signed in or on a real phone. Whole series are not timed, only seasons.
- WAT-F6, Now on your services, is live. The rule gave 24 films against the hosted rows on 2027-01-02; the shelf itself was not seen signed in. It misses a title moving from a service the owner lacks to one they have, as the record cannot date that.
- WAT-F3, the rewatch log, is live with hosted migration `20270102090500`. Not yet tried signed in on the live site, nor with a real joined show.
- WAT-F1, WAT-F2 and WAT-F14 are live. Chromium at phone size covered marking the next episode,
  Undo, duplicate presses and the finished season confirmation. Offline and signed-in checks remain open.
- WAT-F20 and WAT-F22 are live with hosted migration `20261227170000_watchlist_joined_shows`.
  TMDB can mark a joined show ended before a new season appears. A manual status lasts until TMDB changes it.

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
