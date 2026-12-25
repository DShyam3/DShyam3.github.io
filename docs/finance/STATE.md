# Finance state
Updated 2026-12-25. Everything below is on `main`.

## Last closed: tidy-up (on `main` with the owner's yes)
- A payment added or filed while Finance was refreshing could be lost, an old fault: the load now reads payments again if one was saved meanwhile (`readPastSaves`, `profile-load.ts`).
- `FinanceDataContext.tsx` 3,704 to about 2,740 lines: list reads and writes moved to `finance-list-reads.ts` and `finance-list-writes.ts`. The load and save core stays whole on purpose.
- Not checked: any of this against the real database.

## Before that: small fixes (on `main` with the owner's yes)
- "Payment added" and "N payments added" show only once the save is confirmed (`useCoalescedSave` now answers); a failed save shows only its own notice.
- Bills are matched to payments through one index per ledger (`paymentIndex` in `recurring-detection.ts`), so Safe to spend's second use costs nothing. 30 bills on 8,000 invented rows: 490 ms before, 19 ms the first time, 0.1 ms after; same rows as before in 3,600 random cases.
- Calendar: a month arrow or Today pressed while a day is still closing is taken; the dimmed page passes the press on, because the bubble keeps the page locked until it has gone. One `addMonths`, in `dates.ts`. Two slow tests have 20 s.
- Not tried: a statement import's notice in a browser, the site with the owner's rows, a real iPhone or iPad.

## Before that: the owner's five points from the iPad (on `main` with the owner's yes)
- Subscriptions the detector missed. A known shop's payments with no rhythm under one name are now sorted by price (`shared-name.ts`), and followed when the name, card or price changes a month later on about the same day. Keys may hold a price, always what the bank took (`bankAmount`); one with `!` before it was unticked by hand. `followBills` adds newer names to a saved bill when it is read, never one another bill has; nothing is written. A lifecycle is now one subscription, not one shop. On the owner's rows, replayed off the site: both missing ones are found, and a payment that went up is followed.
- Spending: the floating pill is gone, the name sits under the figure with "Show all". Years beside Months: a bar a year, change on the year before, a link to that year on Cash flow.
- Today: each part of the month's bar has its own ends, so a small one is not a sliver. Net worth: Cash, Owed and Net are in the Accounts card's heading, not a card of their own.
- Date picker rows are 44px on touch, everywhere it is used: days overlapped by 4px and numbers sat off centre. Cash flow's averages count only months with records, as on Spending.

## Before that (on `main` with the owner's yes): tax history, calendar, credit, the owner's twelve points
- Tax rates for 2020/21 to 2027/28 with a history page, and the app moves to the next tax year by itself on 6 April. Rows the owner saved still win. Why: `REHAUL_HISTORY.md`.
- Calendar: a day opens as a bubble, Back closes it; logos of the first three; the month's bills, repeats, pay and biggest purchases (5, 10, 20 or 50, kept per device) under or beside it. A payment that repeats, and a card's next payment, show as expected and count in no sum but the calendar's.
- Credit: limits, use, and what helps or hurts, linked or by hand. An estimate, never a score.
- Today also shows what is left of the month's budget and of all card limits together (`Limits.tsx`), the same sums as Budgets and Your credit (`limitRows`, `cardLimits`). A link to `#your-credit` opens Accounts at that card; the Net worth tab still opens at the top. Reviewed; the fixes after it were tried in Chromium, not reviewed again.
- Cashback card lists banks, not accounts (`cashbackByBank`), so rewards paid into two accounts of one bank read as one figure. Not seen on the owner's real rows.
- Today: "Is this your pay?" first, one card for the emergency fund, Check opens the payment, the question keeps its place. Payments: Friends for a person, "Paying my credit card", likeliest categories first. Bill card: "Also from" can be edited.

