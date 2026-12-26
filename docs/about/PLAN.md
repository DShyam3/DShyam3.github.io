# About (Home) plan

The front door: who the owner is, the CV and timeline, and live facts from the other apps.
What it does today is in [FEATURES.md](FEATURES.md), closed decisions in [HISTORY.md](HISTORY.md).
Priorities and sizes are explained in the [index](../README.md#how-to-read-a-plan).

App folder: `src/features/about/`.

## Next, in order

1. **ABO-B4**, a small privacy fix.
2. **ABO-F1**, the row of what is active now. Most of its data is already on the page.
3. **ABO-B1 to ABO-B3**, small and quick.
4. **ABO-F2** waits for the Today view in [ideas](../ideas/PLAN.md).

## Bugs

Found by reading the code on 2026-12-25. None is fixed.

| ID | Pri | Size | What goes wrong | Where and how |
|---|---|---|---|---|
| ABO-B1 | P3 | S | "Carrying N things" counts every inventory row, wishlist included | `FactCards.tsx:308`, `AboutPage.tsx:107`. Count EDC items that are owned |
| ABO-B2 | P3 | S | "Last finished" shows the book added last, not the one finished last | `FactCards.tsx:133`. Needs a finish date, BOO-F2 |
| ABO-B3 | P3 | S | Pressing Save twice on a role or a degree adds it twice | `ResumeDialogs.tsx:51,162` |
| ABO-B4 | P2 | S | **Privacy.** The names kept to match payslips to a role belong in a private Finance table, not beside the public CV | `src/hooks/useResume.ts`, and Payslips in Finance |

## Features

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| ABO-F1 | P2 | S | One row of now: reading, watching, building, latest city, latest essay | nothing |
| ABO-F2 | P2 | S | For the owner: the next trip and what needs doing today | the Today view |
| ABO-F3 | P3 | S | Edit the About text on the page; it is read-only today | nothing |
| ABO-F4 | P3 | S | A contact and availability block | the owner's words |
| ABO-F6 | P2 | S | **What I did**: two or three lines beside each role in Experience, as a third column where it fits | the owner's words. The edit form already saves a description; the page never shows it |
| ABO-F7 | P3 | S | A pixel or drawn portrait, and an introduction that types itself, with sound only if asked for | the owner's picture |
| ABO-F5 | P3 | M | Tiles for sport, cooking, interiors and robots, each opening what the site already holds | the owner's words and pictures |

## Cleanups

| ID | Size | What |
|---|---|---|
| ABO-C1 | S | The owner's name and "Personal Index" line are written in `AboutPage.tsx` and `public/manifest.webmanifest`; they belong in `src/config/site.json` |
| ABO-C2 | S | `updateExperience` merges stored details and `updateEducation` replaces them. Make both merge |

## Where it is going

- Reads from Travel, Watchlist, Books, Projects, Inventory and Thoughts; keeps no copy.
- Roles from the timeline already feed Finance's Payslips.
- **For taste:** Read.cv, Derek Sivers' "now" page, bento.me.

## Where it lives

`src/features/about/`; the timeline is read through `src/hooks/useResume.ts`, shared with Finance. Table:
`supabase/schemas/18_site_content.sql`.
