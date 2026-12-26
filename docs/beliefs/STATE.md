# Beliefs state
Updated 2026-12-26. What is left is in [PLAN.md](PLAN.md).

## Now
- On `main` and live since 2026-12-26: the commonplace book, a public switch on each belief, a visitor's page,
  "I no longer believe this", history for reasons and how sure. Both migrations are on hosted.
- No belief was saved on hosted that day, so nothing is public. Signed out, the live database refuses a belief's date
  and every earlier version.

## Next
1. Signed in on the live site: add one, reword it, open it, make it public, look signed out, switch it back.
- Open: BEL-C2, and BEL-F4, waiting for SIT-F9.

## Checks, 2026-12-26
| Check | Result |
|---|---|
| Lint, typecheck, build | 0 errors, 0 warnings; passed |
| Tests | 4,995 passed |
| `sql-tests/beliefs_wording_history.sql` | passed on a throwaway Postgres 16 with a stand-in for Supabase's sign-in tables: a visitor reads public rows only, no date, no earlier version, and changes nothing. Migrations and schema file build the same tables |
| `check:layout -- /beliefs` | 0 faults at both display sizes |
| `impeccable detect src/` | nothing in this app; 3 advisory notes on older styles |
| Reviewer (Opus), twice | no private row, date or version found to reach a visitor. The second found one bug and nine points: eight fixed, one is BEL-C2, and a changed source alone stays unrecorded on purpose. The fixes were not reviewed again |
| Pressed through at 402px (light) and 1512px (dark) | pretend server, invented beliefs, signed in and out |

## Not checked
- The real page signed in, a real phone, Safari, a screen reader.
- The page while the sign-in code is still to be entered: read in the code only.
- The full chain of migrations from empty.
- `src/integrations/supabase/types.ts` was edited by hand, not generated.
- `ship-check` ran on the first half only. graphify, floorplan and the Supabase command line tool are not installed
  here. `typecheck:functions` was not run; no server function changed.
