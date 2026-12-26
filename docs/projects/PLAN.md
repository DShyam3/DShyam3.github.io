# Projects plan

What has been built, what is being built and what is planned.
What it does today is in [FEATURES.md](FEATURES.md). Priorities and sizes are explained in the [index](../README.md#how-to-read-a-plan).

App folder: `src/features/projects/`.

## Next, in order

1. **Add projects.** The table was empty on 2026-12-25, so the page and Home's card show nothing.
2. **PRO-F1**, the case study.

## Bugs

None of its own found on 2026-12-25.

## Features

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| PRO-F1 | P1 | M | Case study: problem, approach, pictures, what it is made of, what was learned | columns, and room for more than one picture |
| PRO-F2 | P2 | S | Separate links to the code and to the live thing | a column |
| PRO-F3 | P2 | S | Start and finish dates, and an order set by hand | three columns |
| PRO-F4 | P2 | S | Filter by skill; skills as logos | nothing |
| PRO-F5 | P2 | M | A dated log of progress | a table |
| PRO-F7 | P3 | L | A viewer for what a project is made of: drawings, 3D models, point clouds | PRO-F1, and one real file of each |
| PRO-F6 | P3 | M | Last commit and main language from GitHub | a nightly function |
| PRO-F8 | P3 | S | **Show less at once.** First: what is being built now. Finished and planned ones follow, and skills and links open with the project | the owner agrees; built with this app's look. The rule is *Show what is needed now* in [DESIGN_SYSTEM.md](../../DESIGN_SYSTEM.md#direction) |

## Where it is going

- **Home** shows the active one. **Thoughts** can carry the write-up.
- **For taste:** Linear's changelog, Read.cv projects, Emil Kowalski's craft pages.

## Where it lives

`src/features/projects/`, on the shared collection system in `src/collections/`. Table:
`supabase/schemas/21_projects.sql`.
