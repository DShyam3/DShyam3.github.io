# Books state
Updated 2026-12-27. What is left is in [PLAN.md](PLAN.md).

## Last closed: covers and details overnight (BOO-F13), live 2026-12-27
`main` at `5d464d6`. `20261227190000_books_nightly_fill` is on hosted, run with `execute_sql` and recorded at its own version. The
function `books-nightly-fill` is deployed as one line importing it from that commit. It runs at 01:35 UTC.

**First run, by hand, 08:11 UTC:** 45 of 45 done in 78 s, none failed. Of 15 books looked up, 7 gained something: 3 covers, 4 page
counts, 6 ISBNs, 1 blurb. 30 more covers were copied. The three new covers were looked at and are the right books. Still missing: 42
covers, 229 page counts.

## Built, not live: a rating and a takeaway (BOO-F3)
On the branch only. `20261227220000_books_rating.sql` is not on hosted and must be before `main` moves, or Books cannot load. See [the site's state](../site/STATE.md).

## Known limits
- The match is strict on purpose, so a title typed a little differently, or several editions with different subtitles, is left
  empty. On the first run 8 of 15 books gained nothing. BOO-F14 is the way to more.
- Among the books already there: Good To Great's blurb describes its companion booklet, and The E Myth and Tao Te Ching show a
  title page and a Spanish edition. The two covers were there before the job; whether the blurb was is not known. Owner's to change.
- A cover removed on purpose is looked for again after a month.
- A tab left open since before a change elsewhere can still write its own: Start today on a book started on another
  device sets today's date.

## Not checked
- The first run started by the schedule itself: the night of 2026-12-28.
- A real phone or tablet, and Safari. A live ISBN lookup from the site.
- graphify, floorplan and the Supabase command line are not installed here, so neither graph was refreshed.

## Checks
| What | Result, 2026-12-27 |
|---|---|
| Lint, typecheck, build, Impeccable | 0 errors and 0 warnings; pass; pass; 0 issues. 5,050 site tests pass, joined |
| Function | 27 tests pass; its type check, entry file included, passes in CI at `5d464d6` |
| Database | On a throwaway Postgres 16 with stand-ins for cron, net and storage: the migration gives the same tables, rules and grants as the schema files; the SQL test passes |
| `check:layout -- /books` and `-- /dev` | 0 faults; Books at both display sizes, Dev at the standard one |
| Our copy, a dead copy, both dead | In Chromium: the copy, the old address, cloth |
| Review (Opus) | 9 findings, all fixed, not reviewed again |
