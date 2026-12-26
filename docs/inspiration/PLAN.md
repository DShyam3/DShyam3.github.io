# Inspiration plan

What it does today is in [FEATURES.md](FEATURES.md). Priorities and sizes are explained in the [index](../README.md#how-to-read-a-plan).

App folder: `src/features/inspiration/`.

## Owner decides first

| ID | Question |
|---|---|
| INS-D1 | **What this app is.** It is a list of people today; the vision was a picture board for design, type, buildings and clothes. Keep the people, make it a board, or do both with two kinds of entry. Nothing below is worth starting until this is settled |

## Bugs

None of its own found on 2026-12-25.

## Features

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| INS-F1 | P2 | M | If a board: a wall of pictures at their own shapes, titles only on hover or tap | INS-D1 |
| INS-F2 | P2 | M | If a board: groups, such as "UI motion" or "Packaging", with credit to the source | INS-D1 |
| INS-F3 | P3 | M | If a board: find by colour, read from the picture in the browser, no model | INS-F1 |
| INS-F4 | P3 | M | If people: link each to their books and articles on the site | the shared links table |

## Where it is going

- **Wardrobe** could draw on clothes; **Projects** on design references.
- **For taste:** Cosmos.so, Are.na, Mymind.

## Where it lives

`src/features/inspiration/`, on the shared collection system in `src/collections/`. Table:
`supabase/schemas/14_inspirations.sql`.
