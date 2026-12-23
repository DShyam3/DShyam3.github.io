# State
Updated 2026-12-23. Travel release on top of `675ce74e` targeting `main`. Confirm the Pages run after push.
## Travel release
- Hosted planner migration `20261221210000` applied. Read-only checks confirmed the migration record and policies in `pg_policies`. Both tables require admin and owner access and deny anonymous access.
- Local demo checks covered Notes review, pinning at 375 px, scheduling, preview, custom packing, an Inventory camera and signed-in ferry replay. Cross-tab sign-out closed journey details and hid private layers and Planner, including on a static build. Demo records removed.
- One trip appeared only after reload, cause unknown. A dev reload FinanceSession error did not recur on the static build. Trip previews now exclude local photo locations.
- Synthetic JPEG passed EXIF extraction. File selection expired. Verify real-file heatmap, hosted privacy and metadata removal (plan 8.F). No personal photos or notes imported.
- iPhone Safari Simulator covered pinch and labels. Check wheel, Mac Safari trackpad gestures, physical phones, signed-in import and link or track saves live. Fast zoom can outrun tiles. Nearby labels depend on coverage and can miss on coasts. Invalid track fallback has test coverage only.
## Last closed: one money calendar
- A wall calendar replaces "Next 14 days" on Today and the old calendar on Bills (`src/features/finance/next/calendar/`, rules in `src/lib/finance/money-calendar.ts`). Days are linked things with their own card; Leave shows paydays; Activity's day headings open the day.
- Weekly bills count once per week in every monthly total (`weeksThisMonth`).
- Every bank payment settles its own bill date (`BillEvidence`). With the latest alone, last month's bill turned late the day this month's was paid.
- `bankHolidaysList` is this year and next, so payday agrees everywhere across New Year.
- `reviewer` found 18 points. All fixed, bar one older than this work: item g in the plan.
- Checked on a local made-up profile only: 320 to 1360px, light and dark, keyboard, reduced motion, awkward data.
## Finance logos (on `main`)
- One rounded-square mark across Finance (`MARK_SHAPE`); own transfers wear the bank's logo (`payee-mark.ts`, `usePaymentBank`). The calendar uses them.
- `merchant-logo-cache` v28 is deployed but has not run: until the owner's next bank sync HMRC keeps its wrong picture and new chains show initials.
## Live since 2026-12-22, still open
- Migration `20261222120000_finance_transaction_splits.sql` is on the LOCAL stack only, NOT hosted. Splitting a payment stays hidden on the live site until it is applied (`supabase db push --remote`, dry run first).
- Three small review points left: an added payment says "added" up to a second before its save is confirmed (a failed save then says so); Safe to spend is worked out a second time while its card is open; one month helper exists in three files.
## Next
Spending on one page, with budget carry-over. `REHAUL_PLAN.md`, "Finance redesign — what is left", items a to g.
## Blockers and owner decisions
- Owner to run a bank sync; then check `finance_merchant_logos` for HMRC and the new chains.
- Owner's yes to apply the split migration to hosted.
- Owner to confirm: overspending comes off next month (blocks budget carry-over).
- Owner to pick the price source for investments (blocks Net worth).
- Owner: Supabase's Postgres minor upgrade from the dashboard. Not offered on 2026-12-21; raise again from January 2027 with a fresh copy. Afterwards `supabase link`, then rebuild the local stack.
- Owner: verify the real Boosted Savings balance, sort code and last 4 on same-named manual accounts, and the top merchants on Merchants.
- Owner's yes needed to delete 19 unused Finance PDFs (1.75 MB, same MD5 as payslip PDFs in use). Nothing deleted.
- Owner must supply the employer pension amounts for three hosted payslips this tax year; they are pictures with no employer share.
## Not checked
- The new Finance pages and logos with the owner's real data, in Safari, or on a real iPhone (touch drag on the leave calendar, card animations, the calendar's page turn).
- Real payslip and broker files through Add; a half day or sick day saved from the new calendar; a statement import saved through Add; recording a transfer on Between profiles.
- `typecheck:functions` (no edge function changed) and `ship-check`. No `floorplan/` folder in this worktree, so its refresh was not run.

## Findings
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
| Money calendar, on top of the logos | 2026-12-22 | Lint 0, typecheck, 4,375 tests, build, Impeccable on `src/` 0 issues with 3 advisories. |
| Travel release on top of Money calendar | 2026-12-23 | Clean lint, both typechecks, 4,384 app tests, 187 function tests and build passed. Impeccable source 0. Launch score 92/100, beta only. |
