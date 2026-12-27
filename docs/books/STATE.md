# Books state
Updated 2026-12-27. What is left is in [PLAN.md](PLAN.md).

## Last closed: covers and details overnight (BOO-F13)
On `claude/build-books`, pushed. **Not merged, not live: no migration applied, no function deployed.** The shelf, ISBN and
progress (BOO-F1, F2, F10, F12) have been live since 2026-12-27, `main` at `56d0c86`.

## Publish in this order
1. `20261227190000_books_nightly_fill.sql`: a column, two tables, two functions, a bucket and the job at 01:35 UTC. The
   site that is live now keeps working.
2. The function `books-nightly-fill`. If 01:35 passes between 1 and 2, that run is refused and Dev says it failed.
3. The site. **It needs 1 first:** without `cover_path` neither Books nor Home's Lately row can read a book.
4. Press Run beside "Book covers and details" in Dev, look at a few of the books it filled, and only then leave it to
   the nights.

## What to expect
At most 15 books looked up and 30 covers copied a night. Of 233 books that is about 16 nights for the details and about a
week for the covers; Run can be pressed again after five minutes. Books by "Various", and covers kept on hosts other
than Open Library and Google Books, are left as they are.

## Shared files changed
- `src/features/dev/`: the job's name, which app its tables belong to, and when the catalogue is asked.
- `src/integrations/supabase/types.ts`: one column, by hand. The two new tables are not in it: the site reads neither.
- `package.json`: the function's tests in `test:functions`.
- The matching rule and the ISBN reader moved to `supabase/functions/_shared/`. The rule is stricter: volumes, two
  different subtitles and initials now have to agree. `scripts/backfill-books.mjs` uses it as well.

## Known limits
- A cover removed on purpose is looked for again after a month.
- A tab left open since before a change elsewhere can still write its own: Start today on a book started on another
  device sets today's date.

## Not checked
- **Open Library itself.** It is blocked in the container, so its answers were written from how it is known to answer.
  The names of its fields, and the Internet Archive hosts its covers come from (`*.us.archive.org`, `*.ca.archive.org`),
  need the first run: a cover led anywhere else is logged as "led off the list of hosts" and tried again in three days.
- The function has not run as a whole. Its parts have, under test, with a stand-in catalogue and store.
- A real phone or tablet, and Safari. A live ISBN lookup from the site.
- graphify, floorplan and the Supabase command line are not installed here, so neither graph was refreshed.

## Checks
| What | Result, 2026-12-27 |
|---|---|
| Lint, typecheck, build, Impeccable | 0 errors and 0 warnings; pass; pass; 0 issues. 5,044 site tests pass |
| Function | 27 tests pass; its type check, entry file included, passes in CI at `c677ab1` |
| Database | On a throwaway Postgres 16 with stand-ins for cron, net and storage: the migration gives the same tables, rules and grants as the schema files; the SQL test passes |
| `check:layout -- /books` and `-- /dev` | 0 faults; Books at both display sizes, Dev at the standard one |
| Our copy, a dead copy, both dead | In Chromium: the copy, the old address, cloth |
| Review (Opus) | 9 findings, all fixed, not reviewed again |
