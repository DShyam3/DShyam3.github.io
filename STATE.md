# State
Updated 2026-12-23. Branch `claude/gracious-cori-0jlqmk`.

## Last closed: the owner's five pictures (on `main`)
- Bills: one suggestion per subscription however the bank names it; Link and "Same as…"; one bill card for add and edit that asks four things. No migration: `detection_key` may now hold a list.
- Today: asks only about payments from the last 14 days; older ones are one line.
- Investments and every `Tile`: a sum stays on one line at iPad widths.
- iPhone and iPad: date boxes stay inside their card (checked in Safari in the simulator on a small test page); buttons drawn taller than 44px keep their height.

## Also 2026-12-23: logos the owner can add (on `main`)
- Payments from an About page employer or school wear its logo (`payerLogo`). Review has a No logo list: Add logo, or tick shops and copy a prompt for any agent. Added pictures go in `merchant-logos/own/`, their rows marked `owner`.
- `merchant-logo-cache` v32 is on hosted and matches the repo. Run once by hand there: it kept a test `owner` row, since removed, and every logo.
- Checked in a browser with a made-up ledger and a stand-in backend. Not tried: a real upload to hosted, an iPhone, HEIC pictures.

## Also 2026-12-23: Watchlist episode ratings (on `main` with the owner's yes)
- On a phone one or two seasons are tiles, up to five across; three or more keep the grid at full width.
- Rating cells no longer overlap on touch screens. With many seasons the grid scrolls sideways, and its E labels scroll away with it.
- The spacing guide has a 4px step and *Packed grids*, and the whole inspector sheet follows the 16px step. On a phone its creator and cast names sit three across. This last part is on `claude/gracious-cori-0jlqmk` only: not on `main`, not live.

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
- The pictures round on the owner's real payments, a real iPhone or iPad; the bill card inside Safari itself.
- A real iPhone or Safari; real data; "What if I spend" pressed live; the pay question and Income filing on real payments; Travel's date picker after its restyle.
- The new heatmap tiles on a real iPhone or in Safari: checked in Chromium phone emulation at 402px, 360px (larger display) and 320px with invented data, and in the real sheet with a made-up series and a stand-in backend.
- `ship-check` not run: no `floorplan/` folder in this worktree.

## Closed (on origin/main)
- Six Finance pages joined; Plan and Student loan joined. Why: `REHAUL_HISTORY.md`, *Six Finance pages, one app*.
- Hosted: `20261223200000` (the Budgets round's migration), `20261223123000`, `20261223080000`, `20261222120000` (no payment split yet), `20261221210000`. Nightly logo cron (05:20 UTC) has not run yet.

## Still open, carried forward
- Findings: two student loans count each payslip deduction in full against both; a wrong payslip match undone can leave rows as Income until reload; a part refund matched to a subscription's newest payment lowers its shown price.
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
| Pictures round: bills, Today, tiles, touch sizes | 2026-12-23 | Lint 0 errors, 0 warnings; typecheck; typecheck:functions; 4,625 tests; build; Impeccable 0 issues (3 advisories); reviewer (Opus) read it once, 4 wrong-figure cases and the rest fixed, fixes not reviewed again |
| Watchlist episode ratings, merged with the pictures round | 2026-12-23 | Lint 0 errors, 0 warnings; typecheck; 4,626 tests; build; Impeccable 0 issues (3 advisories); reviewer (Opus) read each half once, findings fixed; typecheck:functions not run (no Deno, no functions changed) |
