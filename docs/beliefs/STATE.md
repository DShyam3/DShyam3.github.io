# Beliefs state
Updated 2026-12-26. What is left is in [PLAN.md](PLAN.md).

## Now
- Built on `claude/build-beliefs`, from `claude/elegant-mccarthy-x2jil7` at `89a6691`: the commonplace book, a public
  switch on each belief, a visitor's page, "I no longer believe this", history for reasons and how sure.
  **Not live**: not on `main`, not published.
- **Two migrations are not applied to hosted**, in this order: `20261227110000_beliefs_wording_history.sql`, then
  `20261227111000_beliefs_public_and_retired.sql`. Both go before the site: without them the page cannot load.

## Next
1. Apply both, publish, then signed in: reword one, open it, make one public, look signed out, switch it back.
2. Signed out, ask the live database for a date (`select=worded_at`) and for `belief_revisions`: both must be refused.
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
- The real database, the real page signed in, a real phone, Safari, a screen reader.
- The page while the sign-in code is still to be entered: read in the code only.
- The full chain of migrations from empty.
- `src/integrations/supabase/types.ts` was edited by hand, not generated.
- `ship-check` ran on the first half only. graphify, floorplan and the Supabase command line tool are not installed
  here. `typecheck:functions` was not run; no server function changed.
