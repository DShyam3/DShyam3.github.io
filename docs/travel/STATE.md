# Travel state
Updated 2026-12-26. What is left is in [PLAN.md](PLAN.md).

## Now
- Branch `claude/fix-travel-bugs`: TRA-B1 to TRA-B10 are fixed and pushed. The branch is not merged to main, so **nothing is live**. It waits for the owner to agree to merge.
- Tried in the real app on a phone-size screen, with invented trips and a stand-in database: publish, undo, unpublish, a failed publish, clearing a track, the import match, removing a country and a failed removal.
- The reviewer (Opus) found six points on 2026-12-26. Five are fixed. The sixth is TRA-B11. The fixes were not reviewed again.

## Next
1. Merge `claude/fix-travel-bugs` to main, once the owner agrees.
2. TRA-F1 and TRA-F2, then TRA-F3.
- Open: TRA-B11 (a CSV with no Type column, trains listed by station code, still read as flights).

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
- A real backup restore with a track against the real database.
- A real Flightradar24 or FlightAware KML.
- A real Flighty file beside a real calendar.
- Changing a cover photo, then editing the old one.
- An invalid track file: tests only. The date picker after its restyle. Boarding pass in the dark theme.
- The longer list is in `PLAN.md`, *Not checked*.
