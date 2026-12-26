# Inspiration plan

What it does today is in [FEATURES.md](FEATURES.md). Priorities and sizes are explained in the [index](../README.md#how-to-read-a-plan).

App folder: `src/features/inspiration/`.

## Next, in order

1. **INS-F5**, the two tabs. The rest stands on it.
2. **INS-F1** and **INS-F2**, the board and its groups.

## Bugs

None of its own found on 2026-12-25.

## Features

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| INS-F5 | P2 | M | **Two tabs, People and Board.** Today's entries become People, unchanged. A Board entry is a picture, a group, a source and a note | a column for the kind; categories per kind |
| INS-F1 | P2 | M | Board: a wall of pictures at their own shapes, titles only on hover or tap | INS-F5 |
| INS-F2 | P2 | M | Board: groups, such as "UI motion" or "Packaging", with credit to the source | INS-F5 |
| INS-F3 | P3 | M | Board: find by colour, read from the picture in the browser, no model | INS-F1 |
| INS-F4 | P3 | M | People: link each to their books and articles on the site | the shared links table |
| INS-F6 | P3 | S | **Show less at once.** First: the picture and the name. Why the owner likes them opens with the card | the owner agrees; built with this app's look. The rule is *Show what is needed now* in [DESIGN_SYSTEM.md](../../DESIGN_SYSTEM.md#direction) |

## Decisions that bind

**INS-D1: both people and a picture board** (owner, 2026-12-26). The people already here stay; the board is for
design, type, buildings and clothes.

## Where it is going

- **Wardrobe** could draw on clothes; **Projects** on design references.
- **For taste:** Cosmos.so, Are.na, Mymind.

## Where it lives

`src/features/inspiration/`, on the shared collection system in `src/collections/`. Table:
`supabase/schemas/14_inspirations.sql`.
