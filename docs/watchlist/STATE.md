# Watchlist state
Updated 2026-12-28. See [PLAN.md](PLAN.md) for open work.

## Now
- WAT-B12 and WAT-F23 are checked locally in the release checkout based on upgraded `origin/main`.
  Deployment and signed-in verification are pending. Check Films after switching from Series, then press
  Show more twice and verify that existing cards stay in order. No database changes.
- WAT-F3, the rewatch log, remains next in the plan. Confirm before starting any new work.
  WAT-F24 and WAT-F25 cover trend ranking and explanations.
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

## Local checks (2026-12-28)
| Check | Result |
|---|---|
| Lint, app and function typechecks, build | Passed with zero lint warnings |
| App and function tests | 5,268 and 248 passed. Three unrelated timeouts cleared on rerun |
| Discover layout | Passed at both display sizes and five widths from 320 to 1,512 px |
| Impeccable | Zero source findings. Preview flagged the existing blinking cursor, cream background and skip link focus shift |
| Ship check | 93/100, no blockers. Semgrep skipped |
| Graphify and Floorplan | Refreshed locally |

The six SQL checks and seven simulated sync cases last passed on 2026-12-26.
See [site checks](../site/STATE.md).
