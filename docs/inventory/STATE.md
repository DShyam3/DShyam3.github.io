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
- Prices are still public until INV-F1.
- Reloading within about 1.5 seconds of saving can show the old list for up to 10 minutes. Seen once in a test with a mock backend. Cause read as the batched browser copy in `src/lib/query-cache-persistence.ts`, shared by every list. Not proved further. Belongs to Site.

This file is deleted once the branch is merged and nothing is open.
