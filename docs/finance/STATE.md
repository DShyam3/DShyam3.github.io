# Finance state
Updated 2026-12-26. What is left is in [PLAN.md](PLAN.md).

On `main` and live since 2026-12-26, with its migrations on hosted and `truelayer-sync` deployed. **No bank sync has run on the new code yet:** the first is the daily one at 05:00 UTC on 2026-12-27.

FIN-F53 is on `claude/fix-finance-bugs`, pushed, **not merged to `main` and not live**. It has no migration and no function change.

## Now
- FIN-B1 to FIN-B24 are fixed, except what PLAN keeps: FIN-B5 (one real Trading 212 export not tried) and FIN-B9 (a typed ISA figure, the owner's choice).
- FIN-F53 (everything named opens) is built and committed on the branch, not merged. Its row is gone from PLAN; FEATURES and HISTORY hold the result.
- Next: read that first sync's result, then FIN-F1, FIN-F2 and FIN-F3. FIN-F52 waits for the owner to agree it.

## Known limits
- Payments deleted or misdated before this change can come back, or stay misdated.
- A bank correcting a settled payment later is not picked up.
- Suspected: a year-to-date block naming a postgraduate loan could be added to a payslip.
- Followed savings: after a payment is edited, deleted or imported, the savings balance on screen is the old one until a reload or a sync. One rate since the typed day (FIN-F51).
- Past months' "spent" on the calendar can exceed the total heading Spending's page when money was filed under a savings category. The payments listed do include it.
- Saving faster than a load finishes keeps it loading until a pause.
- `FinanceDataContext.tsx` (about 2,740 lines) keeps its load and save core whole on purpose.

## Owner to do
- Set the two Trading 212 secrets, `TRADING212_API_KEY` and `TRADING212_API_SECRET`.
- Type in the limits of three cards.
- Check the sort code and last 4 on manual accounts that share a name, and the top shops on Shops.
- "Use the PDF's values" on Income: decide.
- FIN-B9: whether a typed ISA figure should override the count. It needs a column.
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
| FIN-F53, on the branch, not merged | 2026-12-26 | Lint 0 errors, 0 warnings; typecheck; 4,995 tests; build; ship-check 93, 0 blockers; Impeccable 0; most new links pressed in Chromium at 402px on invented rows, with Back tried (not a Needs you title, a refund in Review, or a past month's calendar total). Reviewer (Opus) 12 findings: 11 fixed, 1 left as Known, not reviewed again. `check:layout` on `/finance` at 5 widths and both sizes, 0 faults. Functions and SQL not run; nothing changed there. graphify and floorplan not installed here |
| FIN-B1 to FIN-B24, with the other apps' fixes merged in | 2026-12-26 | Lint 0 errors, 0 warnings; typecheck; 4,967 tests; 117 server tests; `deno check` of every function, with stand-ins for two hosts this machine cannot reach; build; Impeccable 0; `check:layout` on `/finance` at 5 widths and both sizes, 0 faults. Before that merge: SQL tests for the deleted-payments table and followed savings on a throwaway Postgres 16; ship-check 93, 0 blockers; the broker import opened in Chromium at phone width on invented rows. Reviewer (Opus) 12 findings, all fixed, not reviewed again. graphify and floorplan not run (not installed here) |
| Followed savings, Trading 212 update, calendar link (on `main`) | 2026-12-25 and 2026-12-26 | Checked in their own sessions: lint, typecheck, tests, build, ship-check 93, `check:layout` 0 faults. Not repeated here |
