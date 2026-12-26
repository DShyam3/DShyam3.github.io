# Inventory state
Updated 2026-12-26. What is left is in [PLAN.md](PLAN.md).

## Now
- INV-F1 (prices are private) is built, on `claude/elegant-mccarthy-x2jil7`, joined with the other three new features. **Not live**, and its two migrations are **not applied** to the live database. Waiting for the owner's yes, to be published from the main chat.
- Rollout, in this order:
  1. Apply `supabase/migrations/20261227130000_inventory_private.sql`.
  2. Publish the site.
  3. Reload the owner's open tabs, wait ten minutes, then apply
     `supabase/migrations/20261227131000_inventory_items_no_prices.sql`. A page still running the older site cannot
     read Inventory after it, until it is reloaded. It stops and changes nothing if a price has no private copy, which
     also happens if a price is cleared on the new site before it: set that row's public price to null and run it
     again. It warns with item ids where an amount is left in free writing; the owner decides on those.
- If the site is published before step 1, the owner's page says private details could not load, and nothing can be
  edited.
- Next: INV-F2 (warranty), then INV-F3, then INV-F4.

## Not checked
- The live database. Hosted runs Postgres 17; the migrations were run on a throwaway Postgres 16 with stand-in auth.
- A real phone or Safari, and date fields on an iPhone. The page was pressed through in a browser at 402px with
  invented rows, and its pictures looked at at 402 and 1512px.
- A real Supabase API in front of the save function.
- The full migration history, replayed.
- `npm run typecheck:functions`, not run here. No function changed; CI runs it.
- graphify and floorplan, not installed in this container.

## Known
- Offline, the owner sees no prices and cannot edit.

## Checks (2026-12-26, before publishing)
| Check | Result |
|---|---|
| `npm run lint` | 0 errors, 0 warnings |
| `npm run typecheck` | pass |
| tests (vitest), whole suite | pass |
| `npm run build` | pass |
| `yes \| npx --yes impeccable detect src/` | 0 anti-patterns |
| `npm run check:layout -- /inventory` | pass at phone and laptop widths |
| both migrations and `supabase/sql-tests/inventory_private.sql` on Postgres 16 | pass, including the older site saving between the steps |

## Shared files touched
- `src/collections/types.ts`, `src/collections/useCollection.ts`, `src/collections/components/CollectionPage.tsx`,
  `src/collections/components/EntityFormDialog.tsx`
- `src/lib/query-cache-persistence.ts`
