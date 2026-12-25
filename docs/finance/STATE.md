# Finance state
Updated 2026-12-25. Everything below is on `main`.

## Last closed: the owner's five points from the iPad (on `main` with the owner's yes)
- Subscriptions the detector missed. A known shop's payments with no rhythm under one name are now sorted by price (`shared-name.ts`), and followed when the name, card or price changes a month later on about the same day. Keys may hold a price, always what the bank took (`bankAmount`); one with `!` before it was unticked by hand. `followBills` adds newer names to a saved bill when it is read, never one another bill has; nothing is written. A lifecycle is now one subscription, not one shop. On the owner's rows, replayed off the site: both missing ones are found, and a payment that went up is followed.
- Spending: the floating pill is gone, the name sits under the figure with "Show all". Years beside Months: a bar a year, change on the year before, a link to that year on Cash flow.
- Today: each part of the month's bar has its own ends, so a small one is not a sliver. Net worth: Cash, Owed and Net are in the Accounts card's heading, not a card of their own.
- Date picker rows are 44px on touch, everywhere it is used: days overlapped by 4px and numbers sat off centre. Cash flow's averages count only months with records, as on Spending.

## Before that: Income's People and Budgets names (on `main` with the owner's yes)
- People: a person's details sit beside the table from 58rem of room (1512px at the standard size). "To match" and "still out" lines are no longer cut short; days drop on the narrowest phones so no figure runs over them. Budgets keeps names whole and puts the figure under them when both do not fit.

## Before that (on `main` with the owner's yes): tax history, calendar, credit, the owner's twelve points
- Tax rates for 2020/21 to 2027/28 with a history page, and the app moves to the next tax year by itself on 6 April. Rows the owner saved still win. Why: `REHAUL_HISTORY.md`.
- Calendar: a day opens as a bubble, Back closes it; logos of the first three; the month's bills, repeats, pay and biggest purchases (5, 10, 20 or 50, kept per device) under or beside it. A payment that repeats, and a card's next payment, show as expected and count in no sum but the calendar's.
- Credit: limits, use, and what helps or hurts, linked or by hand. An estimate, never a score.
- Today also shows what is left of the month's budget and of all card limits together (`Limits.tsx`), the same sums as Budgets and Your credit (`limitRows`, `cardLimits`). A link to `#your-credit` opens Accounts at that card; the Net worth tab still opens at the top. Reviewed; the fixes after it were tried in Chromium, not reviewed again.
- Cashback card lists banks, not accounts (`cashbackByBank`), so rewards paid into two accounts of one bank read as one figure. Not seen on the owner's real rows.
- Today: "Is this your pay?" first, one card for the emergency fund, Check opens the payment, the question keeps its place. Payments: Friends for a person, "Paying my credit card", likeliest categories first. Bill card: "Also from" can be edited.

## Before that: simpler Finance cards (on `main` with the owner's yes)
- Tax and income settings card removed. Your setup asks four things and folds the rest into rows that show their answer. Bank account, debt, holding and budget line cards share the pieces in `next/form.tsx` (*Forms in a card*, `DESIGN_SYSTEM.md`).
- Figures that can move: day and hourly rates (weekends and bank holidays now follow the calendar's tax year), and every savings line counts (the public Demo profile's two lines now do). No migration; two columns are left unread.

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
- Finance review points: an added payment says "added" a second before its save is confirmed; Safe to spend is worked out twice while its card is open; one month helper in three files.
- Finance cold loading: one `finance_transaction_snapshot` timeout on 2026-12-18, cause untraced.
- Finance Merchants: "Pays off a card" dialog tested only; initials-style shop names can read as people; Safari focus ring on Merchants buttons.
- Finance people and refunds: Unhide and restoring a dismissed refund not pressed live. Saves: a category set during a real bank sync is tested only; Sync after a profile switch; Cash flow's year review failed once. Saving a change date and confirming a transfer not tried live.
- Income: Re-read PDFs not run; a real rate not saved; iOS Safari and the phone drawer; "Use the PDF's values" for the owner to decide.
- Migrations: `20261221120000` needs `supabase migration up --local`; `20261221205705` (snapshot holdings, import guards) not run on hosted.
- Owner: verify the real Boosted Savings balance, sort code and last 4 on same-named manual accounts, and the top shops on Shops.
- Bills: two services of one brand, one ending before the other starts, join as one suggestion (the ticks undo it); the `detection_key` comment in `40_finance.sql` still says one key, so correct it with the next migration.
- Not yet tried: real payslip and broker files through Add; a half or sick day from the new calendar; a statement import; a transfer on Between profiles.

## Next (`REHAUL_PLAN.md`, Finance redesign, in order)
a. Investment prices (8.H): the owner picks the price source.
b. The money calendar feed (`.ics`): the owner decides whether amounts go in.

## Checks
| Check | Date | Result |
|---|---|---|
| The five points | 2026-12-25 | Lint 0 errors, 0 warnings; typecheck; typecheck:functions; 4,790 tests (two slow ones timed out with everything running at once, and pass alone); build; Impeccable 0 issues (3 advisories); `check:layout` on `/finance` and `/travel` at 5 widths and both display sizes, through a stand-in for Playwright, 0 faults after two overlaps were fixed (a long shop name on Spending, "November" against Today on the calendar); reviewer (Opus) found 12 points, 11 fixed, one kept as a known limit above; the fixes were not reviewed again |
| Tax history, calendar, credit, twelve points, pages remember | 2026-12-25 | Lint 0 errors, 0 warnings; typecheck; typecheck:functions; 4,753 tests; build; Impeccable 0 issues (3 advisories); `check:layout` on 47 pages at 3 widths through a stand-in for Playwright (16 long pages not pressed to the end); reviewer (Opus) on each part, findings fixed, the last five fixes tried in Chrome but not reviewed again |
