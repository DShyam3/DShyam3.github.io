# Inventory plan

Everything owned and wanted, fronted by the everyday-carry (EDC) showcase.
What it does today is in [FEATURES.md](FEATURES.md), closed decisions in [HISTORY.md](HISTORY.md).
Priorities and sizes are explained in the [index](../README.md#how-to-read-a-plan).

App folder: `src/features/inventory/`.

## Next, in order

1. **INV-F1**, the private details table with date and number fields. Prices move there first; the features below stand on it.
2. **INV-F2** warranty, **INV-F3** cost per use, **INV-F4** sold and retired.

## Bugs

None is open.

Home's "Carrying" count includes the wishlist: that is `ABO-B1` in [About](../about/PLAN.md).

## Features

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| INV-F1 | P1 | M | **Prices become private** (INV-D1). A private `inventory_private` table (date bought, price, warranty end, where bought, notes) and **date and number fields** in the shared form, which has neither. Move the stored prices, then drop the public column. Prices typed in a build's specs are public text too: move them as well. Price, build total and total value show for the owner only | nothing |
| INV-F2 | P1 | S | Warranty: "expires in N days" on the item, and a list of what is ending | INV-F1 |
| INV-F3 | P1 | S | Cost per use. Smallest: price divided by months owned. Then "Used today", one row per item per day, and price divided by uses | INV-F1; a tested sum |
| INV-F4 | P1 | S | Sold or retired instead of deleted, with the reason | a column and a filter |
| INV-F5 | P2 | S | Wishlist rank and "waiting for" | nothing |
| INV-F6 | P2 | M | Named kits (work bag, desk, weekend flight, gym) | two tables |
| INV-F7 | P2 | S | Weight per item and per kit | a `weight_g` column |
| INV-F8 | P2 | S | Search across all categories; today only the one open | nothing |
| INV-F9 | P2 | M | A private receipt photo | a private storage folder |
| INV-F10 | P3 | M | Specs as fields per category, not one text box | owner: which |
| INV-F11 | P3 | M | Link to the bank payment that bought it | FIN-F18 |
| INV-F12 | P3 | S | Kits into a trip's packing list | INV-F6, TRA-F8 |
| INV-F14 | P2 | S | Paste a product link and have the name and picture filled in | name from `links-metadata`, picture from `item-image`, which already finds one for a dead picture. Many shops refuse to be read |
| INV-F15 | P3 | S | Sports gear by sport | owner: which |
| INV-F13 | P3 | S | Quantity; CSV export | nothing |

Outfits and a wear log are a separate app: Wardrobe in [ideas](../ideas/PLAN.md).

## Cleanups

| ID | Size | What |
|---|---|---|
| INV-C1 | S | Columns nothing uses: `is_new`, `edc_slot`, `edc_order` |
| INV-C2 | S | Cards can show a raw key, such as `cold-weather`, where a label belongs |
| INV-C3 | S | The saved notice reads "inventory_items updated!": pass a noun in `src/hooks/useSupabaseTable.ts` |
| INV-C4 | S | The shared form names `/inventory` in its own code (`src/collections/components/EntityFormDialog.tsx`) |

## Decisions that bind

**INV-D1: prices are private** (owner, 2026-12-26). Only the signed-in owner sees a price or a total, wishlist and
build parts included. An access rule cannot hide one column, so they live in a second table. Not built yet: INV-F1.

- One table for every category; splitting it was considered and turned down (HISTORY).
- Product pictures are our own copies, cut out in the browser with no model. A doubtful shot is shown whole.
- Cost per use is arithmetic over rows: computed in tested code, never by a model.

## Where it is going

- **News** reads computers with RAM in their specs for *Run it yourself*. Already live.
- **Wardrobe** uses these rows for clothes; nothing is stored twice.
- **Travel** takes kits; **Finance** links the purchase, privately.
- **For taste:** uses.tech, LighterPack, Teenage Engineering and Braun catalogues.

## Where it lives

| Part | Place |
|---|---|
| Page and settings | `InventoryPage.tsx`, `inventory.tsx`, `edc/` in `src/features/inventory/` |
| Functions | `supabase/functions/item-image` |
| Tables | `supabase/schemas/17_inventory.sql`, `22_image_cache.sql` |
