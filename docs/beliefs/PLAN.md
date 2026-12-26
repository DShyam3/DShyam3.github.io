# Beliefs plan

A private record of what the owner believes, why, and how it changed.
What it does today is in [FEATURES.md](FEATURES.md). Priorities and sizes are explained in the [index](../README.md#how-to-read-a-plan).

App folder: `src/features/beliefs/`.

## Next, in order

1. **BEL-F1**, the change log. Without it the page is a list of statements.
2. **BEL-F2**, why.

## Bugs

None of its own found on 2026-12-25. Its privacy was checked in the code and held.

## Features

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| BEL-F1 | P1 | M | Keep each earlier wording with its date and what changed it | `belief_revisions`, private like the table |
| BEL-F2 | P1 | S | Why it is believed | a column |
| BEL-F3 | P2 | S | How sure: exploring, working, firm | a column |
| BEL-F4 | P2 | M | Evidence: a book, an article, an essay | the shared links table, private |
| BEL-F5 | P2 | S | "Look again at three older ones", every few months | BEL-F1 |
| BEL-F6 | P2 | S | Search on the page. Never in the public search | nothing |

## Cleanups

| ID | Size | What |
|---|---|---|
| BEL-C1 | S | `renderDetail` in `beliefs.tsx` never runs |

## Decisions that bind

- Private in the database, not only on the page.
- Never sent to a model or an outside service.
- A public item never shows that a belief cites it.

## Where it is going

- **For taste:** Ray Dalio's *Principles*, Obsidian.

## Where it lives

`src/features/beliefs/`, on the shared collection system in `src/collections/`. Table:
`supabase/schemas/16_beliefs.sql`.
