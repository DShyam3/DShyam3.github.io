# Travel state
Updated 2027-01-02. The [Travel plan](PLAN.md) has 27 open features in six groups.

## Release
- The release tree on `codex/travel-days` incorporates `main` at `7ebb6519`. Check the [Pages workflow](https://github.com/DShyam3/DShyam3.github.io/actions/workflows/deploy.yml) for the pushed commit before treating the website as deployed.
- The release includes Days away, Life in days in About, city guides, batch assignment, paste defaults, British passport entry guidance and planner backups. It keeps the existing flight-based stay suggestions and souvenir passport.
- Production migration `20261228093000` is applied and recorded. Row-level security is enabled on trip purposes. Anonymous access to the table and restore function is denied. Security advisors reported no error-level issues. The local rollback test passed.
- The site backup uses the trip ID for purpose records. Deleting a trip refreshes packing and purpose data before a new export.

## Built, not published
**What is named opens** (TRA-F29) is committed on the local branch `claude/travel-everything-opens-02459f`, cut from `main` at `62bd2143`. It is not pushed, merged or live. No migration or Edge Function changed.

| Check, 2027-01-02 | Result |
|---|---|
| Lint, typecheck, build | Passed, no lint warnings |
| Tests | 5,591 application tests passed. Edge Function tests not run, as none changed |
| Travel layout | Both display sizes passed at five widths |
| Browser, invented rows | Chrome at 430px and 1440px, as owner and visitor: opening, Back, Forward, reload, closing, missing and private links, signing out |
| Impeccable | Source clean but for two advisory notes on `src/theme/motion.css`, which this work does not touch |
| Review | One pass. Its bug and the faults inside Travel are fixed; the fixes had no second review |
| Floorplan | Not refreshed: this checkout has no map |

Still open, outside the Travel folder:
- `src/lib/last-address.ts` does not know `city` and `item`, so reloading with one open loses the scroll place beneath it. Add both to `OVER`.
- `CommandDock.tsx` still closes the open record before a search result. Travel no longer needs it to.
- A link to a private city shows a visitor nothing, but its text holds the country code and coordinates. The owner decides whether that is acceptable.

## Next
Confirm the next step with the owner before development or fixes. Private trip purpose records and Schengen calculations exist, but neither has a user interface. Record mode and the worldwide mobility hub remain proposals.

## Checks of the last release, 2027-01-02
| Check | Result |
|---|---|
| Lint and both typechecks | Passed with no lint warnings |
| Tests | 5,549 application and 279 Edge Function tests passed |
| Production build | Passed |
| Travel layout | Both display sizes passed at five widths |
| Graphify and Floorplan | Refreshed |
| Impeccable | Source clean. Rendered scan flagged the blinking cursor, nested cards and skip-link focus shift, also present on the previous main |
| Ship check | 90/100, beta only. Seven high advisories in tooling and dependencies. Semgrep skipped |

## Still unverified
- A real database restore with a recorded track, a real Flightradar24 or FlightAware KML, and a Flighty file alongside its calendar. Invalid tracks have automated coverage only.
- Stay suggestions on real flights, signed-in trip and planner layouts on a real phone, passport sharing and flags in exported pictures.
- Changing a cover photo then editing the old one, and the restyled date picker.
- Opening names on a real phone or in Safari, and dragging the sheet shut there.
- The earlier signed-out check had no published trip to test. The December fixes for six review findings had no second review. See the [remaining checks](PLAN.md#not-checked).
