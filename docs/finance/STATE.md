# Finance state
Updated 2026-12-26. What is left is in [PLAN.md](PLAN.md).

## Now
- Nothing is half done. Finance's documents are together in this folder. `PLAN.md` lists 24 bugs found by reading the code; **none is fixed**. The owner's list of ideas was sorted into it on 2026-12-26; only the savings balance below is built from it.
- Next: FIN-B1 to FIN-B6.

## Last built (on `main`, 2026-12-26)
- **Savings that follow payments** (`finance_followed_balance` in `40_finance.sql`; `stampTyped`, `followedAccounts` in `accounts-model.ts`). Its migration `20261226150000` is on hosted, its six functions compared with the file. An account follows only once its balance has been typed since. Not seen yet: a real sync or a nightly run moving a balance, and the new words on the owner's own accounts.
- **Update from Trading 212** on Investments (`Trading212Update.tsx`, `trading212-portfolio.ts`, `_shared/trading212.ts`). The function is on hosted, version 1. **Its two secrets are not set yet**: `TRADING212_API_KEY` and `TRADING212_API_SECRET`, a view-only key the owner makes; until then the button shows how. Tried against a stand-in only, never the real service. One key, so one account; nothing updates by itself.
- **The calendar link** under the money calendar (`calendar-feed.ts`, `calendar-feed-storage.ts`, `useCalendarFeed.ts`), names and dates only. Its migration `20261226100000` is on hosted. It changes only while Finance is open. A person's name in a saved bill is in the link. Not checked: Apple or Google Calendar reading it.
- People: everyone who paid back one purchase is matched in one save. Not tried in a browser.

## Hosted
- Every migration is on hosted (listed 2026-12-25), `20261225120000` included. A tab still on a build from before it cannot save settings until it reloads.
- The import guards of `20261221205705` were not tried there.

## Owner to do
- Set the two Trading 212 secrets.
- Type in the limits of three cards.
- Check the sort code and last 4 on manual accounts that share a name, and the top shops on Shops.
- "Use the PDF's values" on Income: decide.
- The questions in `PLAN.md`, *Owner decides*.

## Not checked
- With the owner's own rows: the December rounds (tax history, calendar, credit, subscriptions, small fixes), the cards on real accounts, a bank-linked account's card, and three older bug fixes. Seen in Chromium at 320 to 1366px on invented rows.
- A real iPhone or iPad, Safari, a screen reader.
- Tests only, never pressed live: "Payment added" after an import; the "Pays off a card" dialog; Unhide and restoring a dismissed refund; a category set during a real bank sync; Sync after a profile switch; saving a change date; confirming a transfer. Cash flow's year review failed once.
- Not tried: real payslip and broker files through Add; a half or sick day from the new calendar; a statement import; a transfer on Between profiles; Re-read PDFs; saving a real rate; a logo upload to hosted, and a HEIC one.
- No published rule was found for two student loans on one plan, so sharing payments by balance is an assumption.

## Known
- Followed savings: after a payment is edited, deleted or imported, the savings balance on screen is the old one until a reload or a sync; the stored one is right. Two accounts at one bank whose names start with the same words would both follow. One rate since the typed day (FIN-F51).
- At a shop that shares one name: a newer subscription shows only after three payments at its price, two at one price are not found, and something bought once at a bill's price counts as its payment. Two services of one brand still join when the second starts soon after the first, or at a price within twice the first's; the ticks undo it.
- Saving faster than a load finishes keeps it loading until a pause; the rows on screen stay right.
- `FinanceDataContext.tsx` (about 2,740 lines) keeps its load and save core whole on purpose.

## Checks
The move into this folder: [docs/site/STATE.md](../site/STATE.md).

| Check | Date | Result |
|---|---|---|
| Savings that follow payments | 2026-12-26 | Lint 0 errors, 0 warnings; typecheck; the full test suite; build; Impeccable 0 issues (3 advisories); `check:layout` on `/finance` at both sizes, 0 faults; the SQL tests on a throwaway Postgres 16; both Supabase advisors, nothing new; reviewer (Opus) findings fixed, not reviewed again; typecheck:functions not run, no function changed; graphify, floorplan and ship-check not run (not installed there) |
| Update from Trading 212 | 2026-12-26 | Lint 0 errors, 0 warnings; typecheck; 4,840 tests; 110 server tests; `deno check` on the new function alone; build; Impeccable 0 issues (3 advisories); reviewer (Opus) findings fixed, not reviewed again; ship-check 93/100, 0 critical; `check:layout` on `/finance` at 5 widths and both sizes, 0 faults |
| The calendar link | 2026-12-25 | The same set, 4,832 tests; tried in Chromium on a local stack; typecheck:functions not run, no function changed |
