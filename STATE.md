# State
Updated 2026-12-23. Branch `claude/gracious-cori-0jlqmk`.

## This round (2026-12-23)
- Phone heatmap: one or two seasons' episode ratings wrap as tiles, up to five across, under 640px; three or more keep the grid at full width. Watched rows the same height as the rest.
- Rating cells no longer overlap on touch screens (five or more seasons; tablets too). With many seasons the grid scrolls sideways, and its E labels scroll away with it. The section follows the 16px spacing step; the rest of the inspector sheet has not been checked against the steps, and still has 12px gaps.
- The tiles are on `main` and live. The overlap and spacing fix is pushed to this branch only: not on `main`, not live.

## Owner decisions waiting
- Investment price source (blocks Net worth).
- Calendar feed: amounts or names only, since anyone with the link can read it.
- Supabase Postgres minor upgrade from the dashboard: not offered 2026-12-21; raise again from January 2027 with a fresh copy, then `supabase link` and rebuild the local stack.

## Public history was rewritten (2026-12-23, owner's yes)
- The owner's real loan, pay and balance figures are out of every version on `main` and the three older GitHub branches. Commit ids from 2026-09-06 on are new, so ids quoted in older documents no longer match.
- **Never pull, merge or push the old history.** Folders made before this still have it. Move your own commits over first: `git fetch origin`, then `git rebase --onto origin/main <last old commit that is not yours>`.
- GitHub still keeps copies in closed pull requests; only its Support can clear those, and the owner has to ask.
- Tests, comments, commit messages and documents use invented figures only.

## Not checked
- A real iPhone or Safari; real data; "What if I spend" pressed live; the pay question and Income filing on real payments; Travel's date picker after its restyle.
- The new heatmap tiles on a real iPhone or in Safari: checked in Chromium phone emulation at 402px, 360px (larger display) and 320px with invented data, not in the real sheet.
- `ship-check` not run: no `floorplan/` folder in this worktree.
- Not run 2026-12-23: `typecheck:functions` (no functions changed, no Deno here); graphify and floorplan (neither their output folders nor the graphify command exist in this container).

## Closed (on origin/main)
- Six Finance pages joined; Plan and Student loan joined. Why: `REHAUL_HISTORY.md`, *Six Finance pages, one app*.
- Previous round, 2026-12-23 (Budgets, Plan, loan, calendars, card look): Budgets Month / Year switch and lines that come round every 1 to 52 weeks; Plan says how far goals sit from what budgets leave; student loan in whole pounds, Plan 2 thresholds held to April 2030 then RPI, course-end prompt; calendar day number in the middle, one card look. Checks green then: lint, typecheck, typecheck:functions, 4,591 tests, build, Impeccable 0 issues (3 advisories).
- Hosted: `20261223200000` (the Budgets round's migration), `20261223123000`, `20261223080000`, `20261222120000` (no payment split yet), `20261221210000`. `merchant-logo-cache` v31; nightly cron (05:20 UTC) has not run yet.

## Still open, carried forward
- Findings: two student loans count each payslip deduction in full against both; a wrong payslip match undone can leave rows as Income until reload; a part refund matched to a subscription's newest payment lowers its shown price.
- Finance review points: an added payment says "added" a second before its save is confirmed; Safe to spend is worked out twice while its card is open; one month helper in three files.
- Finance cold loading: one `finance_transaction_snapshot` timeout on 2026-12-18, cause untraced.
- Finance Merchants: "Pays off a card" dialog tested only; initials-style shop names can read as people; Safari focus ring on Merchants buttons.
- Finance people and refunds: Unhide and restoring a dismissed refund not pressed live. Saves: a category set during a real bank sync is tested only; Sync after a profile switch; Cash flow's year review failed once. Saving a change date and confirming a transfer not tried live.
- Income: Re-read PDFs not run; a real rate not saved; iOS Safari and the phone drawer; "Use the PDF's values" for the owner to decide.
- Migrations: `20261221120000` needs `supabase migration up --local`; `20261221205705` (snapshot holdings, import guards) not run on hosted.
- Owner: verify the real Boosted Savings balance, sort code and last 4 on same-named manual accounts, and the top shops on Shops.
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
| Phone heatmap tiles | 2026-12-23 | Lint 0 errors, 0 warnings; typecheck; 4,593 tests; build; Impeccable 0 issues (3 advisories); reviewer (Opus) read it once, findings fixed |
