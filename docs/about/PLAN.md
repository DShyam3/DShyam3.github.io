# About (Home) plan

The front door: who the owner is, the CV and timeline, and live facts from the other apps.
What it does today is in [FEATURES.md](FEATURES.md), closed decisions in [HISTORY.md](HISTORY.md).
Priorities and sizes are explained in the [index](../README.md#how-to-read-a-plan).

App folder: `src/features/about/`.

## Next, in order

1. **The owner's answers**: words for each role (typed into the role's own form), and what ABO-F4, F5 and F7 need.
2. **The look** (SIT-F26 in [the site's plan](../site/PLAN.md#a-look-for-each-app)): suggestions are with the
   owner. The Lately row and the fact cards both show the book being read and the project being built until
   the owner says which keeps them.
3. **ABO-F2** waits for the Today view in [ideas](../ideas/PLAN.md).

## Bugs

None known. The book card can say "Last finished" once books hold a finish date
(`BOO-F2` in [Books](../books/PLAN.md)).

## Features

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| ABO-F2 | P2 | S | For the owner: the next trip and what needs doing today | the Today view |
| ABO-F4 | P3 | S | A contact and availability block | the owner's words |
| ABO-F7 | P3 | S | A pixel or drawn portrait, and an introduction that types itself, with sound only if asked for | the owner's picture |
| ABO-F5 | P3 | M | Tiles for sport, cooking, interiors and robots, each opening what the site already holds | the owner's words and pictures |
| ABO-F8 | P2 | S | **Show less at once.** First: who this is, then Lately. The site index repeats the menu, so it goes below or goes. A book or project shown in Lately is not shown again as a fact card | the owner agrees; built with this app's look. The rule is *Show what is needed now* in [DESIGN_SYSTEM.md](../../DESIGN_SYSTEM.md#direction) |

## Where it is going

- Reads from Travel, Watchlist, Books, Projects, Inventory and Thoughts; keeps no copy.
- Roles from the timeline already feed Finance's Payslips. Nothing private is stored on a role: its row is public.
- **For taste:** Read.cv, Derek Sivers' "now" page, bento.me.

## Where it lives

`src/features/about/`; the timeline is read through `src/hooks/useResume.ts`, shared with Finance. Table:
`supabase/schemas/18_site_content.sql`.

## Not checked

- Real payslips against the private table of names, and a real phone.
- The Lately row waits 30 days before it names a city, counted from the day it went on the map: a longer stay is not caught.
- A save whose answer is lost after it landed can still be added twice when Save is pressed again.
- If the names fail to load, a payslip imported then keeps the employer name printed on it.
