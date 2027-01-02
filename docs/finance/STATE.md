# Finance state

Updated 2027-01-02 · `main` · [Plan](PLAN.md)

## Local snapshot comparison

The [synthetic comparison](../../performance/finance-snapshot-plans.md) and the [CPU and memory replay](../../performance/finance-constrained-replay.md) found the best load order varies with CPU, with no multi-second stall. The hosted spike remains unexplained. On `5c15122b` one signed-in Dev warmup waited behind smaller reads; the [queue change](../site/STATE.md#finance-queue) gives the snapshot the next free background slot. Verify after deployment.

## Prior release

On `main` and live since 2026-12-26, with its migrations on hosted and `truelayer-sync` deployed. The first bank sync on the new code, 05:00 UTC on 2026-12-27, succeeded and found no new payments, so filing a new payment is still unseen.
FIN-F53, and the ISA figure by hand (FIN-B9, with `20261227173000_finance_isa_paid_in` on hosted), are on `main` and live since the same day.

## Now

- Published to `main` on 2027-01-02: replaced the wrapping text summary on bill popup cards with two side-by-side `bg-well` stat tiles (`Paid so far` / `Paid in all` + payment count, and `Had for` / `Paid for` + short date range) so figures stay on single lines without wrapping (`things.ts`, `ThingCard.tsx`, `things.test.ts`). No migration; `npm run ci` (via live `pre-push` hook) and Impeccable pass; `check:layout` skipped (Playwright unavailable) and live UI not pressed.
- Published to `main` on 2027-01-02: removed the `Not recurring` list from the Bills page (`BillsPage.tsx`, `FinancePage.tsx`) so dismissed items disappear from view while staying persisted as `dismissed` to suppress future suggestions. No migration; `npm run ci` (via live `pre-push` hook) and Impeccable pass; `check:layout` skipped (Playwright unavailable) and live UI not pressed.
- Published to `main` on 2027-01-02: `Looks like it repeats` suggestions (including `Looks stopped`) now show the paying bank mark and account name (`PayingAccountBadge` with `showMissing`) matching active Bills, `Later`, and `Used to pay`, plus total paid and duration (years & months) at the top of each suggestion's expanded payment list (`RepeatSuggestions.tsx`, `BillsPage.tsx`, `things.ts`). No migration; `npm run ci` (via live `pre-push` hook) and Impeccable pass; one review (Pro): findings fixed, the fixes verified by `npm run ci` via the live `pre-push` hook and not reviewed again; `check:layout` skipped (Playwright unavailable) and live UI not pressed.
- Published to `main` on 2027-01-02: centred `PillCardContent` popups in the middle of the screen across the site (`pill-card.tsx`, `DESIGN_SYSTEM.md`), added merchant logos to every bill row and paying-account badges to `Used to pay` (plus known paying account on `Not recurring`) (`BillsPage.tsx`), made `Used to pay` and `Not recurring` bills open their history card with duration in years/months, total paid so far, brand-logo fallback from matched payments, and an expandable full payment list (`things.ts`, `ThingCard.tsx`, `ThingEdits.tsx`, `things.test.ts`). No migration; `npm run ci` (all 6 gates + 372 test files) and Impeccable pass; one review (Pro): findings fixed, the fixes verified by `npm run ci` via the live `pre-push` hook and not reviewed again; `check:layout` skipped (Playwright unavailable) and live UI not pressed.
- Published to `main` on 2027-01-02: Bills and Subscriptions now show the bank mark and account name paying each bill/subscription (preferring the newest bank payment, falling back to `linkedAccountId`) plus an ink-selected account filter pill bar (`PayingAccount.tsx`, `paying-account.ts`, `BillsPage.tsx`, `SubscriptionsPage.tsx`) so direct debits and subscriptions can be filtered by account when switching banks. No migration; lint, typecheck, full 372-file test suite (including `card-spacing` and `spacing-grid`), build and Impeccable pass; one review (Pro): findings fixed, the fixes tested and not reviewed again; `check:layout` skipped (Playwright unavailable) and live UI not pressed.
- Published to `main` on 2027-01-02: split Bills' `Not active` list into **`Used to pay`** (`inactive`, showing amount/frequency/last paid, with `Paying it again`, `Edit`, `Not recurring` and `Delete`) and **`Not recurring`** (`dismissed`, with 1-click `Used to pay` and `Show as suggestion again`), and added `Not recurring` on bank-detected bills so false positives stay out of Bills, Subscriptions and suggestions (`BillsPage.tsx`, `FinancePage.tsx`, `RepeatSuggestions.tsx`). No migration; lint, typecheck, Finance tests, build and Impeccable pass; one review (Pro): findings fixed, the fixes tested and not reviewed again; `check:layout` skipped (Playwright unavailable) and live UI not pressed.
- Published to `main` on 2027-01-02: under Bills → Looks stopped, each suggestion now has a 1-click `Stopped` button that saves it straight to Used to pay without adding a budget line, and `Add` opens `BillCard` with a `Still paying / Stopped` switch pre-set to `Stopped` (`RepeatSuggestions.tsx`, `BillsPage.tsx`, `FinancePage.tsx`, `BillCard.tsx`). No migration; lint, typecheck, Finance tests, build and Impeccable pass; one review (Pro): findings fixed, the fixes tested and not reviewed again; `check:layout` skipped (Playwright unavailable) and live UI not pressed.
- Published to `main` on 2027-01-02: added `Family Expense` to every Finance category picker alongside `Friends` and `Business Expense` (`CategorySelect.tsx`). No migration; lint, typecheck, Finance tests, build and Impeccable pass; not pressed live.
- Published to `main` on 2027-01-02: credit card full-statement capture, pending card spend, manual statement override, and cycle-based statement estimation (`card-statements.ts`, `ThingEdits.tsx`, `AccountForm.tsx`, `AccountInspector.tsx`). Migration `20270102160000_finance_card_statements.sql` applied on hosted and `truelayer-sync` v65 deployed (`--no-verify-jwt`). Live sync ran (HTTP 200): `pending_balance` populated on all linked cards; the connected UK card issuers currently omit `last_statement_balance`, `last_statement_date` and `payment_due_date` via Open Banking, so manual entry and historical cycle reconstruction cover them until providers populate those fields. One review (Pro): all findings fixed, the fixes tested and not reviewed again. Open: `check:layout` skipped (Playwright unavailable here); live browser UI, real phone, and Pages deploy check remain open.
- Published to `main` on 2027-01-02: names with accents (`München`) keep the letter, and some 90 more public brands can wear a logo (`PICTURE_DIRECTORY`, never read by the subscription check). `merchant-logo-cache` deployed the same day; its first run with the new list is the 05:20 one on 2027-01-03, so the new logos are unseen. A brand no source has shows initials until a picture is added in Review.
- Published to `main` on 2027-01-02: payments are saved without the bank's reference codes (`cleanPayeeName`, shared by the site and the functions). `20270102120000_finance_clean_payment_names.sql` is on hosted and cleaned 805 saved names; `truelayer-sync` is deployed, but no new payment has come through it yet. `merchant` keeps the bank's text, and transfers, people, cashback and bills read that (`bankWording`). One review (Opus): findings fixed, the fixes not reviewed again. Left: a savings pocket is matched in SQL on `name`, so a future payment worded as a pocket and a code would now count towards it; none of the saved ones did.
- Lists of shops hold one shop for each logo (`shopSlugOf`), so Booking.com and its hotels are one row. Subscriptions and bills still group by the bank's text. Left: an unknown shop printed with two towns or two spellings is still two shops.
- Published to `main` on 2027-01-02: **Your regulars** on Spending (`regulars.ts`, `RegularsCard.tsx`). No migration. Logo-only food and travel brands now have a category (`BRAND_CATEGORY`), so their uncategorised payments show as Food & Drink or Transportation everywhere, and none reads as a subscription. One review (Opus): the findings on this card fixed, the fixes not reviewed again. Left: one place printed with two towns is two rows; a petrol row opens the whole supermarket's card; a café the brand list does not know is under Other until its payments are filed as food. At the larger display size on a 402px phone, the date picker in Spending's Filter overlaps its days and cuts off Sunday (already on `main`). Lint, typecheck, 5,717 tests, build, Impeccable 0; `check:layout` on the Spending pages has 0 faults at the normal size and only that one at the larger. Pressed in Chromium on invented rows; not signed in, not on a real phone. Shops are compared under `paidSlugOf` on both sides of `everySubscription`, narrower than the lists of shops, so two subscriptions from one brand stay two; real totals are the same with raw and cleaned names. Dropped: two Lebara lines as one bill, as only one is paid from an account in Finance.
- Published to `main` on 2027-01-02: on Subscriptions, switches (one network replacing another), Used to have and All time. No migration. Also fixed: a refund or waived fee no longer hides a purchase as a transfer, and a subscription whose price rose is asked about again. One review (Opus): 13 findings, all fixed, the fixes not reviewed again. Lint, typecheck, 5,683 tests, build, Impeccable 0, `check:layout` on the page, 0 faults. Pressed in Chromium with invented rows; not signed in, not on a real phone. Left: a game's pass that ended before a subscription at the same plan's price began is taken as part of it; two subscriptions at one store charged on the same day every month read as one.
- Published to `main` on 2027-01-02: Accounts shows how each account is kept and when a file or balance is wanted. No migration. One review (Opus): all five findings fixed, the fixes not reviewed again; `filesBehind` now reads `fileOn` too. Pressed in Chrome with invented rows; not seen on real rows. Left: a file with nothing new in it does not clear File to add, as no file's end day is kept; an import does not change the balance; Update from Trading 212 does not date the cash.
- Published to `main` on 2027-01-02: the Subscriptions page (`/finance/spending/subscriptions`), with the migration `20270102110000_finance_bill_plan.sql` applied to hosted first. Check the [Pages workflow](https://github.com/DShyam3/DShyam3.github.io/actions/workflows/deploy.yml) for the pushed commit. Two reviews (Opus): every finding fixed, the last fixes not reviewed again. Pressed in Chromium with invented rows; not signed in, not on a real phone. Left: a weekly bill whose price changes mid-month counts the month at one price; FIN-B25; FIN-F56, Google storage by itself.
- Published to `main` on 2027-01-02: the Calculator's "What happens as you earn more" graph always runs to £200k. Lint, typecheck, 5,629 tests and the build passed; opened in Chrome at 430px and 1440px.
- Published to `main` on 2027-01-02, with the site's [other changes of the day](../site/STATE.md): FIN-F35 (banks refreshed when Finance opens and the last sync is over six hours old) and FIN-F46 (each account's last payment date, and From a file). No migration, no function deployed. Pressed in Chrome with invented rows and a stand-in for the banks; no real sync was run. First thing to look at: open Finance six hours after the last sync.
- Live since 2027-01-02, `main` at `4201c71a`: a Finance card on the site's [Today](../today/FEATURES.md) page, drawn by the same session. Not seen on real rows.
- The January batch is on `main` at `eee354bb` since 2027-01-01. Its [Pages run](https://github.com/DShyam3/DShyam3.github.io/actions/runs/53133255683) passed. No finance table changed.
- Cash flow's In, Out and Kept now sit on one chart and choose what it draws; Today's limits moved under the dial. Part of the [map theme](../site/STATE.md#voyagers-chart-theme). Not seen on real rows.
- Built, tested and pressed in Chromium at iPhone size with invented rows; not signed in, not on a real phone: FIN-F5 (pay extra each month), FIN-F55 (what it takes to beat the interest), FIN-F32 (subscription check), FIN-F52 (less at once on Today, Accounts, Income and Cash flow). Two reviews done, findings fixed; `check:layout` 0 faults.
- Live since 2026-12-27, `main` at `33f99e5a`: FIN-F1 and FIN-F2 (a bank out of date, and going below zero, in Needs you). No database change. All five banks were in date, so neither has been seen on real rows.
- FIN-B1 to FIN-B24 are fixed, except what PLAN keeps: FIN-B5 (one real Trading 212 export not tried).
- FIN-F26 (emergency fund in months) and FIN-F3, F4 are live since 2026-12-27; not seen on real rows.
- Next: FIN-F6.

## Known limits

- Payments deleted or misdated before this change can come back, or stay misdated.
- A bank correcting a settled payment later is not picked up.
- Suspected: a year-to-date block naming a postgraduate loan could be added to a payslip.
- Followed savings: after a payment is edited, deleted or imported, the savings balance on screen is the old one until a reload or a sync. One rate since the typed day (FIN-F51).
- Past months' "spent" on the calendar can exceed the total heading Spending's page when money was filed under a savings category. The payments listed do include it.
- Two settings saves within a moment of each other, on a slow connection: the later one writes the whole row and can put the first one's change back. Seen in review, never reproduced; the ISA figure is saved the same way.
- Saving faster than a load finishes keeps it loading until a pause.
- `FinanceDataContext.tsx` (about 2,740 lines) keeps its load and save core whole on purpose.

## Owner to do

- Set the two Trading 212 secrets, `TRADING212_API_KEY` and `TRADING212_API_SECRET`.
- Type in the limits of three cards.
- Check the sort code and last 4 on manual accounts that share a name, and the top shops on Shops.
- "Use the PDF's values" on Income: decide.
- Give one real Trading 212 export for FIN-B5.
- The questions in `PLAN.md`, *Owner decides*.

## Not checked

- FIN-F35 and FIN-F46 signed in, on real rows, at a real bank or on a real phone. Whether a given UK bank limits requests made while the owner is there: TrueLayer does not say.
- Real bank, statement, broker and payslip files, and a real sync on this code. Trading 212 was tried only against a stand-in.
- The import guards of `20261221205705` were not tried on hosted.
- A real iPhone or iPad, Safari, a screen reader. For FIN-F53, also the owner's own rows.
- This batch signed in, on real rows, or on a real phone.
- Tests only, never pressed live: "Payment added" after an import; the "Pays off a card" dialog; a category set during a real bank sync; Sync after a profile switch.
- Not tried: a half or sick day from the new calendar; a transfer on Between profiles; Re-read PDFs; saving a real rate; a logo upload to hosted, and a HEIC one.
- No published rule was found for two student loans on one plan, so sharing payments by balance is an assumption.

## Checks

| Check | Date | Result |
|---|---|---|
| Card statements & pending | 2027-01-02 | Lint 0/0, both typechecks, all Finance + RLS tests, 15 TrueLayer Deno tests, build, Impeccable 0 (2 pre-existing advisories). Review (Pro): findings fixed, not reviewed again. Live hosted migration + `truelayer-sync` v65 sync passed (HTTP 200). `check:layout` skipped (Playwright not installed); live UI not pressed. |
| FIN-F35, FIN-F46 | 2027-01-02 | Lint 0/0, typecheck, 360 files and 5,605 tests, build, Impeccable 0 (2 advisories, not in Finance), `check:layout` on `/finance` at both sizes, 0 faults. Review (Opus): 8 findings, all fixed. Reviewed again when joined: one rare stale notice, fixed from reading the code, never reproduced |
| FIN-F1, FIN-F2 with WAT-F1, WAT-F14 | 2026-12-27 | Lint, typecheck, tests, build, Impeccable 0 (3 advisories), `check:layout` on `/finance` and `/watchlist`, 0 faults. Review (Opus): 7 findings, all fixed, not reviewed again |
