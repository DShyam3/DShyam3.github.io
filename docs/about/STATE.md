# About state
Updated 2026-12-26. What is left is in [PLAN.md](PLAN.md).

## Now
- ABO-B1 to ABO-B4 are fixed on branch `claude/fix-about-bugs`. **Not on `main`, so not on the site.**
- ABO-B4 goes live in this order, each step after the one before:
  1. `20261226230000_finance_payroll_names.sql` on hosted: makes the private table and copies the names.
  2. Merge to `main` and wait for the deploy.
  3. `20261226231000_site_content_no_payroll_names.sql` on hosted: removes the names from the public rows.
- **Neither migration is on hosted.** Do not run `supabase db push` before step 2: it would apply both.

## Not checked
- The owner's own payslips against the new table, and a real phone. Matching was seen in Chromium on invented rows.
- A save whose answer is lost after it landed can still be added twice when Save is pressed again.
- If the names fail to load, a payslip imported then keeps the employer name printed on it.

## Checks

| Check | Date | Result |
|---|---|---|
| ABO-B1 to B4 | 2026-12-26 | Lint 0 errors, 0 warnings; typecheck; 4,839 tests; build; Impeccable 0 issues (3 advisories); both migrations and `finance_payroll_names.sql` on a throwaway Postgres 16; Save, the cards and Payslips tried in Chromium at 402px; reviewer (Opus) findings fixed or listed above, not reviewed again. `check:layout` on all 47 pages at 5 widths and both sizes, 0 faults. Not run: ship-check, graphify, floorplan; typecheck:functions here, no function changed |
