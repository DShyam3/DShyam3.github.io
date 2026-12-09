# State

Updated 2026-12-09. Branch `main` pushed to `origin/main`. Hosted Supabase migrations `20261209223000_finance_transaction_netting.sql`, `20261209230000_finance_composable_rules_and_dismissals.sql`, and `20261209234500_finance_bank_account_closed_on.sql` applied, and `truelayer-sync` deployed.

## Pushed
- **2026-12-09:** Accounts declutter, Close/Reopen account (`closed_on`), and live smoke-test cleanup:
  - Added `closed_on` migration (`20261209234500_finance_bank_account_closed_on.sql`, pushed to hosted Supabase) + types & row mappers so closing an account hides it from active lists & safe-to-spend while keeping all linked transactions and historical net worth intact.
  - Grouped active accounts cleanly by category (`Checking & savings`, `Credit cards`, `Investments & pensions`), added collapsible `Closed accounts (N)` section + `Close account` / `Reopen account` in `AccountInspector.tsx`, and moved the duplicate TrueLayer Open Banking box into a `Connections (N)` dialog + header `Sync banks` action.
  - Deleted 5 smoke-test rows (`Smoke test 20260910`, `Smoke test holding`, `Smoke CSV holding`, and 2 `SMOKECSV` activities) from profile `aa42da11-f4c9-4feb-99f9-9ae44ed6c0e7` and marked `Shyam (closed)` as closed (`closed_on = 2026-12-09`).
- **2026-12-09:** Finance Full Redesign Passes 1–3 (`c63f07c6`, `9cf269df`, `56fda8f6`).
- **2026-12-09:** Spending tab performance fix (`29e92663`); Finance OS Blueprint + Phases 1–5 (`d9fd7ed2`, `f5637713`, `1e2fef13`, `d9faceb7`, `07a00cdb`).
- **Hosted, not in git:** `20261208100000_clear_bulk_mark_watch_dates` (backup `backups/watch-dates-2026-12-08.json`, local only).

## Last checks
| Check | Date | Result |
|---|---|---|
| `npm run lint` | 2026-12-09 | 0 errors, 0 warnings |
| `npm run typecheck` | 2026-12-09 | 0 errors |
| `npm run typecheck:functions` | 2026-12-09 | pass |
| `npm run build` | 2026-12-09 | green |
| Targeted Vitest (`spacing-grid`, `pacing`, `rls-admin-check`) | 2026-12-09 | 9/9 passed |
| `impeccable detect src/` | 2026-12-09 | 0 anti-patterns |
| `graphify update .` + floorplan refresh/build | 2026-12-09 | updated |

## Still open / unverified
- **Accounts declutter + Close account + Finance Redesign Passes 1–3:** Live GitHub Pages deploy and signed-in browser check pending.
- **Income & Tax (`TaxIncomeSurface.tsx`):** Skipped due to pre-existing uncommitted local WIP (`643` lines) alongside `PayslipsSection.tsx`, `EmploymentHistory.tsx`, `Leave*`, and `Index.tsx`.
- **Carried forward, unverified:** iOS Safari SW/back-swipe/focus, offline edit replay, Travel EXIF upload, live credit score reminder, Watchlist standalone favourites backfill.

## Next (in order)
1. Inspect `/finance` live once GitHub Pages deploys (Accounts grouping, `Connections` dialog, `Closed accounts` toggle with `Shyam (closed)` tucked away, and smoke tests gone).
2. Optional: wire an LLM provider key (`supabase secrets set`) for open-ended `Ask Your Money` phrasing, or finish/commit the local `TaxIncomeSurface` / `EmploymentHistory` / `Leave` WIP.

## Blockers
- None.
