# Finance state

Updated 2026-12-29 · `codex/loading-and-feature-audit` · deployed base `5c15122b` · [Plan](PLAN.md)

## Local snapshot comparison

The [synthetic comparison](../../performance/finance-snapshot-plans.md) measured 920 plans. Six SQL contracts passed and all 384 HTTP responses including warmups matched byte for byte.
At 8 MiB, large standard ledgers were faster but the wide 20,000-row case was slower. The hosted spike remains unexplained.
Both temporary containers were removed. The [local CPU and memory replay](../../performance/finance-constrained-replay.md) compares load order.
Across 770 measured trials, all 52 median/slowest pairs matched the CSV. All 7,344 responses including warmups matched their references.
The best load order varied with CPU. No multi-second stall occurred. All three replay containers were removed.
On `5c15122b`, one signed-in Dev warmup showed the snapshot waiting behind smaller reads. The [queue change](../site/STATE.md#release-and-next-decision) gives it the next free background slot within the limit of six. Verify the warmup after deployment.

## Prior release

On `main` and live since 2026-12-26, with its migrations on hosted and `truelayer-sync` deployed. The first bank sync on the new code, 05:00 UTC on 2026-12-27, succeeded and found no new payments, so filing a new payment is still unseen.

FIN-F53, and the ISA figure by hand (FIN-B9, with `20261227173000_finance_isa_paid_in` on hosted), are on `main` and live since the same day.

## Now
- FIN-F1 and FIN-F2 (a bank out of date, and going below zero, in Needs you) are live since 2026-12-27, `main` at `33f99e5a`. No database change. All five banks were in date on 2026-12-27, so neither has been seen on real rows.
- FIN-B1 to FIN-B24 are fixed, except what PLAN keeps: FIN-B5 (one real Trading 212 export not tried).
- FIN-F26 (the emergency fund in months) is live since 2026-12-27, `main` at `08486fcc`. No database change. It has not been seen on real rows: a needs category filed oddly changes the cost.
- Built, not live: dates 7 days ahead in Needs you (FIN-F3), when a debt's rate ends, and Trading 212 costs in pence and dollars (FIN-F4). No database change. Not covered, as no end date is stored: card offers, a 0% on a card account, a savings rate. A card's fee is assumed to fall on the day it was opened.
- Next: FIN-F5. Part of FIN-F52 (Cash flow's totals choose its chart) is on `main` since 2027-01-01; the rest waits for the owner to agree it.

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
- Real bank, statement, broker and payslip files, and a real sync on this code. Trading 212 was tried only against a stand-in.
- The import guards of `20261221205705` were not tried on hosted.
- A real iPhone or iPad, Safari, a screen reader. For FIN-F53, also the owner's own rows.
- Tests only, never pressed live: "Payment added" after an import; the "Pays off a card" dialog; a category set during a real bank sync; Sync after a profile switch.
- Not tried: a half or sick day from the new calendar; a transfer on Between profiles; Re-read PDFs; saving a real rate; a logo upload to hosted, and a HEIC one.
- No published rule was found for two student loans on one plan, so sharing payments by balance is an assumption.

## Checks
| Check | Date | Result |
|---|---|---|
| FIN-F1, FIN-F2 with WAT-F1, WAT-F14 | 2026-12-27 | Lint 0 errors, 0 warnings; typecheck; 5,057 tests; build; Impeccable 0 (3 advisories); `check:layout` on `/finance` and `/watchlist`, standard size, 0 faults; both warnings seen in Chromium on invented rows. Review (Opus): 7 findings, all fixed, not reviewed again |
| FIN-B9, live | 2026-12-26 | Lint 0 errors, 0 warnings; typecheck; 5,009 tests; build; Impeccable 0; `check:layout` on `/finance` at 5 widths and both sizes, 0 faults; the form pressed in Chromium at 402 and 1280px on invented rows, a refused amount and a failed save included. Migration run twice, and its rule tried, on a throwaway Postgres 16. Reviewer (Opus) 4 findings: 3 fixed, 1 under Known limits. Not checked: signed in, hosted, a real phone, a real ISA's payments; ship-check, graphify and floorplan not run |
| FIN-F53, on its own branch before the join | 2026-12-26 | Lint 0 errors, 0 warnings; typecheck; 4,995 tests; build; ship-check 93, 0 blockers; Impeccable 0; most new links pressed in Chromium at 402px on invented rows, with Back tried (not a Needs you title, a refund in Review, or a past month's calendar total). Reviewer (Opus) 12 findings: 11 fixed, 1 left as Known, not reviewed again. `check:layout` on `/finance` at 5 widths and both sizes, 0 faults. Functions and SQL not run; nothing changed there. graphify and floorplan not installed here |
| FIN-B1 to FIN-B24, with the other apps' fixes merged in | 2026-12-26 | Lint 0 errors, 0 warnings; typecheck; 4,967 tests; 117 server tests; `deno check` of every function, with stand-ins for two hosts this machine cannot reach; build; Impeccable 0; `check:layout` on `/finance` at 5 widths and both sizes, 0 faults. Before that merge: SQL tests for the deleted-payments table and followed savings on a throwaway Postgres 16; ship-check 93, 0 blockers; the broker import opened in Chromium at phone width on invented rows. Reviewer (Opus) 12 findings, all fixed, not reviewed again. graphify and floorplan not run (not installed here) |
| Followed savings, Trading 212 update, calendar link (on `main`) | 2026-12-25 and 2026-12-26 | Checked in their own sessions: lint, typecheck, tests, build, ship-check 93, `check:layout` 0 faults. Not repeated here |
