# Travel state
Updated 2026-12-26. What is left is in [PLAN.md](PLAN.md).

## Now
- Nothing is half done. The globe moved to `src/features/travel/globe/` and the page's styles to `TravelPage.css`; nothing behaves differently. `PLAN.md` lists 10 bugs found by reading the code on 2026-12-25; **none is fixed**.
- Next: TRA-B1 to TRA-B4, and TRA-B6 before anything is published.

## Checked on the live site, 2026-12-25
- A signed-out visitor reads no trips, visits, memories or itinerary, and is refused packing, spots and declined imports. The 30 access rules match the local database, where the tests with public and private trips pass. Nothing is published yet, so a real published row is untried. Visited countries and cities are public on purpose.

## Not checked
- An invalid track file: tests only. The date picker after its restyle. Boarding pass in the dark theme.
- The longer list is in `PLAN.md`, *Not checked*.

## Checks
See [docs/site/STATE.md](../site/STATE.md): one set for the whole move.
