# Links plan

A checked directory of tools, apps and sites worth keeping.
What it does today is in [FEATURES.md](FEATURES.md), closed decisions in [HISTORY.md](HISTORY.md).
Priorities and sizes are explained in the [index](../README.md#how-to-read-a-plan).

App folder: `src/features/links/`.

## Next, in order

1. **LIN-F1**, warn about an address already saved.
2. **LIN-B1 and LIN-B2**.
3. **LIN-F2**, a line on why it is worth using.

## Bugs

Found by reading the code on 2026-12-25. None is fixed.

| ID | Pri | Size | What goes wrong | Where and how |
|---|---|---|---|---|
| LIN-B1 | P3 | S | Changing a link's address to another site keeps the old site's logo | `links.tsx:94` |
| LIN-B2 | P3 | S | A `mailto:` link is reported as failing | `supabase/functions/links-check/check.ts`. Skip what is not a web address |

## Features

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| LIN-F1 | P1 | S | Say so when an address is already saved | nothing |
| LIN-F2 | P2 | S | "Why I use it", one line on the card | a column |
| LIN-F3 | P2 | S | Recently added; links grouped by site | nothing |
| LIN-F4 | P2 | M | Stacks, such as "New Mac" | two tables |
| LIN-F5 | P3 | S | Free, paid, open source, self-hosted | a column |
| LIN-F6 | P3 | S | The page's preview picture | a column, and a place on the card |
| LIN-F7 | P3 | L | Keep the page's text, so it outlives the page. Private | storage; shared with ART-F6 |
| LIN-F9 | P3 | S | Subcategories with one more level under them | owner: an example that needs it |
| LIN-F8 | P3 | M | Import browser bookmarks | LIN-F1 |

## Cleanups

| ID | Size | What |
|---|---|---|
| LIN-C1 | S | The default category, `productivity`, is not one of the choices |

## Decisions that bind

- A failing link is a state on the link (one row in `link_checks`), not an event.
- 401, 403, 429 and bot checks count as working.

## Where it is going

- **News** can save a tool here. **Inventory** can sit beside the software that runs on it.
- **For taste:** Raindrop.io, Minimal.gallery, uses.tech.

## Where it lives

`src/features/links/`, on the shared collection system in `src/collections/` (`link-icons.ts` is there
because Recipes uses it too). Functions: `links-check`, `links-metadata`. Table:
`supabase/schemas/11_links.sql`.
