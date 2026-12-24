# State
Updated 2026-12-23. Branch `claude/gracious-cori-0jlqmk`.

## Last closed: one spacing on every page (working branch only, NOT on `main`; the owner has not seen it)
- 16px between stacked things and after a hairline, 8px in lists, in every app. `src/theme/card-spacing.test.ts` now fails 12px between stacked things and any 20px step, and it runs before each deploy.
- `npm run check:layout` opens every page at 402px, 320px and 820px (an upright iPad) with invented rows and fails on overlaps and on anything wider than the screen. By hand, not in CI: it needs Playwright.
- Fixed on a phone: Watchlist tabs on one row, two posters across from 320px, the franchise card's strip, the week's days at 320px, the Year in review and Facts charts running off the screen, the Year in hours bar cut short, "Add another" on Budgets over the row above, Leave preferences scrolling sideways, Dev's alerts running off a 320px screen. On an upright iPad: Finance's add button over the search bar, the Franchises toolbar running off the screen.
- Open: the Finished and Library toolbars still take three rows on a phone; the Library views wrap at the larger display size.

## Before it, on `main`, 2026-12-23
- Three Finance bugs: a loan deduction is divided between several student loans, a part refund no longer lowers a subscription's price, and an undone payslip match puts its category back. Why: `REHAUL_HISTORY.md`, *One deduction, several student loans*.
- The owner's five pictures: one bill suggestion per subscription, one bill card, Today asks about the last 14 days only, sums on one line at iPad widths, date boxes inside their card.
- Logos the owner can add, from Review's No logo list. `merchant-logo-cache` v32 is on hosted and matches the repo. Not tried: a real upload to hosted, HEIC pictures.
- Watchlist rating cells no longer overlap on touch screens; with many seasons the grid scrolls sideways and its E labels scroll away with it.
- Six Finance pages joined; Plan and Student loan joined. Why: `REHAUL_HISTORY.md`, *Six Finance pages, one app*.
- Hosted: `20261223200000`, `20261223123000`, `20261223080000`, `20261222120000` (no payment split yet), `20261221210000`. Nightly logo cron (05:20 UTC) has not run yet.

## Owner decisions waiting
- Investment price source (blocks Net worth).
- Calendar feed: amounts or names only, since anyone with the link can read it.
- Supabase Postgres minor upgrade from the dashboard: not offered 2026-12-21; raise again from January 2027 with a fresh copy, then `supabase link` and rebuild the local stack.

## Public history was rewritten (2026-12-23, owner's yes)
- The owner's real loan, pay and balance figures are out of every version on `main` and the three older GitHub branches. Commit ids from 2026-09-06 on are new, so ids quoted in older documents no longer match.
- **Never pull, merge or push the old history.** Folders made before this still have it. Move your own commits over first: `git fetch origin`, then `git rebase --onto origin/main <last old commit that is not yours>`.
- GitHub still opens old commits by their address, and keeps closed pull requests 2 to 13; only its Support can clear those, and the owner has to ask. Never write an old commit id down here.
- Tests, comments, commit messages and documents use invented figures only.

## Not checked
- The spacing change on a real iPhone, in Safari, at the larger display size, or a real iPad. The layout check stops after 20 seconds of pressing on a page: 13 long pages were not pressed to the end.
- The three Finance bugs on the owner's real rows; the Student loan page was opened at phone size with two made-up loans and a stand-in backend. No published rule was found for two loans on one plan, so sharing them by balance is an assumption.
- The pictures round on the owner's real payments, a real iPhone or iPad; the bill card inside Safari itself.
- A real iPhone or Safari; real data; "What if I spend" pressed live; the pay question and Income filing on real payments; Travel's date picker after its restyle.
- The new heatmap tiles on a real iPhone or in Safari: checked in Chromium phone emulation at 402px, 360px (larger display) and 320px with invented data, and in the real sheet with a made-up series and a stand-in backend.
- `ship-check` not run: no `floorplan/` folder in this worktree.

## Still open, carried forward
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
a. Simpler inner cards, tax settings first.
b. Investment prices (8.H): the owner picks the price source.
c. The money calendar feed (`.ics`): the owner decides whether amounts go in.

## Checks
| Check | Date | Result |
|---|---|---|
| One spacing on every page | 2026-12-23 | Lint 0 errors, 0 warnings; typecheck; 4,645 tests; build; Impeccable 0 issues (3 advisories); `check:layout` on 47 pages at 3 widths; reviewer (Opus) twice, findings fixed, last fixes not reviewed again; typecheck:functions not run (no Deno, no functions changed); ship-check, graphify and floorplan not run |
| Three Finance bugs | 2026-12-23 | Lint 0 errors, 0 warnings; typecheck; 4,643 tests; build; Impeccable 0 issues (3 advisories); reviewer (Opus) read it once, 9 findings, 7 fixed and 2 kept as known limits, fixes not reviewed again; typecheck:functions not run (no functions changed) |
