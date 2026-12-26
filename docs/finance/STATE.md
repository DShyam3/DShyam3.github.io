# Finance state
Updated 2026-12-26. What is left is in [PLAN.md](PLAN.md).

Branch `claude/fix-finance-bugs`, head `710ed2e6`, pushed to origin. **Not merged** to `main`. Nothing here is live: the migration is not applied to hosted and `truelayer-sync` is not deployed.

The checks below ran on `517e2dc9`. Head `710ed2e6` is one commit past it (FIN-B3: a typed holding matched by name; the import's quantities on a phone) and has not been checked. Uncommitted in the tree: this folder's documents only.

## Now
- FIN-B1 to FIN-B24 are fixed on the branch, except what PLAN keeps: FIN-B5 (one real Trading 212 export not tried) and FIN-B9 (a typed ISA figure, the owner's choice).
- Next: FIN-F1, FIN-F2 and FIN-F3.

## Live steps, in order (none done)
1. Apply `supabase/migrations/20261226160000_finance_deleted_bank_payments.sql` to hosted with `supabase db push --remote`, after `--dry-run`.
2. Deploy `truelayer-sync`. It fails every run until step 1 is in.
3. Merge `claude/fix-finance-bugs` into `main` (the site).

## Known limits
- Payments deleted or misdated before this change can come back, or stay misdated.
- A bank correcting a settled payment later is not picked up.
- Suspected: a year-to-date block naming a postgraduate loan could be added to a payslip.
- Followed savings: after a payment is edited, deleted or imported, the savings balance on screen is the old one until a reload or a sync. One rate since the typed day (FIN-F51).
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

## On main
- Followed savings, the Trading 212 update and the calendar link were built on `main` in earlier sessions. Their migrations `20261226100000` and `20261226150000` are on hosted, per the earlier check.

## Not checked
- Real bank, statement, broker and payslip files, and a real sync. Trading 212 was tried only against a stand-in.
- The read-only count of transaction id kinds was not run: the owner has not allowed it, and nothing depends on it.
- The import guards of `20261221205705` were not tried on hosted.
- A real iPhone or iPad, Safari, a screen reader.
- Tests only, never pressed live: "Payment added" after an import; the "Pays off a card" dialog; a category set during a real bank sync; Sync after a profile switch.
- Not tried: a half or sick day from the new calendar; a transfer on Between profiles; Re-read PDFs; saving a real rate; a logo upload to hosted, and a HEIC one.
- No published rule was found for two student loans on one plan, so sharing payments by balance is an assumption.

## Checks
| Check | Date | Result |
|---|---|---|
| FIN-B1 to FIN-B24 (branch, head `517e2dc9`, before `710ed2e6`) | 2026-12-26 | Lint 0 errors, 0 warnings; typecheck; 4,866 tests; 116 server tests; `deno check` of every function, with stand-ins for two hosts this machine cannot reach (run before the review fixes; `truelayer-sync` again after); build; Impeccable 0; SQL tests for the deleted-payments table and followed savings on a throwaway Postgres 16; ship-check 93, 0 blockers; `check:layout` on `/finance` at both sizes, 0 faults before the review fixes, being run again now (result not recorded); reviewer (Opus) 12 findings, all fixed, not reviewed again; graphify and floorplan not run (not installed here) |
| Followed savings, Trading 212 update, calendar link (on `main`) | 2025-12-25 and 2026-12-26 | Checked in their own sessions: lint, typecheck, tests, build, ship-check 93, `check:layout` 0 faults. Not repeated here |
