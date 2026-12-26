# Beliefs plan

A private record of what the owner believes, why, and how it changed.
What it does today is in [FEATURES.md](FEATURES.md). Priorities and sizes are explained in the [index](../README.md#how-to-read-a-plan).

App folder: `src/features/beliefs/`.

## Next, in order

1. The owner picks a look (SIT-F26 in [Site](../site/PLAN.md)). Ideas were offered on 2026-12-26.
2. **BEL-F4**, evidence, once records can link to each other (SIT-F9).

## Bugs

None of its own found on 2026-12-25. Its privacy was checked in the code and held.

## Features

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| BEL-F4 | P2 | M | Evidence: a book, an article, an essay | the shared links table, private |
| BEL-F7 | P3 | S | **Show less at once.** First: the belief in its own words. Why, how sure and earlier wordings open with it. "Look again" shows only when one is due | the owner agrees; built with this app's look. The rule is *Show what is needed now* in [DESIGN_SYSTEM.md](../../DESIGN_SYSTEM.md#direction) |

## Decisions that bind

- Private in the database, not only on the page.
- Never sent to a model or an outside service. That includes search words: they stay out of the address.
- An earlier wording is never changed or deleted by itself. See [HISTORY.md](HISTORY.md).
- A public item never shows that a belief cites it.

## Where it is going

- **For taste:** Ray Dalio's *Principles*, Obsidian.

## Where it lives

`src/features/beliefs/`, on the shared collection system in `src/collections/`. Tables `beliefs` and
`belief_revisions`: `supabase/schemas/16_beliefs.sql`, tested by `supabase/sql-tests/beliefs_wording_history.sql`.
