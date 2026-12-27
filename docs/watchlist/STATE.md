# Watchlist state
Updated 2026-12-27. What is left is in [PLAN.md](PLAN.md).

## Now
- WAT-F1 (tick the next episode on Today and in Your Week, with Undo) and WAT-F14 (season averages) are live since
  2026-12-27, `main` at `33f99e5a`. No database change. Tried in Chromium at iPhone size on invented rows: a
  double press marks one episode, Undo takes it back. Not tried offline, signed in, or on a real iPhone. Checks: Finance's STATE.
- WAT-F20 and WAT-F22 are on `main` and live since 2026-12-26, with `20261227170000_watchlist_joined_shows` on hosted
  and `watchlist-cron-sync` deployed again. Jury Duty is the first real join: 2 seasons, 8 episodes each.
- WAT-B1 to WAT-B11 are fixed, on `main` and live since 2026-12-26, with `watchlist-cron-sync` deployed.
  Its first nightly run on the new code, 06:00 to 06:20 UTC on 2026-12-27, finished without an error in all three parts.
- Jury Duty reads "Ended" because TMDB says so of its newest part, though a third season was announced in May 2026.
  The status can be set by hand and is kept until TMDB's changes. If TMDB lists season 3 as a show of its own, join it too.
- WAT-F2 (ask before a finished season is marked not watched) is built on `claude/elegant-mccarthy-x2jil7`, **not live**. Tried in Chromium at iPhone size.
- Next: WAT-F3.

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

## Checks (2026-12-26)
| Check | Result |
|---|---|
| `npm run lint` | 0 errors, 0 warnings |
| `npm run typecheck` | pass |
| tests (vitest) | all pass |
| `npm run build` | pass |
| `impeccable detect src/` | 0 anti-patterns |
| `npm run check:layout` | pass at both sizes |
| watchlist sql-tests (six) | pass on plain Postgres 16, with stand-ins for Supabase's auth; the schema file and the migration give the same database |
| `watchlist-cron-sync` | run in seven cases against an invented TMDB and database, all as intended |
| `npm run typecheck:functions` and function tests | pass in CI; not run here |

Not refreshed here: graphify and floorplan are not installed in this container.

See [docs/site/STATE.md](../site/STATE.md) for the site-wide checks.
