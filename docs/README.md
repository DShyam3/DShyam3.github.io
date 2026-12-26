# Site documents

Every app has one folder here and one folder of code, with the same name. To work on an app, read its
`PLAN.md`; to know what it does, read its `FEATURES.md`.

## Next across the site

The order to start in, 2026-12-26. Books is being built on its own branch; the rest are not started. The apps do not share files, so rows for
different apps can be worked on at the same time.

| # | Do | Why first |
|---|---|---|
| 1 | **SIT-F1** in [Site](site/PLAN.md), one copy of everything | Nothing else protects what has been typed in |
| 2 | **BOO-F1**, **BOO-F2** and the shelf (**BOO-F10**) in [Books](books/PLAN.md), then **REC-F2** cook mode, the map and the cookbook wall in [Recipes](recipes/PLAN.md) | The owner's picks; the cookbook wall uses the same shelf |
| 3 | A review of what exists: what to change, merge or remove, and what each app should look like (**SIT-F26**), and showing less at once (**SIT-F27**) | The owner asked for it before more is built, 2026-12-26 |

The bugs found on 2026-12-25 are fixed and live. A small one left in an app is a B row in its plan.

Then the features, in the order they pay back:

| Size | Do |
|---|---|
| Small | **REC-F1** servings and times, **ART-F1** paste a link and **ART-F2** unread and read, **LIN-F1** duplicate warning, **FIN-F1 to FIN-F3** three warnings on Today, **WAT-F1** mark the next episode |
| Medium | **INV-F2** warranty dates and **INV-F3** cost per use |
| Large | **WAT-F3** rewatches, **FIN-F6** investment prices, then a new app from [ideas](ideas/PLAN.md) |

**Waiting on the owner:** the questions under *Owner decides* in [Finance](finance/PLAN.md) and
[Watchlist](watchlist/PLAN.md).

## The apps

| App | What it does | What is next | Also | Code |
|---|---|---|---|---|
| About (Home) | [features](about/FEATURES.md) | [plan](about/PLAN.md) | [history](about/HISTORY.md) | `src/features/about/` |
| Projects | [features](projects/FEATURES.md) | [plan](projects/PLAN.md) | | `src/features/projects/` |
| Finance (private) | [features](finance/FEATURES.md) | [plan](finance/PLAN.md) | [state](finance/STATE.md), [history](finance/HISTORY.md), [blueprint](finance/BLUEPRINT.md) | `src/features/finance/`, `src/lib/finance/` |
| Travel | [features](travel/FEATURES.md) | [plan](travel/PLAN.md) | [state](travel/STATE.md), [history](travel/HISTORY.md), [blueprint](travel/BLUEPRINT.md) | `src/features/travel/` |
| News | [features](news/FEATURES.md) | [plan](news/PLAN.md) | [history](news/HISTORY.md) | `src/features/news/` |
| Inventory | [features](inventory/FEATURES.md) | [plan](inventory/PLAN.md) | [history](inventory/HISTORY.md) | `src/features/inventory/` |
| Links | [features](links/FEATURES.md) | [plan](links/PLAN.md) | [history](links/HISTORY.md) | `src/features/links/` |
| Books | [features](books/FEATURES.md) | [plan](books/PLAN.md) | | `src/features/books/` |
| Articles | [features](articles/FEATURES.md) | [plan](articles/PLAN.md) | | `src/features/articles/` |
| Inspiration | [features](inspiration/FEATURES.md) | [plan](inspiration/PLAN.md) | | `src/features/inspiration/` |
| Photos | [features](photos/FEATURES.md) | [plan](photos/PLAN.md) | | `src/features/photos/` |
| Recipes | [features](recipes/FEATURES.md) | [plan](recipes/PLAN.md) | [history](recipes/HISTORY.md) | `src/features/recipes/` |
| Beliefs (private, public one by one) | [features](beliefs/FEATURES.md) | [plan](beliefs/PLAN.md) | [state](beliefs/STATE.md), [history](beliefs/HISTORY.md) | `src/features/beliefs/` |
| Thoughts, with Money Hub and A year in hours | [features](thoughts/FEATURES.md) | [plan](thoughts/PLAN.md) | [history](thoughts/HISTORY.md), [Money Hub](thoughts/MONEY_HUB.md) | `src/features/thoughts/` |
| Watchlist | [features](watchlist/FEATURES.md) | [plan](watchlist/PLAN.md) | [state](watchlist/STATE.md), [history](watchlist/HISTORY.md) | `src/features/watchlist/` |
| Dev Status (private) | [features](dev/FEATURES.md) | [plan](dev/PLAN.md) | [history](dev/HISTORY.md), [log export](dev/OBSERVABILITY.md) | `src/features/dev/` |
| **Site**: what they all share | [features](site/FEATURES.md) | [plan](site/PLAN.md) | [state](site/STATE.md), [history](site/HISTORY.md) | `src/components/`, `src/collections/`, `src/apps/` |
| **Ideas**: apps not started | | [plan](ideas/PLAN.md) | | |

Old proposals are in [archive](archive/README.md). They are not instructions.

## How to read a plan

Each item has an **ID** that never changes and is never used twice: three letters for the app, then **B** for a
bug, **F** a feature, **C** a cleanup, **D** a decision. To start one, give an agent the ID.

- **P1**: loses or shows wrong data, leaks something private, or is the feature that makes the app worth
  opening. **P2**: worth doing next. **P3**: when passing.
- **S**: about one sitting and few files. **M**: several files, or a new table. **L**: its own project.
- **Suspected**: read in the code, not proved. Check it before fixing it.

File paths in a plan are inside the app's folder unless they start with `src/` or `supabase/`. Line numbers
are from 2026-12-26 and drift; the names beside them do not.

The bugs came from reading the code on 2026-12-25, seven agents, a few apps each. The P1 bugs were read a
second time against the code. Nothing was pressed in a browser to prove them.

## When something is finished

Delete its row from the plan, say what the app now does in `FEATURES.md`, and write in `HISTORY.md` only if a
decision was closed. The full rule is in [AGENTS.md](../AGENTS.md), *Where a finished item goes*.

## Adding an app

`src/apps/_template/README.md` has the steps. It needs a folder in `src/features/`, a row above, and
`docs/<id>/FEATURES.md` and `PLAN.md`; a test fails without them.
