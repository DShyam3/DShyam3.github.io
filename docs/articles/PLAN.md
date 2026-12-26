# Articles plan

A read-later queue and a lasting list of the best pieces.
What it does today is in [FEATURES.md](FEATURES.md). Priorities and sizes are explained in the [index](../README.md#how-to-read-a-plan).

App folder: `src/features/articles/`.

## Next, in order

1. **ART-F1**, paste a link and the form fills itself, as Links and Recipes do.
2. **ART-F2**, unread, reading, finished, starred.
3. **ART-F3**, reading time.

## Bugs

None of its own found on 2026-12-25. The shared form's bugs are in the [site plan](../site/PLAN.md).

## Features

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| ART-F1 | P1 | S | Fill title, author, picture and site from a pasted link | reuse `links-metadata` |
| ART-F2 | P1 | S | Unread, reading, finished, starred, with the day finished | `status`, `finished_on` |
| ART-F3 | P2 | S | Reading time from the page's word count | ART-F1 |
| ART-F4 | P2 | M | Up to three highlights and a one-line takeaway | two columns |
| ART-F5 | P2 | M | Save in one tap from the phone or browser, through `/articles?url=` | ART-F1 |
| ART-F6 | P2 | L | Keep the text, private, so it outlives the page | shared with LIN-F7 |
| ART-F7 | P3 | S | Save from News | NEW-F1 |
| ART-F8 | P3 | S | **Show less at once.** First: what is unread. Finished ones wait behind the filter, and notes open with the article | the owner agrees; built with this app's look. The rule is *Show what is needed now* in [DESIGN_SYSTEM.md](../../DESIGN_SYSTEM.md#direction) |

## Decisions that bind

- A kept copy of someone else's text is for the owner only, never public.

## Where it is going

- **News** feeds it. **Thoughts** and **Beliefs** cite from it.
- **For taste:** Readwise Reader, Matter, Curius.

## Where it lives

`src/features/articles/`, on the shared collection system in `src/collections/`. Table:
`supabase/schemas/12_articles.sql`.
