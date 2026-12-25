# State

A session reads the state of the app it works on and rewrites only that one. This index binds every chat.

| App | State | Plan |
|---|---|---|
| Finance | [docs/finance/STATE.md](docs/finance/STATE.md) | [docs/finance/PLAN.md](docs/finance/PLAN.md) |
| Watchlist | [docs/watchlist/STATE.md](docs/watchlist/STATE.md) | [docs/watchlist/PLAN.md](docs/watchlist/PLAN.md) |
| Travel | [docs/travel/STATE.md](docs/travel/STATE.md) | [docs/travel/PLAN.md](docs/travel/PLAN.md) |
| Everything else | [docs/site/STATE.md](docs/site/STATE.md) | [docs/site/PLAN.md](docs/site/PLAN.md) |

## Public history was rewritten (2026-12-23, owner's yes)
- The owner's real loan, pay and balance figures are out of every version on `main` and the three older GitHub branches. Commit ids from 2026-09-06 on are new, so ids quoted in older documents no longer match.
- **Never pull, merge or push the old history.** Folders made before this still have it. Move your own commits over first: `git fetch origin`, then `git rebase --onto origin/main <last old commit that is not yours>`.
- The owner plans to replace this GitHub project with a fresh one. Steps and a checked helper are kept off the repo, beside the private backups. Before then the folders with unsaved work move to the new history. Never write an old commit id in this repo.
- Tests, comments, commit messages and documents use invented figures only.

## Owner decisions waiting
- When to move to the fresh GitHub project.
- Supabase Postgres minor upgrade from the dashboard: not offered 2026-12-21; raise again from January 2027 with a fresh copy, then `supabase link` and rebuild the local stack.
