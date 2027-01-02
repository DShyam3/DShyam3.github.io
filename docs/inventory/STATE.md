# Inventory state
Updated 2027-01-01. What is left is in [PLAN.md](PLAN.md).

## Now
- INV-F1 (prices are private) and the catalogue look are on `main` and live since 2026-12-26. Both migrations are on
  hosted: all 144 prices were copied and compared, then the public column was removed for good.
- A tab opened before that cannot read Inventory until it is reloaded.
- INV-F2 (warranties ending) is live since 2026-12-27, `main` at `1cee1dc6`. No database change. Tried in Chromium at
  iPhone size on invented rows; how many real items have a warranty date was not looked at.
- The cost a month (first part of INV-F3) is live since 2026-12-27, `main` at `4580e69`. No database change.
- Search across every category (INV-F8) is live since 2026-12-27, `main` at `08486fcc`. No database change.
- "Used today" (INV-F3) and gone things (INV-F4) are live since 2026-12-27, `main` at `139ed2fb`, with `20261227231000_inventory_uses_and_gone` on hosted. Not tried signed in.
- INV-F14 (name and picture from a product link) is on `main` at `eee354bb` since 2027-01-01. Its [Pages run](https://github.com/DShyam3/DShyam3.github.io/actions/runs/53133255683) passed. Nothing is next in PLAN.
- INV-F6 (kits) is live since 2027-01-01 with hosted migration `20270102091000`. Tried in Chromium on invented rows only.

## Not checked
- INV-F14: not pressed on a real shop link, not signed in, not checked on a phone. Some shops refuse to be read.
- Saving an item signed in on the live site.
- Real product pictures (invented shapes were used), a black product in the dark theme, a real phone or Safari.
- The full migration history, replayed.
- `npm run typecheck:functions`, not run here. No function changed; CI runs it.
- graphify and floorplan, not installed in this container.

## Known
- Offline, the owner sees no prices and cannot edit.

## Checks (2026-12-26)
| Check | Result |
|---|---|
| `npm run lint` | 0 errors, 0 warnings |
| `npm run typecheck` | pass |
| vitest, whole suite; `npm run build` | pass |
| `npx impeccable detect src/` | 0 anti-patterns |
| `check:layout` `/inventory`, `/links`, `/beliefs` | pass, phone and laptop |
| pictures at 402px light and dark, 1512px | looked at |
| both migrations as they stand and `supabase/sql-tests/inventory_private.sql` on Postgres 16 | pass, including the older site saving between the steps |

## Shared files touched
- `src/collections/types.ts`, `useCollection.ts`, `components/CollectionPage.tsx`, `components/EntityFormDialog.tsx`, `src/lib/query-cache-persistence.ts`
- The look: `types.ts` (footer, presentation; `openable` removed), `CollectionPage.tsx`, `components/EntityCard.tsx`
