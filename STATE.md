# State
Updated 2026-12-23. Branch `claude/finance-five-tabs`. Pushed to `main`.

## Last closed: the owner's phone review of Finance (on `main`)
- Site colours and fonts are back: `theme/cards.css` is corners and shadows only. "Income & tax" is now "Income".
- Pay goes by the bank: `src/lib/finance/pay-received.ts` feeds the calendars, forecast and Safe to spend. Before it, December's early pay would have been counted again from 31 December.
- Pay is filed as Income by itself; "Is this your pay?" comes on Today, after late bills.
- All Finance calendars draw from `next/calendar/parts.tsx`: one bar per run of days off, no rings, page turn or dots. The date picker (shared with Travel) follows, and a range can now be picked in the payments filter, which had only ever taken one day.
- New: a column per extra £10k (`KeptChart.tsx`), one bar with rows for the month's money (`MonthFlow.tsx`), payslip figures that never break.
- Checked on a local made-up profile only (since deleted): 320, 440 and 1280px, light and dark contrast.
## Closed before it: Spending on one page, with budget carry-over (on `main`)
- `next/spending/SpendingPage.tsx`: months, categories, shops and payments narrow each other. `BudgetsPage.tsx` replaces the old Budget tab; the row of tabs is gone and inner pages lead back.
- `src/lib/finance/budget-carry.ts`: overspending comes off next month, money left over is added, worked out from payments and `budget_history` each time.
- `20261222230000_finance_budget_history.sql` is on hosted: 21 categories start at December 2026 with the budget they had.
- `datedBudgets` restarts a category's carry when a rename or line change moves its earlier payments; every budget save goes through `datedBudget`.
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
The six goals in `REHAUL_PLAN.md`, "Finance redesign — what is left"; the owner picked option A for all six. **Local only, nothing of this is live.**
- Joined on `claude/finance-five-tabs`: Budgets, Accounts by bank, Credit reports, Memberships.
- Still to join: Student loan (being built, `claude/finance-loan`), then Plan (not started; decisions in its `plan-build.md`).
- Then: `FEATURES.md` for those two (the four are in), the plan and history, every check, the `reviewer`, and live. The owner has said yes to joining, to the renewal date and to going live once all six are ready.
- **Order:** migration `20261223123000` (one nullable column on `finance_memberships`) goes to hosted before the code. Without it memberships do not load and nothing on Accounts saves.

## Blockers and owner decisions
- Owner to pick the price source for investments (blocks Net worth).
- Owner: Supabase's Postgres minor upgrade from the dashboard. Not offered on 2026-12-21; raise again from January 2027 with a fresh copy. Afterwards `supabase link`, then rebuild the local stack.
- Owner: verify the real Boosted Savings balance, sort code and last 4 on same-named manual accounts, and the top shops on Shops.
- Owner's yes needed to delete 19 unused Finance PDFs (1.75 MB, same MD5 as payslip PDFs in use). Nothing deleted.
- Owner must supply the employer pension amounts for three hosted payslips this tax year; they are pictures with no employer share.
## Not checked
- The new Finance pages and logos with the owner's real data, in Safari, or on a real iPhone (touch drag on the leave calendar, card animations). The pay question and Income filing on real payments, and Travel's date picker after its restyle.
- Real payslip and broker files through Add; a half day or sick day saved from the new calendar; a statement import saved through Add; recording a transfer on Between profiles.
- `ship-check`. No `floorplan/` folder in this worktree, so its refresh was not run.

## Findings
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
| Four of the six Finance pages joined, local only | 2026-12-23 | lint 0/0, typecheck, 4,505 tests in 261 files, build, Impeccable 0 issues (3 advisories); `typecheck:functions` earlier the same hour. Seen in the running app with made-up data at 320, 440, 820, 1440 and 1920px. `reviewer` (Opus) on the joining: no bugs, one risk and three stale lines, fixed. |
| Phone review round joined with the Watchlist and nightly logo work | 2026-12-23 | lint 0/0, typecheck, `typecheck:functions` (every function), 4,440 tests in 253 files, build, Impeccable 0 issues (3 advisories). `reviewer` (Opus) read the Finance round: 13 findings, 12 fixed, the last one under Findings. |
