# Inventory state
Updated 2026-12-26. What is left is in [PLAN.md](PLAN.md).

Branch `claude/fix-inventory-bugs`: pushed, not merged into main, not live.

## Now
- INV-B1 to INV-B7 fixed and pushed. Merge waits for the owner's yes.
- No migration and no live data change needed.
- Next: INV-F1.

## Checks (2026-12-26), green
- lint, typecheck, vitest (whole suite), build
- `impeccable detect src/`
- `check:layout` `/inventory` at both display sizes
- Phone width in a browser, invented rows: pressed through, no fault

## Not checked
- A real phone; the live site, signed in; other pages in `check:layout`.
- `typecheck:functions`: not run. No function changed, Deno not installed here.
- graphify and floorplan: not refreshed. Not installed in that container.

## Still open
- INV-F1, first in the plan.

This file is deleted once the branch is merged and nothing is open.
