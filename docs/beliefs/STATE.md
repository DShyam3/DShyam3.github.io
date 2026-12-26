# Beliefs state
Updated 2026-12-26. What is left is in [PLAN.md](PLAN.md).

## Now
- BEL-F1, F2, F3, F5, F6 and BEL-C1 are built, on `claude/elegant-mccarthy-x2jil7`, joined with the other three new features. **Not live**: not on `main`, not published.
- **The migration `20261227110000_beliefs_wording_history.sql` is not applied to hosted.** It goes first. Published
  before it, the page says "Could not load beliefs", because it reads columns that are not there yet.
- Shared files changed, each by a few lines: `EntityFormDialog.tsx`, `FilterBar.tsx` (one attribute),
  `CommandDock.tsx`, `useCollection.ts`, `record-search.ts`, `types.ts` in `src/collections/`.

## Next
1. Apply the migration, then publish, then reword one belief signed in and open it to see the earlier wording.
2. The owner picks a look, and says whether a changed reason or a changed "how sure" should be kept too.
- Open: BEL-F4, waiting for SIT-F9.

## Checks, 2026-12-26
| Check | Result |
|---|---|
| Lint, typecheck, build | 0 errors, 0 warnings; passed |
| Tests | 4,974 passed |
| `sql-tests/beliefs_wording_history.sql` | passed on a throwaway Postgres 16 with a stand-in for Supabase's sign-in tables; migration and schema file build the same tables |
| `check:layout -- /beliefs` | 0 faults at both display sizes |
| `impeccable detect src/` | nothing in the files changed; 3 advisory notes on older styles |
| `ship-check` | ran; its four high notes are in the `.agents/` tools |
| Reviewer (Opus) | six points, all answered; the answers were not reviewed again |
| Pressed through at 402px and 1512px | pretend server, invented beliefs: look again, reword, search, sign out |

## Not checked
- The real database, and the real page signed in on a phone. Safari.
- The full chain of migrations from empty: only this one, over the table as it was.
- `src/integrations/supabase/types.ts` was edited by hand, not generated.
- graphify, floorplan and the Supabase command line tool are not installed here. `typecheck:functions` was not run;
  no server function changed.
