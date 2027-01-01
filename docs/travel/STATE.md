# Travel state
Updated 2027-01-01. What is left is in [PLAN.md](PLAN.md).

## Now
- City visits suggested from flights (TRA-F2) are built on `claude/voyagers-chart`, not pushed. No database change: a No is kept with the imports that were left out. Tried in Chromium with invented flights: Yes, No, Later, Undo, and a city not on the map. Not tried on the owner's real flights.
- `codex/travel-days` holds another tool's unreleased Travel work (days away, trip purpose, backups, entry rules). It changes `useTravelJournal.ts`, `TravelJournalWorkspace.tsx` and `docs/travel/`; expect the documents to clash.
- TRA-F1 ("Did this happen?") is live since 2026-12-27, `main` at `1cee1dc6`. No database change. Tried in Chromium at iPhone size on invented trips: Yes pressed twice saves once, Undo, Later. Saying Yes to a flight adds it to Wrapped, which counts the countries it touched, layovers too, as before.
- TRA-B1 to TRA-B10 are fixed, on `main` and live since 2026-12-26. TRA-B11 is live since 2026-12-27, `main` at `04c2c1ae`: codes alone no longer make a CSV row a flight.
- Tried in the real app on a phone-size screen, with invented trips and a stand-in database: publish, undo, unpublish, a failed publish, clearing a track, the import match, removing a country and a failed removal.
- The reviewer (Opus) found six points on 2026-12-26. All are fixed, the sixth as TRA-B11. The fixes were not reviewed again.

- TRA-F28 (Trips opens on its lead trip; Save a place in three steps; Map tools behind one button on a phone) is on `main` at `eee354bb` since 2027-01-01. Its [Pages run](https://github.com/DShyam3/DShyam3.github.io/actions/runs/53133255683) passed. Map tools were pressed in Chromium at iPhone size, and `check:layout` found 0 faults.

- Live since 2027-01-01 with SIT-F2, `main` at `f2aa4700`: a city left open made the page draw without end, so Back and the menu changed the address and not the page. The journal's cache key is now kept between draws.

- The passport (TRA-F26) is live since 2027-01-01: see the [site state](../site/STATE.md). Whether a flag can be put into a shared picture depends on its host allowing it, which could not be tried from here; without it the country's two letters stay.

## Next
1. TRA-F3, from `codex/travel-days`.

## Checks, 2026-12-26
| Check | Result |
|---|---|
| `npm run lint` | 0 errors, 0 warnings |
| `npm run typecheck` | passed |
| Tests | 4,844 passed |
| `npm run build` | passed |
| `impeccable detect src/` | 0 issues |
| `npm run check:layout -- /travel` | 0 faults at both display sizes |
| `npm run ship-check` | ran |
| `npm run typecheck:functions`, graphify, floorplan | not run; not installed here; no function changed |

## Checked on the live site, 2026-12-25
- A signed-out visitor reads no trips, visits, memories or itinerary, and is refused packing, spots and declined imports. The 30 access rules match the local database, where the tests with public and private trips pass. Nothing is published yet, so a real published row is untried. Visited countries and cities are public on purpose.

## Not checked
- TRA-F28 signed in, on real trips or on a real phone.
- A real backup restore with a track against the real database.
- A real Flightradar24 or FlightAware KML.
- A real Flighty file beside a real calendar.
- Changing a cover photo, then editing the old one.
- An invalid track file: tests only. The date picker after its restyle. Boarding pass in the dark theme.
- The longer list is in `PLAN.md`, *Not checked*.
