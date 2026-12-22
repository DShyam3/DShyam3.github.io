# State
Updated 2026-12-22. Branch `claude/finance-five-tabs`, head `7e4d303b`. Finance redesign step 2 is in the working tree and not committed.

## Last closed: Finance redesign, step 2 (Spending), not committed
- Spending has Activity, Review, Budget, Bills, Cash flow and Merchants, plus Between profiles with two or more profiles. Old links open the matching page; the old Year in review link opens Cash flow. Review replaces the By merchant dialog, the Transaction fixes card and the transfer review section.
- Activity can split a money-out payment across categories. The parts must add up to the payment to the penny; the database function checks it again on save.
- Working tree only. Not committed, not pushed, not on hosted.
- Migration `20261222120000_finance_transaction_splits.sql` is applied to the local stack only, not to hosted. It must reach hosted before or with this code, or splitting is not offered.
- Checked on the local stack with made-up data at 375, 1024, 1280 and 1600 px: split, change and remove a split; refund match and undo; transfer mark and undo; add and delete; file several at once; export; search by note; Cash flow links.
- Also clicked through: accepting a guess with R, editing a rule, answering by keyboard in Review, and closing the phone sheet on a half-typed note.
- Reviewed by `reviewer`: the whole change, then the fixes. The second pass found three more, now fixed: two checked in the browser, the refund limit in Review by a test only. `supabase/sql-tests/finance_transaction_splits.sql` passes on the local stack.
- Not checked: the owner's real data; Safari; a real iPhone; saving a statement import through the new page (its window opens); recording a transfer on Between profiles (the page opens).
- The decision is in `REHAUL_HISTORY.md`, 2026-12-22.

## Next
Step 3 of the Finance redesign: Budget carry-over. Steps 3 to 5 and the decision still to confirm are in `REHAUL_PLAN.md`, "Finance redesign — what is left".

## Blockers and owner decisions
- Before step 2 ships: the split migration must reach hosted (`supabase db push --remote`, dry run first).
- Owner to confirm: overspending comes off next month.
- Owner: Supabase's Postgres minor upgrade from the dashboard. Not offered on 2026-12-21; raise again from January 2027 with a fresh copy. Afterwards `supabase link`, then rebuild the local stack.
- Owner: verify the real Boosted Savings balance, sort code and last 4 on same-named manual accounts, and the top merchants on Merchants.
- Owner's yes needed to delete 19 unused Finance PDFs (1.75 MB, same MD5 as payslip PDFs in use). Nothing deleted.
- Owner must supply the employer pension amounts for three hosted payslips this tax year; they are pictures with no employer share.

## Findings
- Open, older than step 2: matching a part refund to the newest payment of a subscription makes its price look lower, on Bills and in Today's price alerts.
- Closed: the blank `/finance` load on the dev server came from the dev server serving two copies of `FinanceSession.tsx` after hot edits, so the page read the wrong context. A build has one copy, so it cannot happen there. A reload clears it.

## Finance step 1, still open
- Not seen with the owner's real data.
- A real iPhone.

## Live sections: open items
- Tools and local stack: `supabase/sql-tests` and the drift check run by hand, not in CI. Older worktrees still say `major_version = 15`.
- Snapshot holdings and import guards (`20261221205705`): nothing run on hosted; the two functions are checked on the local stack only.
- Travel: wheel-zoom feel and Safari trackpad pinch (`gesturechange` not wired); hex zoom, names and the globe untested on Safari, real phones and signed in; the place half of a name is a best match by distance; a signed-in import and saving a link or track not tried live; a bad recorded track falls back to a great-circle route (tests only).
- Watchlist: add-dialog status not seen live; Discover Series fill can reach twelve before later pages are read; Discover live Revert, batch skipping, second-device sync and a physical phone open; home-platform ranking unverified on a real phone.
- TV library: signed-in speed and physical phone behaviour.
- Places: signed-in boarding pass and dark mode; physical phones; signed-in writes.
- Finance names, pension method and quick confirms: saving a change date and confirming a transfer not tried live. Migration `20261221120000` needs `supabase migration up --local` on the local stack.
- Finance people and refunds: Unhide and restoring a dismissed refund not pressed live.
- Finance saves and bank sync: a category set during a real bank sync (tests only); Sync can be pressed again after a profile switch; Cash flow's year review failed once and loaded after a reload.
- Income and payslips: Re-read PDFs not run; a real rate saved and the live alert wording; iOS Safari and the phone drawer; "Use the PDF's values" is for the owner to decide; a short-form job alias is kept as printed.
- Finance Merchants and Subscriptions: "Pays off a card" dialog (tests only); initials-style shop names can read as people; Safari focus ring on the Merchants buttons; two immediate Finance switches each logged one query error, cause unconfirmed.
- Finance cold loading: one `finance_transaction_snapshot` timeout on 2026-12-18, cause untraced; 19 December not checked.
- Connections by age: two page loads within about 20 s can still hit the 3 s wait; a browser without the worker gains nothing; Safari, Firefox and phones untested; on about 1 in 10 fresh Chrome visits one file fails with `net::ERR_FAILED` and the retry loads it.
- Background loading and News: live saves untested under the no-edit instruction; the 2026-12-17 table write is unexplained and unproven.
- Service worker: the in-app browser registration failure is unresolved; iOS Safari, back-swipe and focus, offline edit replay, Travel EXIF upload, live credit score reminder, Money Hub on real devices, dark mode and real save timings are unverified.
- Travel atlas and replay: signed-in replay, real phones and Mac Safari unchecked.

## Checks
| Check | Date | Result |
|---|---|---|
| Finance redesign step 2 | 2026-12-22 | Lint 0, typecheck, 4,224 tests, build, Impeccable on `src/` 0 issues with 3 advisories, split SQL test on the local stack. No edge function changed, so `typecheck:functions` was not run; nor was `ship-check`. |
| Finance redesign step 1 | 2026-12-22 | On top of `582455f1`: lint 0, typecheck, 4,136 tests, build, Impeccable on `src/` 0 issues with 3 advisories. |
