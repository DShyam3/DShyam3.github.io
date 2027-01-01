# Recipes plan

A cookbook without adverts: the owner's own recipes and clean copies from the web.
What it does today is in [FEATURES.md](FEATURES.md), closed decisions in [HISTORY.md](HISTORY.md).
Priorities and sizes are explained in the [index](../README.md#how-to-read-a-plan).

App folder: `src/features/recipes/`.

## Next, in order

1. **REC-F12**, the map's pins and country search.

## Features

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| REC-F7 | P3 | S | The kit used, from Inventory | the shared links table |
| REC-F12 | P3 | S | **The map, and finding a country.** Round food pictures as the pins (every pin is a plain dot now). Close pins gather into one with a count, and spread apart as the map moves in (only pins from one place stack now). A search that finds a country by name (now a row of country buttons). More towns: the atlas names about 1,580 cities, and a recipe's town must match one of them, else its pin is the country's. A recipe's ingredients and method fold under it and open from a line, as the show-less rule asks (both show in full now). Moving the globe out of `src/features/travel/` to shared code, as the map plan said | a picture for each recipe (`image_url`) already exists; the atlas's city list limits the towns |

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
