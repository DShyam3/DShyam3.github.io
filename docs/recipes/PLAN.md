# Recipes plan

A cookbook without adverts: the owner's own recipes and clean copies from the web.
What it does today is in [FEATURES.md](FEATURES.md), closed decisions in [HISTORY.md](HISTORY.md).
Priorities and sizes are explained in the [index](../README.md#how-to-read-a-plan).

App folder: `src/features/recipes/`.

## Next, in order

1. **REC-F1**, keep servings and times. Every import until then loses them.
2. **REC-F2**, cook mode. It needs no database change.
3. **REC-F3**, the serving scaler.

## Features

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| REC-F1 | P1 | S | Keep servings, preparation and cooking time on import | `servings`, `prep_minutes`, `cook_minutes` |
| REC-F2 | P1 | M | **Cook mode.** One large step at a time, screen kept on (Wake Lock), ingredients crossed off, timers read from the step ("simmer 15 minutes") | nothing |
| REC-F3 | P2 | M | Serving scaler: half, double, or a number of people. Reads the amount out of each typed line; a line with no number stays as written | REC-F1; a tested reader of amounts |
| REC-F4 | P2 | M | "Made it": date, rating, and a "next time" note | a table, one row per cook |
| REC-F5 | P2 | S | Copy the shopping list | nothing |
| REC-F6 | P2 | S | More meals to choose from, plus style, where it is cooked (oven, hob, grill) and tags | a column |
| REC-F7 | P3 | S | The kit used, from Inventory | the shared links table |
| REC-F8 | P2 | S | **Where a dish is from**: a country, and a region or city when known. Typed or picked by hand, never guessed from the name | columns for the country, the region and the pin's place |
| REC-F9 | P2 | L | **The recipe map**: a pin for each recipe where it is from; pressing one opens the recipe. The owner's idea for this app's look, 2026-12-26; see *How the map looks* | REC-F8; a map shared with Travel |
| REC-F10 | P2 | L | **The cookbook wall**: recipes sorted into books, stood on a shelf by their spines. Opening one shows its recipes as pages. The owner's idea, 2026-12-26; see *How the cookbook wall looks* | BOO-F10, whose shelf it shares; SIT-F9 for a real book's link |
| REC-F11 | P2 | S | **Show less at once.** First: the picture, the name and how long it takes. Ingredients, then method, open with the recipe; cook mode shows one step at a time (REC-F2). A recipe with no place or book is not asked for one every time | the owner agrees; built with this app's look. The rule is *Show what is needed now* in [DESIGN_SYSTEM.md](../../DESIGN_SYSTEM.md#direction) |

## How the map looks

For REC-F9. What the owner asked for: recipes by region, a map with a pin for each, and pressing a pin shows the recipe.
The rest is suggested, not agreed.

- **The pin is the dish**: a small round picture of the food. One with no picture is a plain dot.
- **Pressing a pin** opens a recipe card from it, with the picture, title, time and region. Pressing the card opens the recipe.
- **Close pins gather** into one with a number, and spread apart when the map moves in. Several from one place open as a small stack.
- **Regions sit above the map**, such as Italy or South India. Choosing one moves the map there and lists only its recipes.
- **The same recipes as a list**, one press away, for finding by name or meal. It is also what a keyboard and a screen reader use.
- **A recipe with no place** stays in the list under "No place yet", never on a made-up pin.

Travel already draws a world map. What both use moves out of `src/features/travel/` to shared code once this starts.

## How the cookbook wall looks

For REC-F10. What the owner asked for: a wall of cookbooks, recipes sorted into them, and a link to Books so the site
feels connected. The rest is suggested, not agreed.

- **Two kinds of book on one wall.** A real cookbook, which is the same record as in Books and keeps its cover there. And
  a book the owner makes, such as "Weeknights", with a name and a colour.
- **A recipe can be in several books**, and one in none stands in a book called "Loose pages".
- **It works both ways.** A cookbook opened in Books lists the recipes saved from it; a recipe names its book and opens it.
- **The wall and the map are two ways into the same recipes**, switched above the list. Neither hides a recipe the other shows.

## Decisions that bind

**REC-D1: ingredients stay as typed lines**, one to a line (owner, 2026-12-26). Amounts are worked out when shown
and never stored apart. Splitting each into amount, unit and item was turned down: exact, but slower to type, and
every saved recipe would need converting.

## Where it is going

- **For taste:** Crouton (cook mode and timers), Mela, Pestle (import and shopping list).

## Where it lives

`src/features/recipes/`, on the shared collection system in `src/collections/`. Function:
`supabase/functions/links-metadata` (shared with Links). Table: `supabase/schemas/13_recipes.sql`.

## Not checked

- The importer, deployed on 2026-12-26, against a real recipe page.
