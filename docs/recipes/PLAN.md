# Recipes plan

A cookbook without adverts: the owner's own recipes and clean copies from the web.
What it does today is in [FEATURES.md](FEATURES.md), closed decisions in [HISTORY.md](HISTORY.md).
Priorities and sizes are explained in the [index](../README.md#how-to-read-a-plan).

App folder: `src/features/recipes/`.

## Next, in order

1. **REC-F1**, keep servings and times. Every import until then loses them.
2. **REC-B1 and REC-B2**, because cook mode shows one step at a time.
3. **REC-F2**, cook mode. It needs no database change.
4. **REC-F3**, the serving scaler.

## Bugs

Found by reading the code on 2026-12-25. None is fixed.

| ID | Pri | Size | What goes wrong | Where and how |
|---|---|---|---|---|
| REC-B1 | P3 | S | Imported steps are misnumbered when a recipe has sections | `supabase/functions/links-metadata/recipe.ts:102` |
| REC-B2 | P3 | S | Instructions given as one line become one step | `links-metadata/recipe.ts:95` |

## Features

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| REC-F1 | P1 | S | Keep servings, preparation and cooking time on import | `servings`, `prep_minutes`, `cook_minutes` |
| REC-F2 | P1 | M | **Cook mode.** One large step at a time, screen kept on (Wake Lock), ingredients crossed off, timers read from the step ("simmer 15 minutes") | REC-B1, REC-B2 |
| REC-F3 | P2 | M | Serving scaler: half, double, or a number of people. Reads the amount out of each typed line; a line with no number stays as written | REC-F1; a tested reader of amounts |
| REC-F4 | P2 | M | "Made it": date, rating, and a "next time" note | a table, one row per cook |
| REC-F5 | P2 | S | Copy the shopping list | nothing |
| REC-F6 | P2 | S | More meals to choose from, plus style, where it is cooked (oven, hob, grill) and tags | a column |
| REC-F7 | P3 | S | Where a dish is from (Travel) and the kit used (Inventory) | the shared links table |

## Decisions that bind

**REC-D1: ingredients stay as typed lines**, one to a line (owner, 2026-12-26). Amounts are worked out when shown
and never stored apart. Splitting each into amount, unit and item was turned down: exact, but slower to type, and
every saved recipe would need converting.

## Where it is going

- **For taste:** Crouton (cook mode and timers), Mela, Pestle (import and shopping list).

## Where it lives

`src/features/recipes/`, on the shared collection system in `src/collections/`. Function:
`supabase/functions/links-metadata` (shared with Links). Table: `supabase/schemas/13_recipes.sql`.
