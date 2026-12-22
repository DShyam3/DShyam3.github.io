# State
Updated 2026-12-22. `main`, fast-forwarded from `claude/clever-cerf-j1k6pk`; pushing `main` publishes the site.

## Last closed: Finance logos
- One rounded-square mark everywhere in Finance; own transfers, interest and card payments wear the bank's logo; hashed colours gone; 31 more public chains recognised (`lib/finance/payee-mark.ts`, `MerchantAvatar`, `usePaymentBank`).
- `merchant-logo-cache` states a domain per brand and no longer searches. Deployed as v28 on 2026-12-22 (matches the tree, boots, refuses a caller with no sign-in). It has not run yet: until the owner's next bank sync, HMRC keeps its wrong picture and the new chains show initials.
- Not checked: the signed-in pages with real data (marks were drawn in a harness with the real cached logos); whether Brandfetch holds an icon for each new domain (needs the server's client ID); the function was type-checked against npm copies of its two imports, as `deno.land` and `esm.sh` were blocked. No `graphify` or `floorplan/` here, so neither was refreshed. `ship-check` not run.
- Another session is working on a calendar. `MerchantAvatar` no longer takes `cachedLogo`, `isIncome` or `category`.

## Before that: Finance linked cards, Today, Add, Find or ask, Export, days-off calendar
- Every payment, shop, category, account, bill, goal, debt, payslip and month opens one card (`src/features/finance/next/links/`). Today, Add, Find or ask, Export and the leave calendar are new (`next/today`, `next/add`, `next/find`, `next/export`, `next/income/LeaveYear.tsx`).
- Shipped with it: the white-card look for Finance (`src/theme/look.ts`, `cards.css`) and the Spending pages with splitting.
- Two reviews found 36 points. Fixed, bar three small ones: an added payment says "added" up to a second before its save is confirmed (a failed save then says so); Safe to spend is worked out a second time while its card is open; one month helper exists in three files.
- Checked on a local test profile only, never with real data.
- Migration `20261222120000_finance_transaction_splits.sql` is on the LOCAL stack only, NOT hosted. Splitting a payment stays hidden on the live site until it is applied (`supabase db push --remote`, dry run first).

## Next
Spending on one page, with budget carry-over. `REHAUL_PLAN.md`, "Finance redesign — what is left", items a to e.

## Blockers and owner decisions
- Owner to run a bank sync; then check `finance_merchant_logos` for HMRC and the new chains, and look at the new icons.
- Owner's yes to apply the split migration to hosted.
- Owner to confirm: overspending comes off next month (blocks budget carry-over).
- Owner to pick the price source for investments (blocks Net worth).
- Owner: Supabase's Postgres minor upgrade from the dashboard. Not offered on 2026-12-21; raise again from January 2027 with a fresh copy. Afterwards `supabase link`, then rebuild the local stack.
- Owner: verify the real Boosted Savings balance, sort code and last 4 on same-named manual accounts, and the top merchants on Merchants.
- Owner's yes needed to delete 19 unused Finance PDFs (1.75 MB, same MD5 as payslip PDFs in use). Nothing deleted.
- Owner must supply the employer pension amounts for three hosted payslips this tax year; they are pictures with no employer share.

## Not checked
- The new Finance pages with the owner's real data, in Safari, or on a real iPhone (touch drag on the leave calendar, card animations).
- Real payslip and broker files through Add; a half day or sick day saved from the new calendar; a statement import saved through Add; recording a transfer on Between profiles.
- A card's stand-in may briefly draw over a new card opened straight after another. No automated test for the pill card.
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
- Travel atlas and replay: signed-in replay, real phones and Mac Safari unchecked.

## Checks
| Check | Date | Result |
|---|---|---|
| Finance linked cards and everything above | 2026-12-22 | Lint 0, typecheck, 4,308 tests, build, Impeccable on `src/` 0 issues with 3 advisories. Three heavy maths tests timed out once while everything ran together, and passed alone. |
| Finance logos | 2026-12-22 | Lint 0, typecheck, 4,343 tests, build, Impeccable on `src/` 0 issues with the same 3 advisories. |
