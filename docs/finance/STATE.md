# Finance state
Updated 2026-12-25. On `main`, except *Last closed*.

## Last closed: tidy-up and the review points (on `claude/gracious-cori-0jlqmk`, not on `main`)
- "Payment added" and "N payments added" show once the save is confirmed; a failed save shows only its own message.
- A payment added or filed while Finance was refreshing could be lost, an old fault: the load now reads payments again if one was saved meanwhile (`readPastSaves`).
- Bills are matched to payments once for the page and the card over it (`matchBills`). One `addMonths`, in `src/lib/finance/dates.ts`.
- `FinanceDataContext.tsx` 3,704 to about 2,740 lines: list reads and writes moved to `finance-list-reads.ts` and `finance-list-writes.ts`. The load and save core stays whole on purpose.
- Not checked: any of this against the real database.

## Before that: Income's People and Budgets names (on `main` with the owner's yes)
- People: a person's details sit beside the table from 58rem of room (1512px at the standard size). "To match" and "still out" lines are no longer cut short; days drop on the narrowest phones so no figure runs over them. Budgets keeps names whole and puts the figure under them when both do not fit.
- `check:layout` has invented people, a meal to match and one part paid back. It has no hidden people.

## Before that (on `main` with the owner's yes): tax history, calendar, credit, the owner's twelve points
- Tax rates for 2020/21 to 2027/28 with a history page, and the app moves to the next tax year by itself on 6 April. Rows the owner saved still win. Why: `REHAUL_HISTORY.md`.
- Calendar: a day opens as a bubble, Back closes it; logos of the first three; the month's bills, repeats, pay and biggest purchases (5, 10, 20 or 50, kept per device) under or beside it. A payment that repeats, and a card's next payment, show as expected and count in no sum but the calendar's.
- Credit: limits, use, and what helps or hurts, linked or by hand. An estimate, never a score.
- Today also shows what is left of the month's budget and of all card limits together (`Limits.tsx`), the same sums as Budgets and Your credit (`limitRows`, `cardLimits`). A link to `#your-credit` opens Accounts at that card; the Net worth tab still opens at the top. Reviewed; the fixes after it were tried in Chromium, not reviewed again.
- Cashback card lists banks, not accounts (`cashbackByBank`), so rewards paid into two accounts of one bank read as one figure. Not seen on the owner's real rows.
- Today: "Is this your pay?" first, one card for the emergency fund, Check opens the payment, the question keeps its place. Payments: Friends for a person, "Paying my credit card", likeliest categories first. Bill card: "Also from" can be edited.
- Payments keeps its filters (`filterAddress`); words stay out of the address (`WORD_PARTS`).

## Earlier, on `main`
- Three Finance bugs: a loan deduction is divided between several student loans, a part refund no longer lowers a subscription's price, an undone payslip match puts its category back. Why: `REHAUL_HISTORY.md`, *One deduction, several student loans*.
- The owner's five pictures: one bill suggestion per subscription, one bill card, Today asks about the last 14 days only, sums on one line at iPad widths, date boxes inside their card.
- Logos the owner can add, from Review's No logo list. `merchant-logo-cache` v32 is on hosted and matches the repo. Not tried: a real upload to hosted, HEIC pictures.
- Six Finance pages joined; Plan and Student loan joined. Why: `REHAUL_HISTORY.md`, *Six Finance pages, one app*.

## Owner decisions waiting
- Limits of three of the owner's cards are still to be typed in.
- Investment price source (blocks Net worth).
- Calendar feed: amounts or names only, since anyone with the link can read it.

## Not checked
- This round on the owner's real payments, a real iPhone or iPad, Safari or a screen reader. Seen in Chromium on the local Demo profile and on invented rows.
- "Next month" pressed within a fifth of a second of closing a day is ignored.
- The new cards on real accounts, a bank-linked account's card, a real iPhone or iPad. Checked in Chromium at 375, 440, 834 and 1180px on the local Demo profile, light mode only at 1024px.
- The three Finance bugs on the owner's real rows; the Student loan page was opened at phone size with two made-up loans and a stand-in backend. No published rule was found for two loans on one plan, so sharing them by balance is an assumption.
- The pictures round on the owner's real payments, a real iPhone or iPad; the bill card inside Safari itself.

## Still open, carried forward
- An account balance or a goal changed while Finance is refreshing is saved, but shows its old figure until the next load. Payments no longer do this.
- Finance cold loading: one `finance_transaction_snapshot` timeout on 2026-12-18, cause untraced.
- Finance Merchants: "Pays off a card" dialog tested only; initials-style shop names can read as people; Safari focus ring on Merchants buttons.
- Finance people and refunds: Unhide and restoring a dismissed refund not pressed live. Saves: a category set during a real bank sync is tested only; Sync after a profile switch; Cash flow's year review failed once. Saving a change date and confirming a transfer not tried live.
- Income: Re-read PDFs not run; a real rate not saved; iOS Safari and the phone drawer; "Use the PDF's values" for the owner to decide.
- Two settings columns are unread since the cards were simplified; drop them with a later migration. Migrations: `20261221120000` needs `supabase migration up --local`; `20261221205705` (snapshot holdings, import guards) not run on hosted.
- Owner: verify the real Boosted Savings balance, sort code and last 4 on same-named manual accounts, and the top shops on Shops.
- Bills: two services of one brand, one ending before the other starts, join as one suggestion (the ticks undo it); the `detection_key` comment in `40_finance.sql` still says one key, so correct it with the next migration.
- Not yet tried: real payslip and broker files through Add; a half or sick day from the new calendar; a statement import; a transfer on Between profiles.

## Next (`REHAUL_PLAN.md`, Finance redesign, in order)
a. Investment prices (8.H): the owner picks the price source.
b. The money calendar feed (`.ics`): the owner decides whether amounts go in.

## Checks
| Check | Date | Result |
|---|---|---|
| Tax history, calendar, credit, twelve points, pages remember | 2026-12-25 | Lint 0 errors, 0 warnings; typecheck; typecheck:functions; 4,753 tests; build; Impeccable 0 issues (3 advisories); `check:layout` on 47 pages at 3 widths through a stand-in for Playwright (16 long pages not pressed to the end); reviewer (Opus) on each part, findings fixed, the last five fixes tried in Chrome but not reviewed again |
| Simpler cards | 2026-12-23 | Lint 0 errors, 0 warnings; typecheck; typecheck:functions; 4,646 tests (merged with the three Finance bugs); build; Impeccable 0 issues (3 advisories); reviewer (Opus) read it once, 4 bugs and the rest fixed, fixes not reviewed again |