## Earlier, on `main`
- Three Finance bugs: a loan deduction is divided between several student loans, a part refund no longer lowers a subscription's price, an undone payslip match puts its category back. Why: `REHAUL_HISTORY.md`, *One deduction, several student loans*.
- Logos the owner can add (`merchant-logo-cache` v32 on hosted). Not tried: a real upload to hosted, HEIC pictures. Six Finance pages joined: `REHAUL_HISTORY.md`.

## Owner decisions waiting
- Limits of three of the owner's cards are still to be typed in.
- Investment price source (blocks Net worth).
- Calendar feed: amounts or names only, since anyone with the link can read it.

## Not checked
- This round on the site with the owner's rows, a real iPhone or iPad, Safari or a screen reader. Seen in Chromium at 320, 440, 1180 and 1366px on invented rows.
- At a shop that shares one name: a newer subscription shows only after three payments at its price, two at one price are not found, and something bought once at a bill's price counts as its payment. A "went up" notice already dismissed shows once more.
- The new cards on real accounts, a bank-linked account's card, a real iPhone or iPad. Checked in Chromium at 375, 440, 834 and 1180px on the local Demo profile, light mode only at 1024px.
- The three Finance bugs on the owner's real rows; the Student loan page was opened at phone size with two made-up loans and a stand-in backend. No published rule was found for two loans on one plan, so sharing them by balance is an assumption.
- The pictures round on the owner's real payments, a real iPhone or iPad; the bill card inside Safari itself.

## Still open, carried forward
- An account balance or a goal changed while Finance is refreshing is saved, but shows its old figure until the next load. Payments no longer do this.
- Finance cold loading: one `finance_transaction_snapshot` timeout on 2026-12-18, cause untraced.
- Finance Merchants: "Pays off a card" dialog tested only; buttons not looked at in Safari.
- Finance people and refunds: Unhide and restoring a dismissed refund not pressed live. Saves: a category set during a real bank sync is tested only; Sync after a profile switch; Cash flow's year review failed once. Saving a change date and confirming a transfer not tried live.
- Income: Re-read PDFs not run; a real rate not saved; iOS Safari and the phone drawer; "Use the PDF's values" for the owner to decide.
- Migrations: every one is on hosted (listed 2026-12-25). The import guards of `20261221205705` were not tried there.
- Two settings columns are unread since the cards were simplified; drop them with a later migration.
- Owner: verify the real Boosted Savings balance, sort code and last 4 on same-named manual accounts, and the top shops on Shops.
- Bills: two services of one brand, one ending before the other starts, join as one suggestion (the ticks undo it); the `detection_key` comment in `40_finance.sql` still says one key, so correct it with the next migration.
- Not yet tried: real payslip and broker files through Add; a half or sick day from the new calendar; a statement import; a transfer on Between profiles.

## Next (`REHAUL_PLAN.md`, Finance redesign, in order)
a. Investment prices (8.H): the owner picks the price source.
b. The money calendar feed (`.ics`): the owner decides whether amounts go in.

## Checks
| Check | Date | Result |
|---|---|---|
| Tidy-up, merged with the small fixes | 2026-12-25 | See `docs/site/STATE.md` |
| The small fixes | 2026-12-25 | Lint 0 errors, 0 warnings; typecheck; typecheck:functions; 4,793 tests; build; Impeccable 0 issues (3 advisories); `check:layout` on `/finance` at 5 widths and both display sizes, through a stand-in for Playwright, 0 faults; adding a payment and the calendar presses tried in Chrome; reviewer (Opus) found no bug and four tidy-ups, done but not reviewed again |
| The five points | 2026-12-25 | Lint 0 errors, 0 warnings; typecheck; typecheck:functions; 4,790 tests (two slow ones timed out with everything running at once, and pass alone); build; Impeccable 0 issues (3 advisories); `check:layout` on `/finance` and `/travel` at 5 widths and both display sizes, through a stand-in for Playwright, 0 faults after two overlaps were fixed (a long shop name on Spending, "November" against Today on the calendar); reviewer (Opus) found 12 points, 11 fixed, one kept as a known limit above; the fixes were not reviewed again |
