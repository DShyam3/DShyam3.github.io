# State
Updated 2026-12-22. Finance redesign step 1 went to `main` with the commit that carries this file, from branch `claude/finance-five-tabs`.

## Last closed: Finance redesign, step 1
- Five menu sections (Today, Spending, Income & tax, Net worth, Plan) with their sub tabs; old links still open their pages; the banner that repeated on each page is gone; below 1024px the five sections are a bottom bar. Today replaces the Dashboard: Ask bar, Safe to spend with its pacing chart, Needs you, four figures, Coming up, What changed, Recent payments, Net worth.
- Clicked through on the local stack, signed in with made-up data, at 375 px and desktop, light and dark: ticking and undoing a bill, Hide and the fixes link in Needs you, and Today with lists that did not load.
- Reviewed twice by `reviewer`: the whole change, then the fixes. Everything found is fixed; the second round's fixes have tests and have not been reviewed again.
- Checks: see the table below.
- Open for step 1:
  - Not seen with the owner's real data.
  - Impeccable's page scan could not sign in, so it saw only the home page.
  - A real iPhone.
  - Once on the dev server, a load of `/finance` stayed blank with no error. Not in 12 more dev loads or 5 loads of the built version. Cause unknown; `/finance/income/people` did the same once before this step.

## Next
Step 2 of the Finance redesign: Spending, with splitting a payment. Steps 2 to 5 and the two decisions still to confirm are in `REHAUL_PLAN.md`, "Finance redesign — what is left".

## Blockers and owner decisions
- Owner to confirm: overspending comes off next month; parts of a split are never transfers.
- Owner: Supabase's Postgres minor upgrade from the dashboard. Not offered on 2026-12-21; raise again from January 2027 with a fresh copy. Afterwards `supabase link`, then rebuild the local stack.
- Owner: verify the real Boosted Savings balance, sort code and last 4 on same-named manual accounts, and the top merchants in By merchant.
- Owner's yes needed to delete 19 unused Finance PDFs (1.75 MB, same MD5 as payslip PDFs in use). Nothing deleted.
- Owner must supply the employer pension amounts for three hosted payslips this tax year; they are pictures with no employer share.

## Live sections: open items
- Tools and local stack: `supabase/sql-tests` and the drift check run by hand, not in CI. Older worktrees still say `major_version = 15`.
- Snapshot holdings and import guards (`20261221205705`): nothing run on hosted; the two functions are checked on the local stack only.
- Travel: wheel-zoom feel and Safari trackpad pinch (`gesturechange` not wired); hex zoom, names and the globe untested on Safari, real phones and signed in; the place half of a name is a best match by distance; a signed-in import and saving a link or track not tried live; a bad recorded track falls back to a great-circle route (tests only).
- Watchlist: add-dialog status not seen live; Discover Series fill can reach twelve before later pages are read; Discover live Revert, batch skipping, second-device sync and a physical phone open; home-platform ranking unverified on a real phone.
- TV library: signed-in speed and physical phone behaviour.
- Places: signed-in boarding pass and dark mode; physical phones; signed-in writes.
- Finance names, pension method and quick confirms: saving a change date and confirming a transfer not tried live. Migration `20261221120000` needs `supabase migration up --local` on the local stack.
- Finance people and refunds: Unhide and restoring a dismissed refund not pressed live; `/finance/income/people` blank once on the dev server, cause unproven.
- Finance saves and bank sync: a category set during a real bank sync (tests only); Sync can be pressed again after a profile switch; Year in review failed once and loaded after a reload.
- Income and payslips: Re-read PDFs not run; a real rate saved and the live alert wording; iOS Safari and the phone drawer; "Use the PDF's values" is for the owner to decide; a short-form job alias is kept as printed.
- Finance Merchants and Subscriptions: "Pays off a card" dialog (tests only); initials-style shop names can read as people; "Unused for N months" has no usage signal; Safari focus ring on the Merchants buttons; two immediate Finance switches each logged one query error, cause unconfirmed.
- Finance cold loading: one `finance_transaction_snapshot` timeout on 2026-12-18, cause untraced; 19 December not checked.
- Connections by age: two page loads within about 20 s can still hit the 3 s wait; a browser without the worker gains nothing; Safari, Firefox and phones untested; on about 1 in 10 fresh Chrome visits one file fails with `net::ERR_FAILED` and the retry loads it.
- Background loading and News: live saves untested under the no-edit instruction; the 2026-12-17 table write is unexplained and unproven.
- Service worker: the in-app browser registration failure is unresolved; iOS Safari, back-swipe and focus, offline edit replay, Travel EXIF upload, live credit score reminder, Money Hub on real devices, dark mode and real save timings are unverified.
- Travel atlas and replay: signed-in replay, real phones and Mac Safari unchecked.

## Checks
| Check | Date | Result |
|---|---|---|
| Finance redesign step 1 | 2026-12-22 | On top of `582455f1`: lint 0, typecheck, 4,136 tests, build, Impeccable on `src/` 0 issues with 3 advisories. |
