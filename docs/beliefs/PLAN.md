# Beliefs plan

A record of what the owner believes, why, and how it changed.
What it does today is in [FEATURES.md](FEATURES.md). Priorities and sizes are explained in the [index](../README.md#how-to-read-a-plan).

App folder: `src/features/beliefs/`.

## Next, in order

1. **BEL-F4**, evidence, once records can link to each other (SIT-F9).

## Bugs

None of its own found on 2026-12-25. Its privacy was checked in the code and held.

## Features

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| BEL-F4 | P2 | M | Evidence: a book, an article, an essay | the shared links table, private |

## Cleanups

| ID | Size | What |
|---|---|---|
| BEL-C2 | S | Home counts the collections a visitor can open (`openCollections` in `AboutPage.tsx`) without Beliefs, which they now can |

## Decisions that bind

- Private until the owner makes one public, in the database and not only on the page. Visitors get the columns named
  in the grant in `16_beliefs.sql` and no others: never a date, an earlier version or a note.
- Never sent to a model or an outside service. That includes search words: they stay out of the address.
- An earlier wording is never changed or deleted by itself. See [HISTORY.md](HISTORY.md).
- A public item never shows that a belief cites it.

## Where it is going

- **For taste:** Ray Dalio's *Principles*, Obsidian.

## Where it lives

`src/features/beliefs/`, on the shared collection system in `src/collections/`. Tables `beliefs` and
`belief_revisions`: `supabase/schemas/16_beliefs.sql`, tested by `supabase/sql-tests/beliefs_wording_history.sql`.
