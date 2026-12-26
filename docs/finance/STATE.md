# Finance state
Updated 2026-12-25. Everything below is on `main`.

## Last closed: the calendar link (on `main` with the owner's yes)
- "Add to your calendar" under the money calendar makes an `.ics` link, names and dates only (`calendar-feed.ts`, `calendar-feed-storage.ts`, `useCalendarFeed.ts`). Why a file and not a function: `REHAUL_HISTORY.md`.
- Migration `20261226100000` is on hosted (bucket and four policies read back 2026-12-25; a signed-out upload is refused there). Tested on a local stack only: who can read and write, make, replace, stop, a tab left open.
- Known: the file changes only while Finance is open. A person's name in a saved bill is in the link. A repeat not saved as a bill is in it only if it is a known brand or the owner's card, and every word with a number is taken out of a name, bar ones like O2 (`publicName`).
- People page: everyone who paid back one purchase is matched in one save. Not tried in a browser.
- Not checked: Apple or Google Calendar reading the link, a real iPhone.

## Before that: the small points left over (on `main` with the owner's yes)
- Changes made during a refresh: if anything was saved meanwhile (`savedSince`, `profile-load.ts`), the load reads again before it shows a row. Two chats fixed this and the toolbars at the same time; the one on `main` first was kept. Added to it: a write outside the save queue is noted from its start (`noteWrite`), and a refresh after a bank sync looks at rules too.
- Known: no limit on the re-reads, so saving faster than a load finishes keeps it loading until a pause; the rows on screen stay right.
- Two services of one brand, one begun long after the other ended and at no price near it, are two suggestions (`isAnotherService`). Why: `REHAUL_HISTORY.md`. The owner's own suggestions come out the same as before.
- `finance_settings.tax_year` and `active_savings_types` are dropped by `20261225120000`, on hosted (its columns checked there 2026-12-25). A tab still on a build from before it cannot save settings until it reloads.
- The snapshot timeout of 2026-12-18: the query takes about 85 ms for 14,190 rows, 13 of 13 calls were fine on 2026-12-25, none timed out in the logs. The machine was busy; the app already falls back to reading in pages.

## Before that: tidy-up (on `main` with the owner's yes)
- `FinanceDataContext.tsx` 3,704 to about 2,740 lines: list reads and writes moved to `finance-list-reads.ts` and `finance-list-writes.ts`. The load and save core stays whole on purpose.
- Not checked: any of this against the real database.

## Before that: small fixes (on `main` with the owner's yes)
- Not tried: a statement import's notice in a browser, the site with the owner's rows, a real iPhone or iPad.

## Before that: the owner's five points from the iPad (on `main` with the owner's yes)
- Subscriptions the detector missed. A known shop's payments with no rhythm under one name are now sorted by price (`shared-name.ts`), and followed when the name, card or price changes a month later on about the same day. Keys may hold a price, always what the bank took (`bankAmount`); one with `!` before it was unticked by hand. `followBills` adds newer names to a saved bill when it is read, never one another bill has; nothing is written. A lifecycle is now one subscription, not one shop. On the owner's rows, replayed off the site: both missing ones are found, and a payment that went up is followed.

## Before that (on `main` with the owner's yes): tax history, calendar, credit, the owner's twelve points
- Tax rates for 2020/21 to 2027/28 with a history page, and the app moves to the next tax year by itself on 6 April. Rows the owner saved still win. Why: `REHAUL_HISTORY.md`.
- Today also shows what is left of the month's budget and of all card limits together (`Limits.tsx`), the same sums as Budgets and Your credit (`limitRows`, `cardLimits`). A link to `#your-credit` opens Accounts at that card; the Net worth tab still opens at the top. Reviewed; the fixes after it were tried in Chromium, not reviewed again.
- Cashback card lists banks, not accounts (`cashbackByBank`), so rewards paid into two accounts of one bank read as one figure. Not seen on the owner's real rows.

## Owner decisions waiting
- Limits of three of the owner's cards are still to be typed in.
- Investment price source (blocks Net worth).

## Not checked
- This round on the site with the owner's rows, a real iPhone or iPad, Safari or a screen reader. Seen in Chromium at 320, 440, 1180 and 1366px on invented rows.
- At a shop that shares one name: a newer subscription shows only after three payments at its price, two at one price are not found, and something bought once at a bill's price counts as its payment. A "went up" notice already dismissed shows once more.
- The new cards on real accounts, and a bank-linked account's card.
- The three Finance bugs on the owner's real rows; the Student loan page was opened at phone size with two made-up loans and a stand-in backend. No published rule was found for two loans on one plan, so sharing them by balance is an assumption.

## Still open, carried forward
- Logos the owner adds: a real upload to hosted and HEIC pictures not tried.
- Finance Merchants: "Pays off a card" dialog tested only; buttons not looked at in Safari.
- Finance people and refunds: Unhide and restoring a dismissed refund not pressed live. Saves: a category set during a real bank sync is tested only; Sync after a profile switch; Cash flow's year review failed once. Saving a change date and confirming a transfer not tried live.
- Income: Re-read PDFs not run; a real rate not saved; iOS Safari and the phone drawer; "Use the PDF's values" for the owner to decide.
- Migrations: every one is on hosted (listed 2026-12-25). The import guards of `20261221205705` were not tried there.
- Owner: verify the real Boosted Savings balance, sort code and last 4 on same-named manual accounts, and the top shops on Shops.
- Bills: two services of one brand still join when the second starts soon after the first, or at a price within twice the first's (the ticks undo it).
- Not yet tried: real payslip and broker files through Add; a half or sick day from the new calendar; a statement import; a transfer on Between profiles.

## Next (`REHAUL_PLAN.md`, Finance redesign, in order)
a. Investment prices (8.H): sources compared 2026-12-26 in `PLAN.md`, the owner picks. Hosted holds no holdings or trades yet, so they have to come in first.

## Checks
| Check | Date | Result |
|---|---|---|
| The calendar link and People's one save | 2026-12-25 | Lint 0 errors, 0 warnings; typecheck; 4,832 tests; build; Impeccable 0 issues (3 advisories); ship-check 93/100 (before the last change to names); `check:layout` on `/finance`, 22 pages at 5 widths and both display sizes, 0 faults; the link tried in Chromium on a local stack; reviewer (Opus) twice, its last two findings fixed but not reviewed again. typecheck:functions not run, no function changed |
| The small points left over | 2026-12-25 | Lint 0 errors, 0 warnings; typecheck; typecheck:functions; 4,797 tests; build; Impeccable 0 issues (3 advisories); `check:layout` on `/finance` (before the merge), Library, Finished and Favourites at 5 widths and both display sizes, through a stand-in for Playwright, 0 faults; migration tried on the local database and undone; reviewer (Opus) found two bugs and four risks, all fixed; the fixes and the merge with the other chat not reviewed again; floorplan and ship-check not run |
| The small fixes | 2026-12-25 | Lint 0 errors, 0 warnings; typecheck; typecheck:functions; 4,793 tests; build; Impeccable 0 issues (3 advisories); `check:layout` on `/finance` at 5 widths and both display sizes, through a stand-in for Playwright, 0 faults; adding a payment and the calendar presses tried in Chrome; reviewer (Opus) found no bug and four tidy-ups, done but not reviewed again |
