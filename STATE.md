# State
Updated 2026-12-23. Branch `claude/finance-five-tabs`. Pushed to `main`.

## Last closed: six Finance pages rebuilt (on `main`)
- Budgets, Plan, Accounts by bank, Credit reports, Memberships and Student loan, all option A. Why each is as it is: `REHAUL_HISTORY.md`, *Six Finance pages, one app*.
- Every list opens through `OpenRow`. Plan is one page (`next/plan/PlanPage.tsx`); old Goals, Forecast, What if and Retirement links open it at that part. `goal-plan.ts` is the one sum for a goal's date on Plan, Today and the goal's card.
- `20261223123000_finance_membership_renewal_date.sql` is on hosted: `finance_memberships.renews_on`, empty until the owner types dates.
- Hosted data, on the owner's word: the missing employer pension on three payslips this tax year is filled in; one of the three is worked out from the employee amount.
- Seen in the running app with made-up data only (since deleted): 320 to 1920px, light and dark. Saved locally: a balance, a score, a renewal date, a goal's amount, a loan rate, a loan balance. "What if I spend" was not pressed in the running app (tests only).
## Closed before it (on `main`)
- Phone review: site colours are back, pay goes by the bank (`pay-received.ts`), one set of calendar parts. Spending on one page with budget carry-over (`budget-carry.ts`; every budget save goes through `datedBudget`).
## Travel release
- Hosted planner migration `20261221210000` applied. Read-only checks confirmed the migration record and policies in `pg_policies`. Both tables require admin and owner access and deny anonymous access.
- Local demo checks covered Notes review, pinning at 375 px, scheduling, preview, custom packing, an Inventory camera and signed-in ferry replay. Cross-tab sign-out closed journey details and hid private layers and Planner, including on a static build. Demo records removed.
- Synthetic JPEG passed EXIF extraction. File selection expired. Verify real-file heatmap, hosted privacy and metadata removal (plan 8.F). No personal photos or notes imported.
- iPhone Safari Simulator covered pinch and labels. Check wheel, Mac Safari trackpad gestures, physical phones, signed-in import and link or track saves live. Fast zoom can outrun tiles. Nearby labels depend on coverage and can miss on coasts. Invalid track fallback has test coverage only.
## Finance logos (on `main`)
- One rounded-square mark across Finance (`MARK_SHAPE`); own transfers wear the bank's logo (`payee-mark.ts`, `usePaymentBank`). The calendar uses them.
- `merchant-logo-cache` v31 is on hosted and matches the repo: Brandfetch, then the App Store, then the site icon. 262 of the ledger's 264 recognised brands have a logo; the other two had none anywhere and show initials.
- Cron job `merchant-logo-nightly` runs it at 05:20 UTC (migration `20261223080000` recorded on hosted). Its request was run by hand; no nightly run has happened yet.
- All 153 new logos were looked at on 2026-12-23. Three were the wrong picture and are no longer named in the directory; one, a restaurant chain's, is plausible but unconfirmed.
## Live since 2026-12-22, still open
- `20261222120000_finance_transaction_splits.sql` is on hosted since 2026-12-23 and matches the local stack; no payment has been split there yet.
- Small review points left: an added payment says "added" up to a second before its save is confirmed (a failed save then says so); Safe to spend is worked out a second time while its card is open; one month helper exists in three files.

## Next
`REHAUL_PLAN.md`, *Finance redesign — what is left*: investment prices, the calendar feed, the card look for the rest of the site, one monthly amount for a goal. Only the card look needs no answer from the owner first.

## Blockers and owner decisions
- Owner to pick the price source for investments (blocks Net worth).
- Owner: Supabase's Postgres minor upgrade from the dashboard. Not offered on 2026-12-21; raise again from January 2027 with a fresh copy. Afterwards `supabase link`, then rebuild the local stack.
- Owner: verify the real Boosted Savings balance, sort code and last 4 on same-named manual accounts, and the top shops on Shops.
- Owner: calendar feed with amounts or names only; a live database change to join a goal's amount to Put away.
## Not checked
- Any of the new Finance pages with the owner's real data, in Safari, or on a real iPhone. The pay question and Income filing on real payments, and Travel's date picker after its restyle.
- Real payslip and broker files through Add; a half day or sick day saved from the new calendar; a statement import saved through Add; recording a transfer on Between profiles.
- `ship-check`. No `floorplan/` folder in this worktree, so its refresh was not run.

## Findings
- With two student loans each payslip deduction counts in full against both (older than the rebuild).
- After a wrong payslip match is undone, that payer's rows can stay shown as Income until the page is reloaded. Nothing wrong is saved.
- Matching a part refund to the newest payment of a subscription makes its price look lower, on Bills and in Today's price alerts.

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

## Checks
| Check | Date | Result |
|---|---|---|
| Six Finance pages joined, with the review's fixes | 2026-12-23 | lint 0/0, typecheck, `typecheck:functions`, 4,576 tests in 264 files, build, Impeccable 0 issues (3 advisories). `reviewer` (Opus) read it twice: no bug in saving; every finding fixed. |
