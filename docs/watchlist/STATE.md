# Watchlist state
Updated 2026-12-26. What is left is in [PLAN.md](PLAN.md).

## Now
- WAT-B1 to WAT-B11 are fixed, on `main` and live since 2026-12-26, with `watchlist-cron-sync` deployed.
  **Its nightly run on the new code has not happened yet:** the first is 06:00 to 06:20 UTC on 2026-12-27.
- Next: WAT-F1 with WAT-F2 (mark the next episode from Today; undo for "Season complete"), then WAT-F3.

## Not checked
- The eleven fixes signed in on a phone: an edit made during a library refresh, marking a season still airing
  "watched so far", a date changed in the Diary, watch dates after Resync. A real failed episode-group call from
  TMDB.
- A real iPhone or Safari, for all of December's work: two lines of filters on a phone, the Diary and Stats beside
  the app rail, the heatmap tiles, shelves and filters that come back for a day.
- A keyboard on a phone-width window; a live sync; adding a title signed in.
- The add dialog's status live; Discover's Revert, batch skip and a second device; which streaming service leads
  on a phone.
- The longer list is in `PLAN.md`, *Not checked*.

## Known
- Under 640px the eye goes Filters, search, then the shelf and Add; a keyboard goes the other way (`order-*`).
  Favourites takes three lines at 320px, in the larger size, and with two or more languages.
- Discover's Series can reach twelve before later pages load.

## Checks (2026-12-26, before publishing)
| Check | Result |
|---|---|
| `npm run lint` | 0 errors, 0 warnings |
| `npm run typecheck` | pass |
| tests (vitest) | 4,855 pass |
| `npm run build` | pass |
| `impeccable detect src/` | 0 anti-patterns |
| `npm run check:layout` | pass at both sizes |
| `npm run typecheck:functions` and function tests | pass in CI only; not run here, as this container cannot reach deno.land or esm.sh |

Not refreshed here: graphify and floorplan are not installed in this container.

See [docs/site/STATE.md](../site/STATE.md) for the site-wide checks.
