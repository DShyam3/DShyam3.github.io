# State
Updated 2026-12-25. Branch `claude/gracious-cori-0jlqmk`, level with `origin/main`.

## Last closed: every check run, and what it found (on `main` with the owner's yes)
- `check:layout` had gaps: it stopped pressing once a dropdown was open, never opened a width above 820px or the larger display size, and its invented student loan was not one the app reads. It now closes what it opens, names what it could not press, opens 1024px and 1512px too, and takes `-- --larger`.
- On laptops 1180 to 1680px wide, Franchises' "Completion status" covered some of the category pills. The spacing merge caused it; fixed.
- Fixed at the larger size: 18 page and width pairs ran off the side. Cards that split into columns by the window, not by their own room beside the rail, now go by their own room (Watch tonight, Discover, Stats, Year in hours, Calculator, Leave, People).
- Fixed on a phone: month bars in Year in review touch each other so each is easier to press; "Scheduled" and "Stopped watching" no longer cut off; a person's titles no longer slide sideways; Library tabs 44px tall; the highlight behind a chosen tab sits exactly on it.
- Income's People: a person's details sit beside the table from 58rem of room (1512px at the standard size), "To match" and "still out" lines are no longer cut short, and days drop on the narrowest phones so no figure runs over them. Budgets keeps names whole and drops the figure under them.
- The check's invented payments had their signs reversed (money out is positive), so Finance was being checked on the wrong states. Fixed, with people and a part-paid meal added.
- `src/theme/card-spacing.test.ts` also fails a grid with columns on a wide screen and none given for a phone.

## Before that, on `main`
- One spacing on every page: 16px between stacked things and after a hairline, 8px in lists. Rules in `DESIGN_SYSTEM.md`, *Spacing and containers*.
- Simpler Finance cards: the shared pieces are in `next/form.tsx`. Day and hourly rates follow the calendar's tax year; two columns are left unread, no migration.
- Three Finance bugs (`REHAUL_HISTORY.md`, *One deduction, several student loans*), the owner's five pictures, logos the owner can add (`merchant-logo-cache` v32 matches the repo), six Finance pages joined (*Six Finance pages, one app*).
- Hosted: `20261223200000`, `20261223123000`, `20261223080000`, `20261222120000` (no payment split yet), `20261221210000`. Whether the nightly logo cron (05:20 UTC) has run was not looked at.

## Owner decisions waiting
- When to move to the fresh GitHub project.
- Investment price source (blocks Net worth).
- Calendar feed: amounts or names only, since anyone with the link can read it.
- Supabase Postgres minor upgrade from the dashboard: not offered 2026-12-21; raise again from January 2027 with a fresh copy, then `supabase link` and rebuild the local stack.

## Public history was rewritten (2026-12-23, owner's yes)
- The owner's real loan, pay and balance figures are out of every version on `main` and the three older GitHub branches. Commit ids from 2026-09-06 on are new, so ids quoted in older documents no longer match.
- **Never pull, merge or push the old history.** Folders made before this still have it. Move your own commits over first: `git fetch origin`, then `git rebase --onto origin/main <last old commit that is not yours>`.
- The owner plans to replace this GitHub project with a fresh one. Steps and a checked helper are kept off the repo, beside the private backups. Before then the folders with unsaved work move to the new history. Never write an old commit id in this repo.
- Tests, comments, commit messages and documents use invented figures only.

## Not checked
- Anything on a real iPhone or iPad, or in Safari: spacing, the new cards, rating tiles, date boxes, Travel's date picker, the larger size. All seen in Chromium with invented rows, light mode.
- Real accounts and payments: the new cards, a bank-linked account's card, the three Finance bugs, "What if I spend", the pay question and Income filing. No published rule was found for two loans on one plan, so sharing them by balance is an assumption.
- Logos: a real upload to hosted, HEIC pictures.
- The layout check does not see clipped or broken words, or one figure printed over another; look at its pictures. It has no invented hidden people.

## Still open, carried forward
- Layout: the Finished and Library toolbars take three rows on a phone. Review points left alone: hover looks stay after a tap, arrow keys do nothing in the choice pills, the highlight's spring is slower than 300ms (the owner's preset).
- `ship-check` 92 of 100, no blockers: files over 300 lines, two circular imports through `src/collections/inventory.tsx`, console lines in two sync functions. `npm audit`: 4 moderate, one build-time cause in Tailwind 3.4, no fix published.
- Finance review points: an added payment says "added" a second before its save is confirmed; Safe to spend is worked out twice while its card is open; one month helper in three files.
- Finance cold loading: one `finance_transaction_snapshot` timeout on 2026-12-18, cause untraced.
- Finance Merchants: "Pays off a card" dialog tested only; initials-style shop names can read as people; Safari focus ring on Merchants buttons.
- Finance people and refunds: Unhide and restoring a dismissed refund not pressed live. Saves: a category set during a real bank sync is tested only; Sync after a profile switch; Cash flow's year review failed once. Saving a change date and confirming a transfer not tried live.
- Income: Re-read PDFs not run; a real rate not saved; iOS Safari and the phone drawer; "Use the PDF's values" for the owner to decide.
- Migrations: `20261221120000` needs `supabase migration up --local`; `20261221205705` (snapshot holdings, import guards) not run on hosted.
- Owner: verify the real Boosted Savings balance, sort code and last 4 on same-named manual accounts, and the top shops on Shops.
- Bills: two services of one brand, one ending before the other starts, join as one suggestion (the ticks undo it); the `detection_key` comment in `40_finance.sql` still says one key, so correct it with the next migration.
- Tooling: `supabase/sql-tests` and the drift check run by hand, not in CI; older worktrees still say `major_version = 15`.
- Travel: wheel and Safari trackpad pinch; hex zoom, names and globe untested on Safari, phones and signed in; signed-in import and saves not tried; photo heatmap and hosted privacy (8.F); invalid track fallback tested only.
- Watchlist: add-dialog status not seen live; Discover Series fill can reach twelve before later pages; Discover live Revert, batch skip, second device; home-platform ranking on a phone.
- TV library and Places: signed-in speed; boarding pass and dark mode; physical phones.
- Connections, loading and News: a 3 s wait can still be hit on two loads within 20 s; about 1 in 10 fresh Chrome visits fail one file once (`net::ERR_FAILED`, retry loads it); the 2026-12-17 News table write is unexplained.
- Service worker: in-app browser registration failure unresolved; iOS Safari, offline edit replay and real devices unverified.
- Not yet tried: real payslip and broker files through Add; a half or sick day from the new calendar; a statement import; a transfer on Between profiles.

## Next (`REHAUL_PLAN.md`, Finance redesign, in order)
a. Investment prices (8.H): the owner picks the price source.
b. The money calendar feed (`.ics`): the owner decides whether amounts go in.

## Checks
| Check | Date | Result |
|---|---|---|
| Every check, and its fixes | 2026-12-25 | Lint 0 errors, 0 warnings; typecheck; 4,649 tests; build; Impeccable 0 issues (3 advisories); `check:layout` on 47 pages at 5 widths, at both display sizes, 0 faults, Money Hub, and Finance with its payments corrected, checked again after the full run; typecheck:functions and function tests passed in the deploy of `main`, no functions changed since; ship-check, `npm audit`, graphify and floorplan run; review skills (Opus) and reviewer (Opus) twice, findings that matter fixed; the last People and Budgets fixes looked at in pictures, not reviewed again |
