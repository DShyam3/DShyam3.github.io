# Books state
Updated 2027-01-02. What is left is in [PLAN.md](PLAN.md).

## Year in books (BOO-F4): on `main` since 2027-01-02
No book has a finish date yet, so the live page shows only the admin's line until one does. Seen with invented books at 320, 402
and 1440px. Not seen signed in, on a phone or in Safari.

## Order of the shelf and list (SIT-F6): published 2027-01-02
Checks and what is open are in [the site's state](../site/STATE.md).

## Cover flash while scrolling the shelf: fix live 2027-01-01, not confirmed
`main` at `ebb23c67`, [Pages run](https://github.com/DShyam3/DShyam3.github.io/actions/runs/53193035059) passed.
The owner saw a cover behind the spines for a split second on an iPhone. Likely cause: a book turning back hides its cover and lays it
flat at the same moment, and a busy phone may do the second first. A resting cover and its page tops now have no size either, so a
late hide shows nothing. Shown by holding the hide back in Chromium: 39 covers before, none after. The flash itself was never
reproduced: Chromium does not do it, and WebKitGTK here draws 3D wrongly. The owner's iPhone has to confirm it.

## Last closed: covers and details overnight (BOO-F13), live 2026-12-27
`main` at `5d464d6`. `20261227190000_books_nightly_fill` is on hosted, run with `execute_sql` and recorded at its own version. The
function `books-nightly-fill` is deployed as one line importing it from that commit. It runs at 01:35 UTC.

**First run, by hand, 08:11 UTC:** 45 of 45 done in 78 s, none failed. Of 15 books looked up, 7 gained something: 3 covers, 4 page
counts, 6 ISBNs, 1 blurb. 30 more covers were copied. The three new covers were looked at and are the right books. Still missing: 42
covers, 229 page counts.

## Live since 2026-12-27, `main` at `08486fcc`: a rating and a takeaway (BOO-F3)
`20261227220000_books_rating` is on hosted. See [the site's state](../site/STATE.md).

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
